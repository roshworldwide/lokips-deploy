# Web Network media analysis — how an uploaded image or video becomes a guide

A user drops an MP4/MOV or JPG/PNG/WebP into Web Network and gets back the
*same* Insight / Guidance / Tools payload a text Web Network search returns, so
the client renders it with the existing component. Two models do the work:

```
upload → Grok 4.x (what IS this?) → OpenAI (how do I make it?) → tool match → response
```

Grok only describes the media — it never recommends anything. OpenAI never sees
the media — it only sees Grok's JSON. That split is deliberate: the describing
model can be swapped without touching the voice of the product, and the
advice-giving model costs nothing in vision tokens.

Code: `src/routes/webNetwork.routes.ts`, `src/lib/webNetworkMedia.ts`,
`src/lib/videoFrames.ts`, migrations `038_web_network_media` and
`039_media_tool_catalogue`.

## Endpoints

Both are under `/api/v1/web-network`, both require a logged-in user.

### `POST /web-network/upload-media`

`multipart/form-data`, field `file`. Rate limit 20/min.

```json
{
  "mediaUrl": "https://bucket.s3.../web-network-uploads/wn_ab12_c3d4.mp4",
  "expiresAt": 1757721600000
}
```

Server-side gates (the client checks the same things; a client is not a trust
boundary):

| | Allowed | Max size |
|---|---|---|
| Image | `.jpg` `.jpeg` `.png` `.webp` | 5 MB |
| Video | `.mp4` `.mov` | 25 MB |

Anything else → 400 `Only MP4/MOV videos or JPG/PNG/WebP images work.`
Oversize → 400 with the per-kind message (`Video is too big. Max 25MB. Try compressing it.`).

The object lands under the `web-network-uploads/` prefix and a row goes into
`media_uploads` with `status='processing'` and `expires_at = now + 24h`.

### `POST /web-network/analyze-media`

```json
{ "mediaUrl": "...", "mediaType": "image | video", "userQuery": "optional, <=500 chars" }
```

Rate limit 15/min. `mediaUrl` is **not** trusted — it is looked up in
`media_uploads` scoped to the caller, the same `media_type`, `deleted_at IS
NULL` and `expires_at > now`. A URL belonging to someone else, or one past its
24h window, is a 400: `Upload not found or expired. Please attach the file
again.` That single query is both the ownership check and the TTL enforcement.

Success:

```json
{
  "success": true,
  "aiInsight": "1-2 sentences on what you uploaded and what it takes",
  "difficultyRealityCheck": {
    "level": "intermediate",
    "timeEstimate": "2-4 hours for a similar result",
    "budgetEstimate": "Free / ₹500-800 per month",
    "beginnerFriendly": false,
    "note": "optional honest warning"
  },
  "guidance": [
    { "step": 1, "phase": "Start here", "title": "...", "description": "...", "category": "Video Editing" }
  ],
  "tools": [
    { "id": "...", "name": "CapCut", "category": "Video Editing",
      "description": "...", "logo_url": "...", "website": "..." }
  ],
  "beginnerFriendlyStartingPoint": "If you're new, start with CapCut on your phone",
  "usageRemaining": { "videos": 4, "images": 9 }
}
```

`guidance` is capped at 8 steps; `phase` is one of *Start here* / *Next steps* /
*Go deeper*. Tool **names** never appear in guidance text — steps name a
category ("use a video editor from below") and the real tools are matched
separately, so the copy can't recommend something that isn't in the catalogue.

## Errors

| Status | When | Body message |
|---|---|---|
| 400 | `GROK_API_KEY` unset, or Grok flagged the content | `This type of content can't be analyzed. Try another file.` |
| 400 | URL not this user's, or past 24h | `Upload not found or expired. Please attach the file again.` |
| 403 | Monthly plan limit hit | `You've used all 5 images this month. Upgrade to Portfolio for more.` |
| 502 | Grok failed twice | `Analysis failed. Try again in a moment.` |

Every one of those is written to be shown to the user verbatim — the 403 in
particular sits next to an Upgrade button. On a Grok failure the upload row is
stamped `status='failed'` and **usage is not incremented**: a failed analysis
does not cost the user a slot.

## Plan limits

Per calendar month, keyed off `users.subscription_tier`:

| Plan | Videos | Images |
|---|---|---|
| `free` | 5 | 10 |
| `portfolio` | 15 | 50 |
| `bureaucrat` | 50 | 200 |

