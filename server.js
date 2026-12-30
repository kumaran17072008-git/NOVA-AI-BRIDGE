
import { GoogleGenAI } from "@google/genai";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { z } from "zod";

const apiKey = process.env.GEMINI_API_KEY;
const accessToken = process.env.NOVA_ACCESS_TOKEN;

if (!apiKey || !accessToken) {
  throw new Error("Missing required environment variables.");
}

const ai = new GoogleGenAI({ apiKey });
const app = createMcpExpressApp({ host: "0.0.0.0" });

const tasks = [];

app.get("/health", (req, res) => {
  res.json({
    status: "NOVA AI Bridge is running",
    version: "2.0.0",
    feature: "AI Task Manager"
  });
});

app.post("/mcp", async (req, res) => {
  if (req.headers.authorization !== `Bearer ${accessToken}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const server = new McpServer({
    name: "NOVA AI Bridge",
    version: "2.0.0"
  });

  server.tool(
    "assign_gemini_task",
    "Assign a task to Gemini and receive its result.",
    {
      task: z.string().min(1).max(10000),
      expected_result: z.string().min(1).max(2000)
    },
    async ({ task, expected_result }) => {
      const taskId = `NOVA-${Date.now()}`;

      const record = {
        taskId,
        task,
        expected_result,
        assignedTo: "Gemini",
        status: "in_progress"
      };

      tasks.push(record);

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

        return {
          content: [{
            type: "text",
            text: JSON.stringify(record, null, 2)
          }]
        };
      } catch (error) {
        record.status = "failed";

        return {
          content: [{
            type: "text",
            text: `Task ${taskId} failed. Please retry.`
          }],
          isError: true
        };
      }
    }
  );

  server.tool(
    "get_nova_tasks",
    "View tasks assigned to Gemini during this server session.",
    {},
    async () => ({
      content: [{
        type: "text",
        text: JSON.stringify(tasks, null, 2)
      }]
    })
  );

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);

    res.on("close", () => {
      transport.close();
      server.close();
    });
  } catch (error) {
    console.error("MCP error:", error);

    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`NOVA AI Bridge running on port ${PORT}`);
});
