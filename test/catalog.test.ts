import assert from "node:assert/strict";
import { test } from "node:test";
import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import { type OmlxModelStatus, piModelOf, piModelsOf, serversOf, thinkingOf } from "../extensions/catalog.ts";

const studio = { provider: "studio", name: "oMLX on the Mac Studio", baseUrl: "https://studio.example:8443/v1" };

// Entries as oMLX 0.8.6rc2 reported them on 2026-12-18.
const deepseek: OmlxModelStatus = {
  id: "DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp",
  model_type: "vlm",
  reasoning_levels: ["off", "low", "high", "max"],
  max_context_window: 1048576,
  max_tokens: 32768,
};
const qwen4Text: OmlxModelStatus = {
  id: "Qwen4-35B-A3B-MLX-bf16",
  model_type: "llm",
  reasoning_levels: ["off", "low", "high", "xhigh"],
  max_context_window: 1048576,
  max_tokens: 32768,
};
const qwen38: OmlxModelStatus = {
  id: "Qwen3.8-Flash-Next-MLX-oQ8-MTP",
  model_type: "vlm",
  reasoning_levels: ["off", "low", "medium", "xhigh"],
  max_context_window: 262144,
  max_tokens: 32768,
};

test("pi offers exactly the levels that oMLX reports for a model", () => {
  assert.deepEqual(getSupportedThinkingLevels(piModelOf(deepseek, studio)), ["off", "low", "high", "max"]);
  assert.deepEqual(getSupportedThinkingLevels(piModelOf(qwen4Text, studio)), ["off", "low", "high", "xhigh"]);
  assert.deepEqual(getSupportedThinkingLevels(piModelOf(qwen38, studio)), ["off", "low", "medium", "xhigh"]);
});

test("off is sent as reasoning_effort off, because oMLX models think without a level", () => {
  const thinking = thinkingOf(["off", "low", "high", "max"]);
  assert.equal(thinking.thinkingLevelMap?.off, "off");
  assert.equal(thinking.compat.thinkingFormat, "openai");
  assert.equal(thinking.compat.supportsReasoningEffort, true);
});

test("a model that always thinks has no off, and a toggle without efforts has off and one level", () => {
  assert.deepEqual(getSupportedThinkingLevels({ ...piModelOf(deepseek, studio), ...thinkingOf(["low", "high"]) }), [
    "low",
    "high",
  ]);
  const toggle = thinkingOf(["off", "on"]);
  assert.equal(toggle.compat.thinkingFormat, "qwen-chat-template");
  assert.deepEqual(getSupportedThinkingLevels({ ...piModelOf(deepseek, studio), ...toggle }), ["off", "medium"]);
});

test("a model without levels does not think", () => {
  const model = piModelOf({ ...deepseek, reasoning_levels: [] }, studio);
  assert.equal(model.reasoning, false);
  assert.deepEqual(getSupportedThinkingLevels(model), ["off"]);
  assert.equal(piModelOf({ ...deepseek, reasoning_levels: null }, studio).reasoning, false);
});

test("the context window, the output limit, and image input come from the server", () => {
  const model = piModelOf(deepseek, studio);
  assert.equal(model.contextWindow, 1048576);
  assert.equal(model.maxTokens, 32768);
  assert.deepEqual(model.input, ["text", "image"]);
  assert.deepEqual(piModelOf(qwen4Text, studio).input, ["text"]);
  assert.equal(piModelOf(qwen38, studio).contextWindow, 262144);
});

test("without reported limits, pi's defaults for a custom model apply", () => {
  const model = piModelOf({ id: "m", model_type: "llm", max_context_window: null, max_tokens: 0 }, studio);
  assert.equal(model.contextWindow, 128_000);
  assert.equal(model.maxTokens, 16_384);
});

test("only visible chat models become pi models, with the provider and URL of the server", () => {
  const models = piModelsOf(
    {
      models: [
        deepseek,
        { ...qwen38, is_hidden: true },
        { ...qwen4Text, id: "draft", is_helper: true },
        { id: "embed", model_type: "embedding" },
        { id: "markitdown", model_type: "markitdown" },
      ],
    },
    studio,
  );
  assert.deepEqual(
    models.map((m) => [m.id, m.provider, m.baseUrl]),
    [[deepseek.id, "studio", "https://studio.example:8443/v1"]],
  );
  assert.throws(() => piModelsOf({ data: [] }, studio), /without a list of models/);
});

test("omlx.json names each server with its provider id and URL", () => {
  assert.deepEqual(serversOf(JSON.stringify({ servers: [{ provider: "omlx", baseUrl: "http://127.0.0.1:8000/v1" }] })), [
    { provider: "omlx", name: "omlx", baseUrl: "http://127.0.0.1:8000/v1" },
  ]);
  assert.throws(() => serversOf("{}"), /"servers"/);
  assert.throws(() => serversOf(JSON.stringify({ servers: [{ name: "x" }] })), /server 1/);
});
