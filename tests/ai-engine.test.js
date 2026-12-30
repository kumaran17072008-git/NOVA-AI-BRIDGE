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

test("Gemini receives saved notes only when the caller passes memory context", async () => {
  const { createNOVAEngine } = await import("../lib/ai-engine.js");
  const previous = {
    gemini: process.env.GEMINI_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    claude: process.env.ANTHROPIC_API_KEY,
    claudeModel: process.env.ANTHROPIC_MODEL
  };
  process.env.GEMINI_API_KEY = "test-only-key";
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_MODEL;
  const prompts = [];
  const engine = createNOVAEngine({
    models: {
      generateContent: async ({ contents }) => {
        prompts.push(contents);
        return { text: "Test answer" };
      }
    }
  });
  try {
    const result = await engine.run("Explain my project", "auto", "Project note: build a mobile assistant");
    assert.equal(result.result, "Test answer");
    assert.equal(result.provider, "gemini");
    assert.equal(result.reviewed, false);
    assert.match(prompts[0], /Project note: build a mobile assistant/);
  } finally {
    if (previous.gemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous.gemini;
    if (previous.openai === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = previous.openai;
    if (previous.claude === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = previous.claude;
    if (previous.claudeModel === undefined) delete process.env.ANTHROPIC_MODEL; else process.env.ANTHROPIC_MODEL = previous.claudeModel;
  }
});
