// Jaggu AI — Corporate View's AI Q&A section.
// Spec: "lokips-corporate-view-jaggu-ai" internal doc, Sections 4-7 & 10.
//
// The actual OpenAI call happens server-side in api/jaggu-ai.ts, which holds
// the key as a non-VITE-prefixed env var. Do not call OpenAI directly from
// this file — VITE_-prefixed vars are bundled into the public JS and a key
// placed there would be exposed to anyone who opens dev tools (this is how
// the previous key leaked).

export interface AskerContext {
  company?: string;
  industry?: string;
  role?: string;
}

export type JagguResult =
  | { success: true; answer: string }
  | { success: false; message: string };

const TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const AI_ENABLED = import.meta.env.VITE_JAGGU_AI_ENABLED !== "false";
const CACHE_ENABLED = import.meta.env.VITE_JAGGU_CACHE_ENABLED !== "false";
// No backend/auth/Redis exists in this static build (see .oma-project.json),
// so real per-user tiered rate limits (Section 7) aren't implementable.
// This is a best-effort per-browser substitute for the "Free users: 5/day" tier.
const FREE_DAILY_LIMIT = Number(import.meta.env.VITE_JAGGU_FREE_DAILY_LIMIT) || 5;

function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function checkAndConsumeRateLimit(): boolean {
  try {
    const key = `jaggu_ai_rl_${todayKey()}`;
    const count = Number(localStorage.getItem(key) || "0");
    if (count >= FREE_DAILY_LIMIT) return false;
    localStorage.setItem(key, String(count + 1));
    return true;
  } catch {
    return true; // localStorage unavailable — don't block the feature over it
  }
}

function readCache(key: string): string | null {
  if (!CACHE_ENABLED) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { answer, ts } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return answer;
  } catch {
    return null;
  }
}

function writeCache(key: string, answer: string) {
  if (!CACHE_ENABLED) return;
  try {
    localStorage.setItem(key, JSON.stringify({ answer, ts: Date.now() }));
  } catch {
    // ignore quota errors — caching is a cost optimization, not a requirement
  }
}

export async function askJagguAI(
  profileData: unknown,
  question: string,
  askerContext?: AskerContext
): Promise<JagguResult> {
  if (!AI_ENABLED) {
    return { success: false, message: "Jaggu AI Q&A is currently unavailable for this profile." };
  }

  const cacheKey = `jaggu_ai_cache_v1_${hashString(JSON.stringify(profileData) + "::" + question.trim().toLowerCase())}`;
  const cached = readCache(cacheKey);
  if (cached) return { success: true, answer: cached };

  if (!checkAndConsumeRateLimit()) {
    return {
      success: false,
      message: "You've reached today's question limit for this profile. Please try again tomorrow.",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch("/api/jaggu-ai", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profileData, question, askerContext }),
      signal: controller.signal,
    });

    const result: JagguResult = await response.json();
    if (!response.ok || !result.success) {
      console.error("Jaggu AI error:", response.status, result);
      return result.success === false
        ? result
        : {
            success: false,
            message: "Jaggu AI is temporarily unavailable. You can still view this professional's full profile above.",
          };
    }

    writeCache(cacheKey, result.answer);
    return result;
  } catch (error) {
    console.error("Jaggu AI error:", error);
    if ((error as Error)?.name === "AbortError") {
      return {
        success: false,
        message: "Jaggu AI took longer than expected. Please retry your question.",
      };
    }
    return {
      success: false,
      message: "Jaggu AI is temporarily unavailable. You can still view this professional's full profile above.",
    };
  } finally {
    clearTimeout(timeout);
  }
}
