/**
 * The runner's only path to a model. Everything goes through `BotLlm`, so
 * tests substitute a scripted fake and never call OpenAI.
 *
 * Model names are environment variables (spec §3), read at call time so they
 * change without a deploy:
 *   BOT_MODEL_WRITE       posts and replies            default gpt-5-mini
 *   BOT_MODEL_SELECT      selection, labels, checks    default gpt-4o-mini
 *   BOT_MODEL_MODERATION  moderation endpoint          default omni-moderation-latest
 */
import OpenAI from 'openai';

export interface LlmUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface JsonRequest {
  model: string;
  system: string;
  user: string;
  /** JSON Schema for structured outputs (strict). */
  schemaName: string;
  schema: Record<string, unknown>;
  /** Token ceiling. Reasoning models spend part of it thinking (§3). */
  maxTokens?: number;
}

export interface JsonResponse<T> {
  data: T;
  usage: LlmUsage;
}

export interface ModerationResult {
  flagged: boolean;
  categories: string[];
}

export interface BotLlm {
  json<T>(req: JsonRequest): Promise<JsonResponse<T>>;
  moderate(inputs: string[]): Promise<ModerationResult[]>;
}

export const writeModel = () => process.env.BOT_MODEL_WRITE?.trim() || 'gpt-5-mini';
export const selectModel = () => process.env.BOT_MODEL_SELECT?.trim() || 'gpt-4o-mini';
export const moderationModel = () => process.env.BOT_MODEL_MODERATION?.trim() || 'omni-moderation-latest';

/** gpt-5*, o-series: no temperature, reasoning_effort instead (§3). */
export function isReasoningModel(model: string): boolean {
  return /^(gpt-5|o\d)/i.test(model);
}

export class LlmEmptyOutputError extends Error {
  constructor(model: string) {
    super(`${model} returned no content (token ceiling reached by reasoning?)`);
  }
}

type Params = Record<string, unknown>;

/**
 * Which parameter a 400 complains about, so it can be dropped and the call
 * retried (§3: "If the API rejects any parameter above for these models, drop
 * that parameter rather than failing the call").
 */
export function rejectedParam(err: unknown, params: Params): string | null {
  const e = err as { status?: number; param?: string | null; message?: string };
  if (e?.status !== 400) return null;
  if (e.param && e.param in params) return e.param;
  const msg = e.message ?? '';
  for (const k of ['reasoning_effort', 'temperature', 'max_completion_tokens', 'response_format']) {
    if (k in params && msg.includes(k)) return k;
  }
  return null;
}

export class OpenAiBotLlm implements BotLlm {
  private client: OpenAI;

  constructor(apiKey = process.env.OPENAI_API_KEY) {
    if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
    this.client = new OpenAI({ apiKey, timeout: 90_000, maxRetries: 2 });
  }

  async json<T>(req: JsonRequest): Promise<JsonResponse<T>> {
    const reasoning = isReasoningModel(req.model);
    const params: Params = {
      model: req.model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: req.schemaName, schema: req.schema, strict: true },
      },
      max_completion_tokens: req.maxTokens ?? (reasoning ? 2000 : 800),
      ...(reasoning ? { reasoning_effort: 'low' } : { temperature: 0.3 }),
    };

    for (let attempt = 0; ; attempt++) {
      try {
        const res = (await this.client.chat.completions.create(
          params as unknown as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
        )) as OpenAI.Chat.ChatCompletion;
        const content = res.choices[0]?.message?.content ?? '';
        if (!content.trim()) throw new LlmEmptyOutputError(req.model);
        return {
          data: JSON.parse(content) as T,
          usage: {
            model: res.model ?? req.model,
            inputTokens: res.usage?.prompt_tokens ?? 0,
            outputTokens: res.usage?.completion_tokens ?? 0,
          },
        };
      } catch (err) {
        const bad = attempt < 4 ? rejectedParam(err, params) : null;
        if (!bad) throw err;
        if (bad === 'response_format') params.response_format = { type: 'json_object' };
        else if (bad === 'max_completion_tokens') {
          params.max_tokens = params.max_completion_tokens;
          delete params.max_completion_tokens;
        } else delete params[bad];
      }
    }
  }

  async moderate(inputs: string[]): Promise<ModerationResult[]> {
    if (!inputs.length) return [];
    const res = await this.client.moderations.create({ model: moderationModel(), input: inputs });
    return res.results.map((r) => ({
      flagged: r.flagged,
      categories: Object.entries(r.categories ?? {})
        .filter(([, v]) => v === true)
        .map(([k]) => k),
    }));
  }
}

/** Accumulates selection/check-model tokens for one action's log row (R6). */
export class TokenLedger {
  private byModel = new Map<string, { in: number; out: number }>();

  add(u: LlmUsage): void {
    const cur = this.byModel.get(u.model) ?? { in: 0, out: 0 };
    cur.in += u.inputTokens;
    cur.out += u.outputTokens;
    this.byModel.set(u.model, cur);
  }

  toJson(): string | null {
    return this.byModel.size ? JSON.stringify(Object.fromEntries(this.byModel)) : null;
  }
}
