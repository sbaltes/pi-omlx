/**
 * Registers each oMLX server of `omlx.json` in the agent directory of pi as a provider whose models,
 * thinking levels, context windows, output limits, and inputs come from the server.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Model, Provider, ProviderStreamOptions, RefreshModelsContext } from "@earendil-works/pi-ai";
import { isModelType, stream, streamSimple } from "@earendil-works/pi-ai/compat";
import { type ExtensionAPI, getAgentDir, readStoredCredential } from "@earendil-works/pi-coding-agent";
import { fetchModels, type OmlxServer, serversOf } from "./catalog.ts";

type ChatModel = Model<"openai-completions">;

/** How long the first request of each server may delay the start of pi. */
const START_TIMEOUT_MS = 5_000;

function storedKey(provider: string): string | undefined {
  const credential = readStoredCredential(provider);
  return credential?.type === "api_key" ? credential.key : undefined;
}

async function providerOf(server: OmlxServer): Promise<Provider<"openai-completions">> {
  let models: readonly ChatModel[] = [];
  // pi refreshes an extension provider only from its stored catalog before it selects the model of
  // a session, so the first list comes from the server here, with the key that auth.json holds.
  try {
    models = await fetchModels(server, storedKey(server.provider), AbortSignal.timeout(START_TIMEOUT_MS));
  } catch {
    // The stored catalog and the network refresh of pi fill the list.
  }
  return {
    id: server.provider,
    name: server.name,
    baseUrl: server.baseUrl,
    auth: {
      apiKey: {
        name: `${server.name} API key`,
        login: async (interaction) => ({
          type: "api_key",
          key: (await interaction.prompt({ type: "secret", message: `API key of ${server.name}` })).trim(),
        }),
        resolve: async ({ credential }) =>
          credential?.key
            ? { auth: { apiKey: credential.key, baseUrl: server.baseUrl }, source: "stored credential" }
            : undefined,
      },
    },
    getModels: () => models,
    refreshModels: async (context: RefreshModelsContext): Promise<void> => {
      if (models.length === 0 && context.stored) {
        const restored = context.stored.models.filter(
          (m): m is ChatModel =>
            m.provider === server.provider && isModelType(m, "chat") && m.api === "openai-completions",
        );
        if (!(await context.publish({ update: () => (models = restored) }))) return;
      }
      if (!context.allowNetwork || context.signal.aborted) return;
      const key = context.credential?.type === "api_key" ? context.credential.key : undefined;
      const fresh = await fetchModels(server, key, context.signal);
      if (context.signal.aborted) return;
      await context.publish({ persist: { models: fresh, checkedAt: Date.now() }, update: () => (models = fresh) });
    },
    stream: (model, context, options) => stream(model, context, options as ProviderStreamOptions | undefined),
    streamSimple: (model, context, options) => streamSimple(model, context, options),
  };
}

export default async function omlx(pi: ExtensionAPI): Promise<void> {
  const path = join(getAgentDir(), "omlx.json");
  if (!existsSync(path)) return;
  const providers = await Promise.all(serversOf(readFileSync(path, "utf-8")).map(providerOf));
  for (const provider of providers) pi.registerProvider(provider);
}
