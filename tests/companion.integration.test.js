import test from "node:test";
import assert from "node:assert/strict";

const baseUrl = (process.env.MCP_TEST_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

test("companion config exposes only the Clerk publishable key", async () => {
  const response = await fetch(`${baseUrl}/api/config`, { cache: "no-store" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") || "", /no-store/i);
  const config = await response.json();
  assert.equal(typeof config.clerkPublishableKey, "string");
  assert.match(config.clerkPublishableKey, /^pk_/);
  assert.equal(Object.hasOwn(config, "clerkSecretKey"), false);
  assert.equal(Object.hasOwn(config, "geminiApiKey"), false);
  assert.ok(Array.isArray(config.providers));
  assert.equal(config.providers.some(provider => Object.hasOwn(provider, "apiKey")), false);
});

test("task submission rejects requests without an authenticated Clerk session", async () => {
  const response = await fetch(`${baseUrl}/api/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ task: "Return a short test response." })
  });
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(typeof body.error, "string");
});

test("task submission rejects invalid bearer tokens before calling Gemini", async () => {
  const response = await fetch(`${baseUrl}/api/tasks`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer not-a-real-clerk-token"
    },
    body: JSON.stringify({ task: "This must not reach Gemini." })
  });
  assert.equal(response.status, 401);
});