The counter lives in `media_usage`, one row per `(user_id, month)`, where month
is `YYYY-MM` **in IST** — so the reset happens at midnight India time on the
1st, not 05:30. There is no reset job: a new month simply has no row yet.

The limit is checked *before* any paid upstream call and incremented only after
a successful one.

## Video: frames, not a video file

xAI's `/v1/responses` has no confirmed video-input contract (the dev guide's
`input_video` part was never verified against the live API), so a video is sent
as several `input_image` frames — mechanically identical to a multi-photo
message. `src/lib/videoFrames.ts` does this with `ffmpeg`/`ffprobe`.

The sampling rule, per Bapu (2026-09-10): *"Don't take 10-12 from every file.
Scale by duration. 1 second → 3-4 frames. 60 seconds → 10-12 … 10-12 frames are
not 1 second of video. They are 10-12 moments spaced across the full 30
seconds. Consecutive frames are twins. If cuts are too fast, use scene-detect,
not more frames."*

So, three properties, in order:

1. **Count scales with duration** — linear, 1s → 3 frames, 60s → 12, clamped at
   both ends (`sampleFrameCount`).
2. **Timestamps span the whole clip** — the midpoint of each of N equal
   buckets, so frame 1 of N is never t≈0 and the set is never clustered at the
   start.
3. **Fast cuts switch to scene detection** — `ffmpeg select='gt(scene,0.35)'`
   plus `showinfo`; if it finds at least 1.5× more cuts than the even spacing
   would resolve, those real cut timestamps are used (downsampled evenly)
   instead of simply asking for more frames.

Seeking uses `-ss` *before* `-i` (demux-seek to the nearest keyframe) — we want
"a frame near this moment", not frame-accurate decoding from zero.

`duration_seconds` in the response is our own `ffprobe` measurement, not Grok's
guess. The prompt tells Grok explicitly that the frames span the full clip, so
it describes the video rather than one moment.

`ffmpeg` is installed in the runtime image (`Dockerfile`, `apk add ffmpeg`) —
without it every video analysis fails while images keep working.

## Models and prompts

| Env | Default | Role |
|---|---|---|
| `GROK_MEDIA_MODEL` | `grok-4.3` | Media → structured description JSON |
| `MEDIA_INSIGHT_MODEL` | `gpt-4o-mini` | Description → insight / guidance JSON |

> The dev guide writes the Grok id as `grok-4-3`; that 400s on xAI
> ("Model not found"). The real id is dotted — verified live against
> `POST /v1/responses`.

Grok is called through the OpenAI SDK pointed at `GROK_API_BASE_URL`
(`https://api.x.ai/v1`), `temperature 0.3`, `reasoning.effort 'low'`,
`max_output_tokens 2500` (reasoning tokens count toward the output budget, so
there is headroom above the ~800-token analysis), 45s timeout. It returns the
fields named in `GROK_SYSTEM_PROMPT`: description, visual style, palette,
composition, shot types, editing techniques, on-screen text, audio, difficulty,
likely software and `likely_tools_categories`.

OpenAI runs at `temperature 0.4`, `response_format: json_object`, 25s timeout,
and is instructed to write for a 10th-grader, front-load what to do, and give
honest time / skill / budget expectations.

Both calls retry **once** in-process (`maxRetries: 0` on the SDK, so the retry
is ours and therefore visible in logs). Both replies are parsed tolerantly —
markdown code fences and surrounding prose are stripped before `JSON.parse`,
and an unparseable reply is treated as a failed attempt.

Either model may return `{ "error": "inappropriate content" }`; from Grok that
becomes a 400 **without** calling OpenAI at all.

