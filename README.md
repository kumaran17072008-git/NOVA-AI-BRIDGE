# NOVA AI Bridge

NOVA AI Bridge is an OAuth-protected Model Context Protocol (MCP) server that delegates tasks to Google Gemini.

## Available tools

- `assign_gemini_task`: sends a task and expected result to Gemini.
- `get_nova_tasks`: lists tasks recorded during the current server process.

## Authentication

Clerk handles OAuth sign-in and consent. The server verifies Clerk access tokens, including the MCP resource audience and required scope, before serving tools. Keep all API keys and secret keys in your hosting provider's secret settings.

## Required environment variables

Set these in your hosting provider's environment settings:

- `GEMINI_API_KEY`: Google Gemini API key.
- `CLERK_SECRET_KEY`: Clerk instance secret key.
- `CLERK_PUBLISHABLE_KEY`: Clerk instance publishable key.
- `MCP_RESOURCE_URL`: exact public MCP endpoint, including `/mcp`.

For the existing Render service:

```text
MCP_RESOURCE_URL=https://nova-ai-bridge.onrender.com/mcp
```

Never commit secret values to GitHub or send them in chat.

## Clerk setup required before OAuth works

1. Create or select a Clerk application.
2. In Clerk Dashboard, open **Agents → MCP servers** and register the exact `MCP_RESOURCE_URL`.
3. Enable public MCP clients / Client ID Metadata Documents (CIMD) if that is the intended client access policy. Keep PKCE enabled.
4. Ensure the Clerk instance has audience claims enabled and the `profile` scope available.
5. Add `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, and `MCP_RESOURCE_URL` to Render environment settings.
6. Deploy the service and run Clerk's MCP connection check before connecting a client.

## MCP discovery endpoints

- `/mcp` — OAuth-protected MCP endpoint.
- `/.well-known/oauth-protected-resource/mcp` — protected resource metadata.
- `/.well-known/oauth-authorization-server` — compatibility authorization-server metadata.

## Render migration checklist

- Keep `GEMINI_API_KEY` secret.
- Add the two Clerk keys and `MCP_RESOURCE_URL`.
- Do not remove the old `NOVA_ACCESS_TOKEN` until OAuth is deployed and verified. This version no longer reads it.
- Render must use Node.js 22.18 or later.

## Current limitations

- Task history is held in process memory, limited to the latest 100 records, and is cleared when the service restarts.
- This version delegates tasks to Gemini. It does not yet implement automatic ChatGPT review, correction loops, multi-agent orchestration, or file editing.
- OAuth connection and Gemini task execution have not yet been verified on the deployed Render service.
