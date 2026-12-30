import test from "node:test";
import assert from "node:assert/strict";

const baseUrl = (process.env.MCP_TEST_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const resourceUrl = process.env.MCP_RESOURCE_URL || `${baseUrl}/mcp`;
const clerkIssuer = (process.env.CLERK_ISSUER_URL || "https://intense-meerkat-4805.clerk.accounts.dev").replace(/\/$/, "");
const validToken = process.env.MCP_TEST_VALID_ACCESS_TOKEN;
const expiredToken = process.env.MCP_TEST_EXPIRED_ACCESS_TOKEN;
const wrongAudienceToken = process.env.MCP_TEST_WRONG_AUDIENCE_ACCESS_TOKEN;

async function postMcp(body, token) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream"
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${baseUrl}/mcp`, { method: "POST", headers, body: JSON.stringify(body) });
}

async function callGetTasks(token) {
  const init = await postMcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "nova-oauth-integration-test", version: "1.0.0" }
    }
  }, token);
  assert.equal(init.status, 200, "authenticated MCP initialize should succeed");

  const initialized = await postMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, token);
  assert.ok([200, 202, 204].includes(initialized.status));

  return postMcp({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "get_nova_tasks", arguments: {} }
  }, token);
}

test("protected-resource metadata advertises the exact MCP resource and Clerk issuer", async () => {
  const response = await fetch(`${baseUrl}/.well-known/oauth-protected-resource/mcp`);
  assert.equal(response.status, 200);
  const metadata = await response.json();
  assert.equal(metadata.resource, resourceUrl);
  assert.ok(metadata.authorization_servers?.includes(clerkIssuer));
  assert.ok(metadata.scopes_supported?.includes("profile"));
});

test("authorization-server discovery publishes the configured Clerk issuer", async () => {
  const response = await fetch(`${baseUrl}/.well-known/oauth-authorization-server`);
  assert.equal(response.status, 200);
  const metadata = await response.json();
  assert.equal(metadata.issuer, clerkIssuer);
  assert.ok(metadata.authorization_endpoint);
  assert.ok(metadata.token_endpoint);
});

test("missing bearer token is rejected with an MCP OAuth challenge", async () => {
  const response = await postMcp({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: { name: "get_nova_tasks", arguments: {} }
  });
  assert.equal(response.status, 401);
  const challenge = response.headers.get("www-authenticate") || "";
  assert.match(challenge, /Bearer/i);
  assert.match(challenge, /resource_metadata=/i);
});

test("Clerk sign-in access token can call an authenticated MCP tool", {
  skip: !validToken && "Set MCP_TEST_VALID_ACCESS_TOKEN after completing Clerk OAuth sign-in."
}, async () => {
  const response = await callGetTasks(validToken);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.jsonrpc, "2.0");
  assert.equal(payload.id, 2);
  assert.ok(payload.result?.content?.some((item) => item.type === "text"));
});

test("expired OAuth access token is rejected", {
  skip: !expiredToken && "Set MCP_TEST_EXPIRED_ACCESS_TOKEN to an expired Clerk OAuth access token."
}, async () => {
  const response = await postMcp({
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: { name: "get_nova_tasks", arguments: {} }
  }, expiredToken);
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate") || "", /invalid_token/i);
});

test("OAuth access token for a different audience is rejected", {
  skip: !wrongAudienceToken && "Set MCP_TEST_WRONG_AUDIENCE_ACCESS_TOKEN to a Clerk OAuth access token for another resource."
}, async () => {
  const response = await postMcp({
    jsonrpc: "2.0",
    id: 12,
    method: "tools/call",
    params: { name: "get_nova_tasks", arguments: {} }
  }, wrongAudienceToken);
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate") || "", /invalid_token/i);
});

test("concurrent stateless authenticated tool calls do not share request state", {
  skip: !validToken && "Set MCP_TEST_VALID_ACCESS_TOKEN after completing Clerk OAuth sign-in."
}, async () => {
  const responses = await Promise.all([
    callGetTasks(validToken),
    callGetTasks(validToken),
    callGetTasks(validToken)
  ]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.ok(payload.result?.content?.some((item) => item.type === "text"));
  }
});
