
import { GoogleGenAI } from "@google/genai";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  throw new Error("GEMINI_API_KEY is not configured.");
}

const ai = new GoogleGenAI({ apiKey });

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
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: question
    });

    return {
      content: [
        {
          type: "text",
          text: response.text ?? "Gemini returned an empty response."
        }
      ]
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
