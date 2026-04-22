import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";
import { isLocalDraftId } from "../utils/article-id.js";

const input = z.object({
  articleId: z.string(),
  source: z.enum(["auto", "local", "contentful"]).default("auto"),
});

type Input = z.infer<typeof input>;

export const getArticleTool: ToolDefinition<Input> = {
  name: "get_article",
  description:
    "Get article detail by articleId. `source` can be auto (local first, fall back to Contentful), local, or contentful.",
  inputSchema: input,
  handler: async (i, ctx) => {
    if (i.source === "contentful" && isLocalDraftId(i.articleId)) {
      throw new Error(
        `Cannot fetch local draft '${i.articleId}' from Contentful`
      );
    }

    if (i.source === "local" || i.source === "auto") {
      const local = await ctx.local.read(i.articleId);
      if (local) {
        return {
          articleId: local.articleId,
          title: extractTitle(local.body) ?? "(untitled)",
          body: local.body,
          tags: [],
          updatedAt: local.mtime.toISOString(),
          source: "local" as const,
        };
      }
      if (i.source === "local") {
        throw new Error(`Local article not found: ${i.articleId}`);
      }
    }

    const remote = await ctx.contentful.getArticle(i.articleId);
    if (!remote) throw new Error(`Article not found: ${i.articleId}`);
    return remote;
  },
};

function extractTitle(body: string): string | undefined {
  const fmMatch = body.match(/^---\n([\s\S]*?)\n---/);
  if (fmMatch) {
    const titleLine = fmMatch[1]?.match(/^title:\s*(.+)$/m);
    if (titleLine) return titleLine[1]!.trim();
  }
  const h1 = body.match(/^#\s+(.+)$/m);
  return h1?.[1]?.trim();
}