Grok is also asked, before anything else, to look for watermarks, OCR'd
on-screen text, app-specific UI signatures (e.g. FlipaClip's onion-skin look)
and template marks — `identified_source.confirmed_tool` carries the result
when one of those confirms the source app, and OpenAI is told to name that
tool explicitly in step 1 of the guidance instead of writing generic
"choose a tool" copy.

## Tool matching

Grok/OpenAI name one **primary** category (`primary_tool_category` /
`primaryCategory`) plus secondary ones (`likely_tools_categories` /
`toolCategoriesNeeded`) and, when confident, specific tool names
(`likely_software` / `specificToolsIdentified`). `matchTools()` ranks in that
order — named tools first, then up to 8 from the primary category, then 1-2
per secondary category filling the rest, capped at 12 total — so a category
mentioned only in passing (e.g. "add music" in a late guidance step) can never
crowd out the tool the upload is actually about. Each returned tool carries a
`matchReason` ('confirmed' | 'primary' | 'secondary') the client uses for a
"MAIN TOOL" / "ALSO USEFUL" badge. A failure here is logged and swallowed: the
user still gets the insight, just with an empty `tools` array.

Migration `039_media_tool_catalogue` seeds the consumer 2D-animation tools
(FlipaClip, Krita, Rough Animator, …) that were missing entirely — without a
"2D Animation" row to match, the query fell through to whatever category DID
exist (audio tools) — under a system "Lokips Official" account, so these
catalogue tools have a real publisher instead of showing "Unknown Publisher
@unknown".

## Degradation

| Missing | Behaviour |
|---|---|
| `GROK_API_KEY` | `analyze-media` returns 400 immediately; no upstream call, no usage burned |
| `OPENAI_API_KEY`, or OpenAI fails twice | Grok-only fallback: `aiInsight` is Grok's `content_description`, `guidance: []`, a note that the full guide is temporarily unavailable — still `success: true`, with tools attached |
| Tool table query fails | Insight returned, `tools: []` |
| `S3_BUCKET` unset | Uploads go to local disk (`UPLOAD_DIR`) — fine in dev, ephemeral on Fly/Render |

## Storage and the 24-hour delete

Uploads are deleted after 24 hours, no exceptions. Two independent mechanisms,
because one of them depends on a process staying alive:

- **App job** — `runMediaCleanup()` runs at boot and hourly (`server.ts`), takes
  up to 200 expired rows, deletes the storage object and stamps `deleted_at`.
  Idempotent; a re-run finds nothing.
- **Bucket lifecycle** — `ensureMediaLifecycleRule()` at boot installs an S3
  rule (`lokips-web-network-media-ttl`) expiring everything under
  `web-network-uploads/` after 1 day. S3 lifecycle expiry is whole-days only,
  which is part of why the prefix exists as its own namespace.

`media_uploads` is a **processing ledger, not a media store**: after cleanup the
row survives (with `deleted_at` set) carrying `grok_analysis`,
`openai_insight`, `processing_time_ms` and `file_size_bytes` for debugging and
cost tracking. The bytes are gone; the record of what happened isn't.

**Grok fetches the image URL directly**, so the prefix needs a public-read
bucket policy — `ensurePublicReadPolicy()` installs one at boot
(`LokipsPublicReadMedia`). It needs `s3:GetBucketPolicy` / `s3:PutBucketPolicy`,
and Block Public Access must permit bucket policies. If it can't be set, the
upload succeeds and the analysis fails on a 403 download; the boot log says so
explicitly. Videos are immune to this — their frames are inlined as base64 data
URIs.

## Schema (migration 038)

```
media_uploads(id, user_id, media_type, storage_url, file_size_bytes,
              duration_seconds, user_query, grok_analysis, openai_insight,
              status in (processing|completed|failed), processing_time_ms,
              created_at, expires_at, deleted_at)
  idx_media_uploads_expiry  (expires_at) WHERE deleted_at IS NULL   -- the cleanup scan
  idx_media_uploads_user    (user_id, created_at DESC)

media_usage(user_id, month, videos_used, images_used, updated_at)
  PRIMARY KEY (user_id, month)
```

`grok_analysis` / `openai_insight` are JSON stored as text, matching
`analytics_events.properties_json`.

## Env

```
# xAI Grok — media analysis. Unset → analyze-media 400s and nothing is called.
GROK_API_KEY=xai-xxxxxxxx
GROK_API_BASE_URL=https://api.x.ai/v1      # default
GROK_MEDIA_MODEL=grok-4.3                  # default

# Insight step — reuses the search key. Unset → Grok-only fallback.
OPENAI_API_KEY=sk-xxxxxxxx
MEDIA_INSIGHT_MODEL=gpt-4o-mini            # default
```

## Tests

`test/web-network-media.test.ts` — file-type and size rejection, the upload row
and its 24h expiry, the 400 when Grok is unconfigured, free-plan limit
enforcement with per-kind independence, and `runMediaCleanup` stamping
`deleted_at`. The model calls themselves are not exercised (no upstream is
mocked).

```bash
npm test -- web-network-media
```
