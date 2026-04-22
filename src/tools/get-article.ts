import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";
import { isLocalDraftId } from "../utils/article-id.js";

const inputShape = {
  articleId: z.string(),
  source: z.enum(["auto", "local", "contentful"]).optional(),
};

type Input = z.infer<z.ZodObject<typeof inputShape>>;

export const getArticleTool: ToolDefinition<typeof inputShape> = {
  name: "get_article",
  description:
    "Get article detail by articleId. `source` can be auto (local first, fall back to Contentful), local, or contentful.",
  inputShape,
  handler: async (i, ctx) => {
    const source = i.source ?? "auto";

    if (source === "contentful" && isLocalDraftId(i.articleId)) {
      throw new Error(
        `Cannot fetch local draft '${i.articleId}' from Contentful`
      );
    }

    if (source === "local" || source === "auto") {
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
      if (source === "local") {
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
