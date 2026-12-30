import { GoogleGenAI } from "@google/genai";
import {
  clerkInstrumentHandler,
  clerkInstrumentServer,
  authorizationServerMetadataHandler,
  protectedResourceMetadataHandler
} from "@clerk/mcp-tools/express";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import express from "express";
import cors from "cors";
import * as z from "zod/v4";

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
const app = express();
const tasks = [];
const mcpAuthOptions = {
  resourceUrl,
  requiredScopes: ["profile"],
  discoverable: false
};

app.use(cors({ exposedHeaders: ["WWW-Authenticate"] }));
app.use(express.json());
app.use(express.static("public", { extensions: ["html"] }));

app.get("/health", (req, res) => {
  res.json({
    status: "NOVA AI Bridge is running",
    version: "3.1.0",
    feature: "Gemini task manager with Clerk OAuth"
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
      description: "Assign a task to Gemini and receive its result.",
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
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: `
You are a member of the NOVA AI development team.

TASK:
${task}

EXPECTED RESULT:
${expected_result}

Complete the task and explain your result clearly.
Do not claim to have changed external files.
`
        });

        record.status = "completed";
        record.result = response.text ?? "No result returned.";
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
  console.log(`NOVA AI Bridge 3.1.0 running on port ${PORT}`);
});
