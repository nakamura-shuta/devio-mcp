import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";
import type { ArticleSummary } from "../types.js";
import { isLocalDraftId } from "../utils/article-id.js";

const inputShape = {
  status: z.enum(["draft", "published", "changed", "archived", "all"]).optional(),
  updatedAfter: z.string().optional(),
  limit: z.number().int().positive().max(50).optional(),
};
type Input = z.infer<z.ZodObject<typeof inputShape>>;

export const listMyArticlesTool: ToolDefinition<typeof inputShape> = {
  name: "list_my_articles",
  description:
    "List my articles with optional status filter. Merges Contentful entries with MCP-created local drafts (_draft_*.md files not present in Contentful). Contentful entries that also exist locally are annotated with localPath.",
  inputShape,
  handler: async (i, ctx): Promise<ArticleSummary[]> => {
    const [remote, localIds] = await Promise.all([
      ctx.contentful.listMyArticles(i),
      ctx.local.list(),
    ]);
    const remoteIds = new Set(remote.map((r) => r.articleId));

    // Pre-read local files we care about: either (a) has a matching remote entry,
    // or (b) is a local-only draft (_draft_*).
    const localMap = new Map<
      string,
      { filePath: string; body: string; mtime: Date }
    >();
    for (const id of localIds) {
      const needs = remoteIds.has(id) || isLocalDraftId(id);
      if (!needs) continue;
      const f = await ctx.local.read(id);
      if (f) {
        localMap.set(id, {
          filePath: f.filePath,
          body: f.body,
          mtime: f.mtime,
        });
      }
    }

    const out: ArticleSummary[] = [];

    // Contentful entries with local annotation
    for (const r of remote) {
      const local = localMap.get(r.articleId);
      out.push(local ? { ...r, localPath: local.filePath } : r);
    }

    // Local-only drafts, filtered by status / updatedAfter
    const includeLocalDrafts =
      !i.status || i.status === "all" || i.status === "draft";
    if (includeLocalDrafts) {
      for (const id of localIds) {
        if (remoteIds.has(id)) continue;
        if (!isLocalDraftId(id)) continue;
        const f = localMap.get(id);
        if (!f) continue;
        const mtimeIso = f.mtime.toISOString();
        if (i.updatedAfter && mtimeIso < i.updatedAfter) continue;
        out.push({
          articleId: id,
          title: extractTitle(f.body) ?? "(untitled)",
          status: "draft",
          source: "local-only",
          updatedAt: mtimeIso,
          localPath: f.filePath,
        });
      }
    }

    // Sort merged result by updatedAt DESC (entries without updatedAt go last)
    out.sort((a, b) => {
      const ta = a.updatedAt ?? "";
      const tb = b.updatedAt ?? "";
      if (ta === tb) return 0;
      return ta < tb ? 1 : -1;
    });

    return out.slice(0, i.limit ?? 10);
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
