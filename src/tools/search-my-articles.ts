import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";
import type { ArticleSummary } from "../types.js";
import { isLocalDraftId } from "../utils/article-id.js";

const inputShape = {
  query: z.string().min(1),
  status: z.enum(["draft", "published", "changed", "all"]).optional(),
  limit: z.number().int().positive().max(50).optional(),
};
type Input = z.infer<z.ZodObject<typeof inputShape>>;

export const searchMyArticlesTool: ToolDefinition<typeof inputShape> = {
  name: "search_my_articles",
  description:
    "Search my articles by query (title + body). Merges local filesystem full-text search with Contentful search. For the same articleId, local content takes priority (newer WIP surfaces).",
  inputShape,
  handler: async (i, ctx): Promise<ArticleSummary[]> => {
    const [remote, localIds] = await Promise.all([
      ctx.contentful.searchMyArticles(i),
      ctx.local.list(),
    ]);

    const localHits = new Map<
      string,
      { filePath: string; title: string | undefined; snippet: string; mtime: Date }
    >();
    for (const id of localIds) {
      const f = await ctx.local.read(id);
      if (!f) continue;
      const hit = matchLocal(f.body, i.query);
      if (!hit) continue;
      localHits.set(id, {
        filePath: f.filePath,
        title: extractTitle(f.body),
        snippet: hit.snippet,
        mtime: f.mtime,
      });
    }

    const out: ArticleSummary[] = [];

    // Contentful entries in their original order; local overrides same articleId
    for (const r of remote) {
      const local = localHits.get(r.articleId);
      if (local) {
        out.push({
          ...r,
          source: "contentful+local",
          localPath: local.filePath,
          snippet: local.snippet,
        });
        localHits.delete(r.articleId);
      } else {
        out.push(r);
      }
    }

    // Pure-local additions: filter by status, then sort by mtime DESC, then append
    const localOnly: Array<{
      articleId: string;
      entry: { filePath: string; title: string | undefined; snippet: string; mtime: Date };
    }> = [];
    for (const [id, entry] of localHits) {
      if (!shouldIncludeLocal(id, i.status)) continue;
      localOnly.push({ articleId: id, entry });
    }
    localOnly.sort((a, b) => b.entry.mtime.getTime() - a.entry.mtime.getTime());

    for (const { articleId, entry } of localOnly) {
      out.push({
        articleId,
        title: entry.title ?? "(untitled)",
        status: isLocalDraftId(articleId) ? "draft" : undefined,
        source: isLocalDraftId(articleId) ? "local-only" : "local",
        snippet: entry.snippet,
        localPath: entry.filePath,
      });
    }

    return out.slice(0, i.limit ?? 10);
  },
};

function matchLocal(
  body: string,
  query: string
): { snippet: string } | null {
  const idx = body.toLowerCase().indexOf(query.toLowerCase());
  if (idx < 0) return null;
  const start = Math.max(0, idx - 80);
  const end = Math.min(body.length, idx + query.length + 80);
  return {
    snippet:
      (start > 0 ? "…" : "") +
      body.slice(start, end) +
      (end < body.length ? "…" : ""),
  };
}

function extractTitle(body: string): string | undefined {
  const fmMatch = body.match(/^---\n([\s\S]*?)\n---/);
  if (fmMatch) {
    const titleLine = fmMatch[1]?.match(/^title:\s*(.+)$/m);
    if (titleLine) return titleLine[1]!.trim();
  }
  const h1 = body.match(/^#\s+(.+)$/m);
  return h1?.[1]?.trim();
}

function shouldIncludeLocal(
  articleId: string,
  status: "draft" | "published" | "changed" | "all" | undefined
): boolean {
  if (!status || status === "all") return true;
  if (status === "draft") return isLocalDraftId(articleId);
  // status === "published" or "changed": exclude all local-only additions
  // (local-only entries by definition have no Contentful publish state)
  return false;
}
