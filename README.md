# NOVA AI Bridge

NOVA AI Bridge is an OAuth-protected Model Context Protocol (MCP) server and Android-friendly web companion that delegates tasks to Google Gemini.

## Companion app\n\nThe `public/` directory contains the Android-friendly web companion. It uses Clerk browser sign-in and sends tasks to the server through the authenticated `POST /api/tasks` endpoint. The backend checks the signed-in Clerk user, validates the task, and limits each account to five submissions per minute. The Gemini API key is used only on the server and is never returned to the browser.\n\nThe companion keeps up to 50 notes and 20 recent task results in browser `localStorage`, under a key scoped to the signed-in Clerk user. This is device/browser-local storage, not encrypted cloud storage or cross-device sync. Browser site-data clearing can erase it. Do not save passwords, API keys, access tokens, or other secrets in local memory.\n\nThe `GET /api/config` endpoint returns only the Clerk publishable key needed by ClerkJS; it never returns the Clerk secret key or Gemini API key.\n\n## Available tools

- `assign_gemini_task`: sends a task and expected result to Gemini.
- `get_nova_tasks`: lists tasks recorded during the current server process.

## Authentication and resource protection

Clerk handles OAuth sign-in and consent. The server uses Clerk's `clerkInstrumentHandler()` with the exact `MCP_RESOURCE_URL`. With supported Clerk SDK versions, it accepts OAuth access tokens (not Clerk browser/session tokens) and verifies the token signature, expiry, configured resource audience, and required `profile` scope. Missing or rejected tokens receive a Bearer `WWW-Authenticate` challenge pointing to the protected-resource metadata.

The server sets `discoverable: false`, so unauthenticated clients cannot list tool names or schemas. Keep all API keys and secret keys in the hosting provider's secret settings.

## Required environment variables

- `GEMINI_API_KEY`: Google Gemini API key.
- `CLERK_SECRET_KEY`: Clerk instance secret key.
- `CLERK_PUBLISHABLE_KEY`: Clerk instance publishable key.
- `MCP_RESOURCE_URL`: exact public MCP endpoint, including `/mcp`.\n\nThe companion reuses `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from the same Clerk instance; no additional environment variables are required.

For the existing Render service:

```text
MCP_RESOURCE_URL=https://nova-ai-bridge.onrender.com/mcp
```

The configured Clerk issuer is:

```text
https://intense-meerkat-4805.clerk.accounts.dev
```

Never commit secret values or access tokens to GitHub or send them in chat.

## Clerk setup

1. In Clerk Dashboard, open **Agents → MCP servers** and register the exact URL `https://nova-ai-bridge.onrender.com/mcp`.
2. Confirm **Include Audience** is enabled for OAuth access tokens. Re-authorize clients after enabling it so new tokens contain the exact MCP resource audience.
3. Keep PKCE enabled. Enable public MCP clients / CIMD only if that matches the intended client access policy.
4. Ensure the `profile` scope is available.
5. Keep `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, and `MCP_RESOURCE_URL` in Render environment settings.
6. Deploy, then use Clerk Dashboard **Re-test connection**.

## Discovery endpoints

- `/mcp` — protected MCP endpoint.
- `/.well-known/oauth-protected-resource/mcp` — public RFC 9728 protected-resource metadata; advertises the exact resource and Clerk authorization server.
- `/.well-known/oauth-authorization-server` — compatibility discovery endpoint backed by Clerk.

## Stateless request lifecycle

The MCP SDK's `createMcpHandler(createServer)` factory creates a fresh MCP server/transport for each HTTP request. Tool definitions are registered on each fresh server. Task history remains in process memory, shared by the application, and is limited to the latest 100 records.

## Tests

Run:

```bash
npm test
```

Metadata and missing-token tests run without user tokens. Authenticated integration tests require test-only environment variables and a dedicated Clerk development/test instance:

- `MCP_TEST_BASE_URL`: server base URL (defaults to `http://127.0.0.1:3000`).
- `MCP_TEST_VALID_ACCESS_TOKEN`: OAuth access token obtained after completing Clerk sign-in for this MCP resource.
- `MCP_TEST_EXPIRED_ACCESS_TOKEN`: expired OAuth access token issued by the test instance.
- `MCP_TEST_WRONG_AUDIENCE_ACCESS_TOKEN`: OAuth access token issued by the same test instance for a different resource.
- `CLERK_ISSUER_URL`: expected Clerk issuer (defaults to the development issuer above).\n\nThe companion integration tests also check that the public config contains only the publishable key and that unauthenticated or invalid-token task requests are rejected before Gemini is called.

The test suite never prints tokens. Do not put test tokens in source files, GitHub, screenshots, or chat. Tests that need an unavailable token are reported as skipped, not passed. Complete a real Clerk sign-in with an MCP client to obtain the valid access token for the success and concurrency tests.

## Current limitations

- MCP task history is in process memory and is cleared when Render restarts the service. The companion's recent task history and notes are local to the browser/device and do not sync across devices.\n- Browser local storage is not encrypted by this app. Do not save secrets or sensitive information there.\n- The companion UI requires the same Clerk application to have browser sign-in enabled and its allowed origins/redirect URLs configured for the deployed NOVA domain.
- This version delegates tasks to Gemini. It does not yet implement automatic ChatGPT review, correction loops, multi-agent orchestration, or file editing.
- A successful Render deployment does not by itself prove OAuth sign-in or Gemini execution. Run the integration tests and Clerk Dashboard connection check after deployment.


## Android companion dashboard (foundation)

The `public/` directory contains a responsive, installable-web-app foundation for Android browsers. It provides a server health indicator and build-progress view. It does not inject a plugin into the Gemini Android app and does not expose the Gemini API key to the browser.

After deploying the branch, open the service root URL in Chrome on Android. Use Chrome's **Add to Home screen** option to create a home-screen shortcut. The dashboard checks the public `/health` endpoint. Task submission from this UI is intentionally not enabled yet; the next milestone must add authenticated task submission before exposing any task controls.

To preview locally:

```bash
npm install
npm start
```

Then open `http://localhost:3000` in a browser.
