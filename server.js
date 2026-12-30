
import { GoogleGenAI } from "@google/genai";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { z } from "zod";

const apiKey = process.env.GEMINI_API_KEY;
const accessToken = process.env.NOVA_ACCESS_TOKEN;

if (!apiKey || !accessToken) {
  throw new Error("Required environment variables are missing.");
}

const ai = new GoogleGenAI({ apiKey });
const app = createMcpExpressApp({ host: "0.0.0.0" });

app.get("/health", (req, res) => {
  res.json({ status: "NOVA AI Bridge is running" });
});

app.post("/mcp", async (req, res) => {
  const auth = req.headers.authorization;

  if (auth !== `Bearer ${accessToken}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const server = new McpServer({
    name: "NOVA AI Bridge",
    version: "1.0.0"
  });

  server.tool(
    "ask_gemini",
    "Send a question to Gemini AI and return its response.",
    {
      question: z.string().min(1).max(10000)
    },
    async ({ question }) => {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: question
        });

        return {
          content: [{
            type: "text",
            text: response.text ?? "Gemini returned an empty response."
          }]
        };
      } catch {
        return {
          content: [{
            type: "text",
            text: "Gemini request failed. Please try again."
          }],
          isError: true
        };
      }
    }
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
    console.error("MCP request failed:", error);

    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`NOVA AI Bridge running on port ${PORT}`);
});
