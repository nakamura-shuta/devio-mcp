import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { ZodSchema } from "zod/v3";
import { loadConfig } from "./config.js";
import { LocalAdapter } from "./adapters/local.js";
import { ContentfulAdapter } from "./adapters/contentful.js";
import { tools, type ToolContext } from "./tools/index.js";

async function main(): Promise<void> {
  const cfg = loadConfig();
  const ctx: ToolContext = {
    contentful: new ContentfulAdapter(cfg.contentful),
    local: new LocalAdapter(cfg.articlesDir),
  };

  const server = new Server(
    { name: "devio-mcp", version: "0.1.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: zodToJsonSchema(t.inputSchema as unknown as ZodSchema) as Record<string, unknown>,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const tool = tools.find((t) => t.name === req.params.name);
    if (!tool) {
      throw new Error(`Unknown tool: ${req.params.name}`);
    }
    const input = tool.inputSchema.parse(req.params.arguments ?? {});
    const result = await tool.handler(input, ctx);
    return {
      content: [
        { type: "text", text: JSON.stringify(result, null, 2) },
      ],
    };
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[devio-mcp] Fatal:", err);
  process.exit(1);
});
