import type { FastifyPluginAsync } from 'fastify';
import { extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../db.js';
import { requireUser, currentUserId } from '../auth/middleware.js';
import { AppError, BadRequest } from '../lib/errors.js';
import { parseBody } from '../lib/validate.js';
import { putObject } from '../lib/storage.js';
import {
  analyzeWithGrok,
  assertWithinLimit,
  generateInsight,
  incrementUsage,
  matchTools,
  MediaRejected,
  mediaAnalysisEnabled,
  remainingUsage,
  WEB_NETWORK_MEDIA_PREFIX,
  type MediaAnalysisResult,
  type MediaKind,
} from '../lib/webNetworkMedia.js';

// Client already rejects oversize/wrong files (src/lib/api/mediaAnalysis.ts);
// the server re-checks because a client is not a trust boundary (BACKEND-DOCS).
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const VIDEO_EXT = new Set(['.mp4', '.mov']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const AUTO_DELETE_MS = 24 * 60 * 60 * 1000;

const AnalyzeBody = z
  .object({
    mediaUrl: z.string().min(1).max(2048),
    mediaType: z.enum(['image', 'video']),
    userQuery: z.string().trim().max(500).optional(),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  // ─── POST /web-network/upload-media ──────────────────────────────────────
  // multipart `file` → { mediaUrl, expiresAt }. The object auto-deletes after
  // 24h (lib/webNetworkMedia.runMediaCleanup, scheduled in server.ts).
  app.post(
    '/upload-media',
    { preHandler: requireUser, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      const userId = currentUserId(req);
      if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
      const file = await req.file();
      if (!file) throw BadRequest('no file uploaded');

      const ext = extname(file.filename || '').toLowerCase();
      const kind: MediaKind | null = IMAGE_EXT.has(ext) ? 'image' : VIDEO_EXT.has(ext) ? 'video' : null;
      if (!kind) throw BadRequest('Only MP4/MOV videos or JPG/PNG/WebP images work.');

      const body = await file.toBuffer();
      const max = kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (file.file.truncated || body.length > max) {
        throw BadRequest(
          kind === 'video' ? 'Video is too big. Max 25MB. Try compressing it.' : 'Image is too big. Max 5MB.',
        );
      }

      const id = `wn_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}${ext}`;
      const contentType =
        file.mimetype && /^(image|video)\//.test(file.mimetype) ? file.mimetype : 'application/octet-stream';
      const storageUrl = await putObject(id, body, contentType, { prefix: WEB_NETWORK_MEDIA_PREFIX });

      const now = Date.now();
      const expiresAt = now + AUTO_DELETE_MS;
      await getDb()
        .prepare(
          `INSERT INTO media_uploads
             (id, user_id, media_type, storage_url, file_size_bytes, status, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, 'processing', ?, ?)`,
        )
        .run(id, userId, kind, storageUrl, body.length, now, expiresAt);

      return { mediaUrl: storageUrl, expiresAt };
    },
  );

  // ─── POST /web-network/analyze-media ─────────────────────────────────────
  // { mediaUrl, mediaType, userQuery? } → same Insight/Guidance/Tools shape as
  // a text Web Network search. 403 = monthly limit, 400 = unanalysable content.
  app.post(
    '/analyze-media',
    { preHandler: requireUser, config: { rateLimit: { max: 15, timeWindow: '1 minute' } } },
    async (req) => {
      const userId = currentUserId(req);
      const b = parseBody(req, AnalyzeBody);

      if (!mediaAnalysisEnabled()) {
        throw BadRequest("This type of content can't be analyzed. Try another file.");
      }

      // The upload must be one we issued, still owned by this user and unexpired
      // — this is the trust check on `mediaUrl` and the 24h-window enforcement.
      const upload = await getDb()
        .prepare(
          `SELECT id FROM media_uploads
            WHERE storage_url = ? AND user_id = ? AND media_type = ?
              AND deleted_at IS NULL AND expires_at > ?`,
        )
        .get<{ id: string }>(b.mediaUrl, userId, b.mediaType, Date.now());
      if (!upload) throw BadRequest('Upload not found or expired. Please attach the file again.');

      // Usage limit BEFORE any paid upstream call (dev guide §5 step 1).
      await assertWithinLimit(userId, b.mediaType);

      const startedAt = Date.now();
      let grok: Record<string, unknown>;
      try {
        grok = await analyzeWithGrok(b.mediaUrl, b.mediaType, b.userQuery);
      } catch (err) {
        await getDb()
          .prepare("UPDATE media_uploads SET status = 'failed' WHERE id = ?")
          .run(upload.id);
        if (err instanceof MediaRejected) {
          throw BadRequest("This type of content can't be analyzed. Try another file.");
        }
        req.log.error({ err }, 'web-network: Grok analysis failed');
        throw new AppError(502, 'UpstreamError', 'Analysis failed. Try again in a moment.');
      }

      const insight = await generateInsight(grok, b.userQuery);

      // Primary category: OpenAI's pick (echoing Grok's), else Grok's own
      // `primary_tool_category` directly. Secondary categories fill remaining
      // slots only — see matchTools() for why the primary must win.
      const identifiedSource = grok.identified_source as { confirmed_tool?: unknown } | undefined;
      const primaryCategory =
        insight?.primaryCategory || (typeof grok.primary_tool_category === 'string' ? grok.primary_tool_category : undefined);
      const secondaryCategories =
        insight?.toolCategoriesNeeded?.length
          ? insight.toolCategoriesNeeded
          : Array.isArray(grok.likely_tools_categories)
            ? (grok.likely_tools_categories as unknown[]).filter((c): c is string => typeof c === 'string')
            : [];
      const specificTools = insight?.specificToolsIdentified?.length
        ? insight.specificToolsIdentified
        : typeof identifiedSource?.confirmed_tool === 'string'
          ? [identifiedSource.confirmed_tool]
          : [];

      let tools: MediaAnalysisResult['tools'] = [];
      try {
        tools = await matchTools({ primaryCategory, secondaryCategories, specificTools });
      } catch (err) {
        req.log.error({ err }, 'web-network: tool match failed — returning insight without tools');
      }

      await incrementUsage(userId, b.mediaType);
      const usageRemaining = await remainingUsage(userId);

      await getDb()
        .prepare(
          `UPDATE media_uploads
              SET grok_analysis = ?, openai_insight = ?, status = 'completed', processing_time_ms = ?
            WHERE id = ?`,
        )
        .run(
          JSON.stringify(grok),
          insight ? JSON.stringify(insight) : null,
          Date.now() - startedAt,
          upload.id,
        );

      req.log.info(
        { userId, mediaType: b.mediaType, ms: Date.now() - startedAt, hadInsight: !!insight, tools: tools.length },
        'web-network media analysis',
      );

      if (insight) {
        const result: MediaAnalysisResult = {
          success: true,
          aiInsight: insight.aiInsight,
          difficultyRealityCheck: insight.difficultyRealityCheck,
          guidance: insight.guidance,
          tools,
          beginnerFriendlyStartingPoint: insight.beginnerFriendlyStartingPoint,
          usageRemaining,
        };
        return result;
      }

      // OpenAI unavailable / failed twice — Grok-only fallback (dev guide §8).
      const level = typeof grok.difficulty_level === 'string' ? grok.difficulty_level : undefined;
      const fallback: MediaAnalysisResult = {
        success: true,
        aiInsight:
          (typeof grok.content_description === 'string' && grok.content_description) ||
          'Your file was analyzed. Full guide coming soon.',
        difficultyRealityCheck: level ? { level, note: 'Full step-by-step guide is temporarily unavailable.' } : undefined,
        guidance: [],
        tools,
        usageRemaining,
      };
      return fallback;
    },
  );
};

export default routes;
