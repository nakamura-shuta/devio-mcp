import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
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

  const server = new McpServer({ name: "devio-mcp", version: "0.1.0" });

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.inputShape,
      },
      async (args: unknown) => {
        try {
          const result = await tool.handler(
            args as Parameters<typeof tool.handler>[0],
            ctx
          );
          return {
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            content: [{ type: "text", text: message }],
            isError: true,
          };
        }
      }
    );
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[devio-mcp] Fatal:", err);
  process.exit(1);
});
