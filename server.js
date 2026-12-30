import { GoogleGenAI } from "@google/genai";
import {
  clerkInstrumentHandler,
  clerkInstrumentServer,
  authorizationServerMetadataHandler,
  protectedResourceMetadataHandler
} from "@clerk/mcp-tools/express";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import express from "express";
import { clerkMiddleware, getAuth } from "@clerk/express";
import cors from "cors";
import * as z from "zod/v4";
import { createNOVAEngine, availableProviders } from "./lib/ai-engine.js";

const requiredEnv = [
  "GEMINI_API_KEY",
  "CLERK_SECRET_KEY",
  "CLERK_PUBLISHABLE_KEY",
  "MCP_RESOURCE_URL"
];

for (const name of requiredEnv) {
  if (!process.env[name]) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
}

const resourceUrl = process.env.MCP_RESOURCE_URL;
const parsedResourceUrl = new URL(resourceUrl);

if (
  parsedResourceUrl.pathname !== "/mcp" ||
  parsedResourceUrl.search ||
  parsedResourceUrl.hash ||
  parsedResourceUrl.username ||
  parsedResourceUrl.password
) {
  throw new Error("MCP_RESOURCE_URL must be the exact public MCP endpoint ending in /mcp, without credentials, query, or fragment.");
}

if (process.env.NODE_ENV === "production" && parsedResourceUrl.protocol !== "https:") {
  throw new Error("MCP_RESOURCE_URL must use HTTPS in production.");
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const novaAI = createNOVAEngine(ai);
const app = express();
const tasks = [];
const taskRateLimits = new Map();
const taskRequestSchema = z.object({ task: z.string().trim().min(1).max(12000), provider: z.enum(["auto", "gemini", "openai", "claude"]).default("auto"), memoryContext: z.string().max(6000).default("") }).strict();
const mcpAuthOptions = {
  resourceUrl,
  requiredScopes: ["profile"],
  discoverable: false
};

app.use("/api", clerkMiddleware());
app.use(cors({ exposedHeaders: ["WWW-Authenticate"] }));
app.use(express.json({ limit: "20kb" }));
app.use(express.static("public", { extensions: ["html"] }));

app.get("/api/config", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ clerkPublishableKey: process.env.CLERK_PUBLISHABLE_KEY, providers: availableProviders().map(({ id, label }) => ({ id, label })) });
});

app.post("/api/tasks", async (req, res) => {
  const auth = getAuth(req);
  if (!auth.isAuthenticated || !auth.userId) {
    return res.status(401).json({ error: "Sign in to use NOVA." });
  }

  const parsed = taskRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Enter a task between 1 and 12,000 characters." });
  }

  const now = Date.now();
  const limit = taskRateLimits.get(auth.userId) ?? { count: 0, resetAt: now + 60_000 };
  if (now >= limit.resetAt) {
    limit.count = 0;
    limit.resetAt = now + 60_000;
  }
  if (limit.count >= 5) {
    return res.status(429).json({ error: "Task limit reached. Please wait a minute and try again." });
  }
  limit.count += 1;
  taskRateLimits.set(auth.userId, limit);
  if (taskRateLimits.size > 1000) {
    const oldestKey = taskRateLimits.keys().next().value;
    if (oldestKey) taskRateLimits.delete(oldestKey);
  }

  const taskId = `NOVA-${now}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const outcome = await novaAI.run(parsed.data.task, parsed.data.provider, parsed.data.memoryContext);

    return res.json({
      taskId,
      status: "completed",
      result: outcome.result,
      provider: outcome.provider,
      reviewer: outcome.reviewer,
      reviewed: outcome.reviewed,
      createdAt: new Date(now).toISOString()
    });
  } catch (error) {
    console.error("Authenticated Gemini task failed:", error);
    return res.status(502).json({ error: "Gemini could not complete this task. Please try again." });
  }
});

app.get("/health", (req, res) => {
  res.json({
    status: "NOVA AI Bridge is running",
    version: "3.2.0",
    feature: "Multi-provider NOVA AI task manager with Clerk OAuth"
  });
});

function createServer() {
  const server = new McpServer({
    name: "NOVA AI Bridge",
    version: "3.1.0"
  });

  clerkInstrumentServer(server);

  server.registerTool(
    "assign_gemini_task",
    {
      description: "Assign a task to NOVA AI routing and receive its result, with independent review when another provider is configured.",
      inputSchema: {
        task: z.string().min(1).max(10000),
        expected_result: z.string().min(1).max(2000)
      }
    },
    async ({ task, expected_result }) => {
      const taskId = `NOVA-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const record = {
        taskId,
        task,
        expected_result,
        assignedTo: "Gemini",
        status: "in_progress"
      };

      tasks.push(record);
      if (tasks.length > 100) tasks.shift();

      try {
        const outcome = await novaAI.run(`${task}\n\nExpected result:\n${expected_result}`);
        record.status = "completed";
        record.result = outcome.result;
        record.assignedTo = outcome.provider;
        record.reviewedBy = outcome.reviewer;
      } catch (error) {
        console.error("Gemini task failed:", error);
        record.status = "failed";
        record.result = "Gemini could not complete this task. Please retry.";

        return {
          content: [{
            type: "text",
            text: JSON.stringify(record, null, 2)
          }],
          isError: true
        };
      }

      return {
        content: [{
          type: "text",
          text: JSON.stringify(record, null, 2)
        }]
      };
    }
  );

  server.registerTool(
    "get_nova_tasks",
    {
      description: "View Gemini tasks recorded during the current server process.",
      inputSchema: {}
    },
    async () => ({
      content: [{
        type: "text",
        text: JSON.stringify(tasks, null, 2)
      }]
    })
  );

  return server;
}

// MCP SDK 2.x creates a fresh server and stateless transport per request.
const mcpHandler = createMcpHandler(createServer);
const authenticatedMcpHandler = clerkInstrumentHandler(mcpHandler, mcpAuthOptions);

app.all("/mcp", authenticatedMcpHandler);

// Public OAuth discovery endpoints; protected-resource metadata points to Clerk.
app.all(
  "/.well-known/oauth-protected-resource/mcp",
  protectedResourceMetadataHandler(mcpAuthOptions)
);
app.all(
  "/.well-known/oauth-authorization-server",
  authorizationServerMetadataHandler()
);

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`NOVA AI Bridge 3.2.0 running on port ${PORT}`);
});
