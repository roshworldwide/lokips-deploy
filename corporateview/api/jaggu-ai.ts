// Jaggu AI — server-side proxy for the OpenAI call.
//
// The OpenAI key must never reach the browser (a previous version called
// OpenAI directly from the client using a VITE_-prefixed key, which Vite
// bundles into public JS — that key leaked and was revoked). This function
// holds the key as a server-only env var (OPENAI_API_KEY, no VITE_ prefix)
// and is the only thing that talks to OpenAI.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { JAGGU_AI_SYSTEM_PROMPT } from "../src/lib/jaggu-ai-prompt.js";

const TIMEOUT_MS = 10_000;
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const MAX_TOKENS = Number(process.env.JAGGU_MAX_TOKENS) || 200;
const TEMPERATURE = process.env.JAGGU_TEMPERATURE ? Number(process.env.JAGGU_TEMPERATURE) : 0.4;

interface AskerContext {
  company?: string;
  industry?: string;
  role?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error("Jaggu AI error: OPENAI_API_KEY is not set");
    res.status(503).json({
      success: false,
      message: "Jaggu AI is temporarily unavailable. You can still view this professional's full profile above.",
    });
    return;
  }

  const { profileData, question, askerContext } = (req.body || {}) as {
    profileData?: unknown;
    question?: string;
    askerContext?: AskerContext;
  };

  if (!profileData || typeof question !== "string" || !question.trim()) {
    res.status(400).json({ success: false, message: "Missing profileData or question." });
    return;
  }

  const userContent = `Profile Data:
${JSON.stringify(profileData, null, 2)}

Question: ${question}

Asker Context (if available):
- Company: ${askerContext?.company || "Not specified"}
- Industry: ${askerContext?.industry || "Not specified"}
- Role evaluating for: ${askerContext?.role || "Not specified"}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: JAGGU_AI_SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
        temperature: TEMPERATURE,
        max_tokens: MAX_TOKENS,
        top_p: 0.9,
        frequency_penalty: 0.3,
        presence_penalty: 0.2,
      }),
      signal: controller.signal,
    });

    if (response.status === 429) {
      res.status(429).json({
        success: false,
        message: "Jaggu AI is processing many requests. Please try again in a moment.",
      });
      return;
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error("Jaggu AI error:", response.status, body);
      res.status(502).json({
        success: false,
        message: "Jaggu AI is temporarily unavailable. You can still view this professional's full profile above.",
      });
      return;
    }

    const data = await response.json();
    const answer: string | undefined = data?.choices?.[0]?.message?.content?.trim();
    if (!answer) {
      console.error("Jaggu AI error: empty response", data);
      res.status(502).json({
        success: false,
        message: "Jaggu AI is temporarily unavailable. You can still view this professional's full profile above.",
      });
      return;
    }

    res.status(200).json({ success: true, answer });
  } catch (error) {
    console.error("Jaggu AI error:", error);
    if ((error as Error)?.name === "AbortError") {
      res.status(504).json({
        success: false,
        message: "Jaggu AI took longer than expected. Please retry your question.",
      });
      return;
    }
    res.status(502).json({
      success: false,
      message: "Jaggu AI is temporarily unavailable. You can still view this professional's full profile above.",
    });
  } finally {
    clearTimeout(timeout);
  }
}
