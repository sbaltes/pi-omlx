/**
 * The models of an oMLX server as pi models, read from the answer of oMLX to
 * `GET /v1/models/status`: the thinking levels, the context window, the output limit, and the
 * inputs of each model.
 */

import type { Model, OpenAICompletionsCompat, ThinkingLevelMap } from "@earendil-works/pi-ai";

/** An oMLX server in `omlx.json` of the agent directory of pi. */
export interface OmlxServer {
  /** The provider id in pi, such as `studio`. `auth.json` holds the API key under it. */
  provider: string;
  /** The name of the provider in `/model` and `/login`. */
  name: string;
  /** The URL of the OpenAI API of the server, such as `http://127.0.0.1:8000/v1`. */
  baseUrl: string;
}

/** The fields of a model in the answer to `GET /v1/models/status` that pi needs. */
export interface OmlxModelStatus {
  id: string;
  /** `llm` or `vlm` for a chat model, other values for embeddings, speech, and other models. */
  model_type?: string;
  /** The stops of the thinking slider of oMLX's chat, such as `["off", "low", "high", "max"]`. */
  reasoning_levels?: string[] | null;
  max_context_window?: number | null;
  /** The default output limit of the server for the model. */
  max_tokens?: number | null;
  is_hidden?: boolean;
  /** A draft model that only speeds up another model. */
  is_helper?: boolean;
}

type ChatModel = Model<"openai-completions">;

/** How a model thinks and how pi asks for a level. */
export interface Thinking {
  reasoning: boolean;
  thinkingLevelMap?: ThinkingLevelMap;
  compat: OpenAICompletionsCompat;
}

/** The levels of pi above `off`, spelled as oMLX spells its effort levels. */
const EFFORTS = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;

/**
 * The thinking of a model with the levels that oMLX reports. pi sends a level as the top-level
 * `reasoning_effort`, as oMLX's own integrations do, and `off` as `reasoning_effort: "off"`, which
 * oMLX turns into `enable_thinking: false`. Without `off`, the model always thinks. A model with
 * only `on` toggles thinking through `enable_thinking`, which pi offers as `off` and `medium`.
 */
export function thinkingOf(levels: readonly string[]): Thinking {
  const efforts = EFFORTS.filter((level) => levels.includes(level));
  if (efforts.length > 0) {
    const thinkingLevelMap: ThinkingLevelMap = { off: levels.includes("off") ? "off" : null };
    for (const level of EFFORTS) thinkingLevelMap[level] = efforts.includes(level) ? level : null;
    return { reasoning: true, thinkingLevelMap, compat: { thinkingFormat: "openai", supportsReasoningEffort: true } };
  }
  if (levels.includes("on")) {
    return {
      reasoning: true,
      thinkingLevelMap: { minimal: null, low: null, high: null },
      compat: { thinkingFormat: "qwen-chat-template" },
    };
  }
  return { reasoning: false, compat: { supportsReasoningEffort: false } };
}

function positive(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** The pi model of a chat model of the server. Without a reported limit, pi's defaults for a custom model apply. */
export function piModelOf(status: OmlxModelStatus, server: OmlxServer): ChatModel {
  const thinking = thinkingOf(status.reasoning_levels ?? []);
  return {
    id: status.id,
    name: status.id,
    api: "openai-completions",
    provider: server.provider,
    baseUrl: server.baseUrl,
    reasoning: thinking.reasoning,
    ...(thinking.thinkingLevelMap && { thinkingLevelMap: thinking.thinkingLevelMap }),
    input: status.model_type === "vlm" ? ["text", "image"] : ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: positive(status.max_context_window) ?? 128_000,
    maxTokens: positive(status.max_tokens) ?? 16_384,
    compat: thinking.compat,
  };
}

/** The chat models in the answer to `GET /v1/models/status`, without hidden models and draft models. */
export function piModelsOf(body: unknown, server: OmlxServer): ChatModel[] {
  const models = (body as { models?: unknown } | null)?.models;
  if (!Array.isArray(models)) throw new Error(`${server.name} answered /v1/models/status without a list of models`);
  return models
    .filter(
      (m): m is OmlxModelStatus =>
        typeof m?.id === "string" &&
        (m.model_type === "llm" || m.model_type === "vlm") &&
        m.is_hidden !== true &&
        m.is_helper !== true,
    )
    .map((m) => piModelOf(m, server));
}

/** The chat models of the server. The error names the server and the status, never the key. */
export async function fetchModels(server: OmlxServer, apiKey: string | undefined, signal: AbortSignal): Promise<ChatModel[]> {
  const response = await fetch(`${server.baseUrl.replace(/\/+$/, "")}/models/status`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    signal,
  });
  if (!response.ok) throw new Error(`${server.name} answered /v1/models/status with ${response.status}`);
  return piModelsOf(await response.json(), server);
}

/** The servers in the text of `omlx.json`. */
export function serversOf(text: string): OmlxServer[] {
  const servers = (JSON.parse(text) as { servers?: unknown }).servers;
  if (!Array.isArray(servers)) throw new Error('omlx.json needs a list "servers"');
  return servers.map((s, i) => {
    const { provider, name, baseUrl } = (s ?? {}) as Partial<OmlxServer>;
    if (typeof provider !== "string" || !provider || typeof baseUrl !== "string" || !baseUrl) {
      throw new Error(`server ${i + 1} of omlx.json needs "provider" and "baseUrl"`);
    }
    return { provider, name: typeof name === "string" && name ? name : provider, baseUrl };
  });
}
