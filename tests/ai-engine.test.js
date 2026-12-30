import test from "node:test";
import assert from "node:assert/strict";
import { availableProviders, chooseProvider } from "../lib/ai-engine.js";

test("provider availability never requires or returns secret values", () => {
  const providers = availableProviders({
    GEMINI_API_KEY: "gemini-secret",
    OPENAI_API_KEY: "openai-secret",
    ANTHROPIC_API_KEY: "claude-secret",
    ANTHROPIC_MODEL: "configured-model"
  });
  assert.deepEqual(providers.map(item => item.id), ["gemini", "openai", "claude"]);
  assert.equal(providers.some(item => Object.hasOwn(item, "key")), false);
});

test("Claude is selected for writing tasks when configured", () => {
  const providers = [{ id: "gemini" }, { id: "claude" }];
  assert.equal(chooseProvider("Write a short story", providers), "claude");
});

test("OpenAI is selected for planning tasks when configured", () => {
  const providers = [{ id: "gemini" }, { id: "openai" }];
  assert.equal(chooseProvider("Help me plan this project", providers), "openai");
});

test("Gemini remains the baseline when optional providers are absent", () => {
  assert.equal(chooseProvider("Explain this code", [{ id: "gemini" }]), "gemini");
});

test("an explicitly selected configured provider is respected", () => {
  const providers = [{ id: "gemini" }, { id: "openai" }];
  assert.equal(chooseProvider("Write a story", providers, "openai"), "openai");
});

test("an unavailable requested provider falls back to automatic routing", () => {
  const providers = [{ id: "gemini" }, { id: "claude" }];
  assert.equal(chooseProvider("Write a story", providers, "openai"), "claude");
});
