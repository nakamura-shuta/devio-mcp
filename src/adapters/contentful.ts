import { createClient, type PlainClientAPI } from "contentful-management";
import type {
  ArticleDetail,
  ArticleSummary,
  AllArticleResult,
  ArticleStatus,
} from "../types.js";

export interface ContentfulAdapterConfig {
  accessToken: string;
  spaceId: string;
  environmentId: string;
  authorId: string;
  articleContentType: string;
}

const DEFAULT_LOCALE = "en-US";

export class ContentfulAdapter {
  private cfg: ContentfulAdapterConfig;
  private client: PlainClientAPI;

  constructor(cfg: ContentfulAdapterConfig) {
    this.cfg = cfg;
    this.client = createClient({ accessToken: cfg.accessToken });
  }

  private async getEntries(queryParams: Record<string, unknown>) {
    return await this.client.entry.getMany({
      spaceId: this.cfg.spaceId,
      environmentId: this.cfg.environmentId,
      query: queryParams,
    });
  }

  private async getEntryById(entryId: string) {
    return await this.client.entry.get({
      spaceId: this.cfg.spaceId,
      environmentId: this.cfg.environmentId,
      entryId,
    });
  }

  private pickLocalized<T>(field: Record<string, T> | undefined): T | undefined {
    if (!field) return undefined;
    if (DEFAULT_LOCALE in field) return field[DEFAULT_LOCALE];
    const values = Object.values(field);
    return values[0];
  }

  // Status determination matches the DevIO VSCode extension's logic.
  // See devio-vscode-plugin/src/contentful/contentfulUtil.ts.
  private statusFromSys(sys: {
    archivedVersion?: number;
    publishedVersion?: number;
    version?: number;
  }): ArticleStatus | undefined {
    if (sys.archivedVersion) return "archived";
    if (!sys.publishedVersion) return "draft";
    if (
      typeof sys.version === "number" &&
      sys.version === sys.publishedVersion + 1
    ) {
      return "published";
    }
    if (
      typeof sys.version === "number" &&
      sys.version >= sys.publishedVersion + 2
    ) {
      return "changed";
    }
    return undefined;
  }

  // Coarse-grained Contentful-side filter. "published" matches both published
  // and changed entries at query time; strict filtering is applied in-process
  // via filterItemsByStatus() because Contentful cannot distinguish
  // version == publishedVersion+1 vs version >= publishedVersion+2 in a query.
  private applyStatusFilter(
    query: Record<string, unknown>,
    status: "draft" | "published" | "changed" | "archived" | "all" | undefined
  ): void {
    if (!status || status === "all") return;
    if (status === "archived") {
      query["sys.archivedAt[exists]"] = "true";
      return;
    }
    query["sys.archivedAt[exists]"] = "false";
    if (status === "published" || status === "changed") {
      query["sys.publishedAt[exists]"] = "true";
    } else if (status === "draft") {
      query["sys.publishedAt[exists]"] = "false";
    }
  }

  private filterItemsByStatus<
    T extends {
      sys: { archivedVersion?: number; publishedVersion?: number; version?: number };
    },
  >(
    items: T[],
    status: "draft" | "published" | "changed" | "archived" | "all" | undefined
  ): T[] {
    if (!status || status === "all") return items;
    return items.filter((it) => this.statusFromSys(it.sys) === status);
  }

  async listMyArticles(params: {
    status?: "draft" | "published" | "changed" | "archived" | "all";
    updatedAfter?: string;
    limit?: number;
  }): Promise<ArticleSummary[]> {
    const query: Record<string, unknown> = {
      content_type: this.cfg.articleContentType,
      "fields.author.sys.id": this.cfg.authorId,
      limit: params.limit ?? 10,
      order: "-sys.updatedAt",
    };
    if (params.updatedAfter) {
      query["sys.updatedAt[gte]"] = params.updatedAfter;
    }
    this.applyStatusFilter(query, params.status);
    const res = await this.getEntries(query);
    type RawItem = {
      sys: {
        id: string;
        updatedAt: string;
        archivedVersion?: number;
        publishedVersion?: number;
        version?: number;
      };
      fields: {
        title?: Record<string, string>;
        slug?: Record<string, string>;
      };
    };
    const filtered = this.filterItemsByStatus(
      res.items as unknown as RawItem[],
      params.status
    );
    return filtered.map((item) => ({
      articleId: item.sys.id,
      title: this.pickLocalized<string>(item.fields.title) ?? "(untitled)",
      slug: this.pickLocalized<string>(item.fields.slug),
      status: this.statusFromSys(item.sys),
      updatedAt: item.sys.updatedAt,
      source: "contentful" as const,
    }));
  }

  async searchMyArticles(params: {
    query: string;
    status?: "draft" | "published" | "changed" | "all";
    limit?: number;
  }): Promise<ArticleSummary[]> {
    const q: Record<string, unknown> = {
      content_type: this.cfg.articleContentType,
      "fields.author.sys.id": this.cfg.authorId,
      query: params.query,
      limit: params.limit ?? 10,
    };
    this.applyStatusFilter(q, params.status);
    const res = await this.getEntries(q);
    type RawItem = {
      sys: {
        id: string;
        updatedAt?: string;
        archivedVersion?: number;
        publishedVersion?: number;
        version?: number;
      };
      fields: {
        title?: Record<string, string>;
        slug?: Record<string, string>;
        content?: Record<string, string>;
      };
    };
    const filtered = this.filterItemsByStatus(
      res.items as unknown as RawItem[],
      params.status
    );
    return filtered.map((item) => ({
      articleId: item.sys.id,
      title: this.pickLocalized<string>(item.fields.title) ?? "(untitled)",
      slug: this.pickLocalized<string>(item.fields.slug),
      status: this.statusFromSys(item.sys),
      snippet: this.makeSnippet(
        this.pickLocalized<string>(item.fields.content) ?? "",
        params.query
      ),
      source: "contentful" as const,
    }));
  }

  async searchAllArticles(params: {
    query: string;
    limit?: number;
  }): Promise<AllArticleResult[]> {
    const res = (await this.getEntries({
      content_type: this.cfg.articleContentType,
      query: params.query,
      limit: params.limit ?? 10,
    })) as unknown as {
      items: Array<{
        sys: { id: string; publishedAt?: string };
        fields: Record<string, Record<string, unknown> | undefined>;
      }>;
    };

    // Collect unique author Link IDs and batch-fetch authorProfile entries
    // (CMA PlainClient does not auto-resolve Link fields; no `include` support).
    const authorIds = new Set<string>();
    for (const item of res.items) {
      const authorLink = this.pickLocalized<{ sys: { id: string } }>(
        item.fields.author as Record<string, { sys: { id: string } }> | undefined
      );
      if (authorLink?.sys.id) authorIds.add(authorLink.sys.id);
    }

    const authorDisplayNames = new Map<string, string>();
    if (authorIds.size > 0) {
      try {
        const authorsRes = (await this.getEntries({
          "sys.id[in]": Array.from(authorIds).join(","),
          limit: 100,
        })) as unknown as {
          items: Array<{
            sys: { id: string };
            fields: { displayName?: Record<string, string> };
          }>;
        };
        for (const a of authorsRes.items) {
          const name = this.pickLocalized<string>(a.fields.displayName);
          if (name) authorDisplayNames.set(a.sys.id, name);
        }
      } catch {
        // Author lookup failure: leave names empty rather than fail the whole search.
      }
    }

    return res.items.map((item) => {
      const content =
        this.pickLocalized<string>(
          item.fields.content as Record<string, string> | undefined
        ) ?? "";
      const authorLink = this.pickLocalized<{ sys: { id: string } }>(
        item.fields.author as Record<string, { sys: { id: string } }> | undefined
      );
      const authorName =
        (authorLink && authorDisplayNames.get(authorLink.sys.id)) ?? "";
      return {
        articleId: item.sys.id,
        title:
          this.pickLocalized<string>(
            item.fields.title as Record<string, string> | undefined
          ) ?? "(untitled)",
        authorName,
        publishedAt: item.sys.publishedAt ?? "",
        snippet: this.makeSnippet(content, params.query),
        url: this.buildUrl(item.fields),
      };
    });
  }

  async getArticle(articleId: string): Promise<ArticleDetail | null> {
    try {
      const raw: unknown = await this.getEntryById(articleId);
      const item = raw as {
        sys: {
          id: string;
          updatedAt: string;
          archivedAt?: string;
          publishedAt?: string;
          publishedVersion?: number;
          version?: number;
        };
        fields: {
          title?: Record<string, string>;
          content?: Record<string, string>;
          slug?: Record<string, string>;
          tags?: Record<string, Array<{ sys: { id: string } }>>;
          author?: Record<string, { sys: { id: string } }>;
        };
      };
      return {
        articleId: item.sys.id,
        title: this.pickLocalized<string>(item.fields.title) ?? "(untitled)",
        slug: this.pickLocalized<string>(item.fields.slug),
        status: this.statusFromSys(item.sys),
        tags:
          this.pickLocalized<Array<{ sys: { id: string } }>>(item.fields.tags)?.map(
            (t) => t.sys.id
          ) ?? [],
        authorId: this.pickLocalized<{ sys: { id: string } }>(item.fields.author)
          ?.sys.id,
        body: this.pickLocalized<string>(item.fields.content) ?? "",
        updatedAt: item.sys.updatedAt,
        source: "contentful",
      };
    } catch (err: unknown) {
      const e = err as { status?: number; name?: string };
      if (e?.status === 404 || e?.name === "NotFound") return null;
      throw err;
    }
  }

  private makeSnippet(body: string, query: string): string {
    if (!body) return "";
    const idx = body.toLowerCase().indexOf(query.toLowerCase());
    if (idx < 0) return body.slice(0, 160);
    const start = Math.max(0, idx - 80);
    const end = Math.min(body.length, idx + query.length + 80);
    return (
      (start > 0 ? "…" : "") +
      body.slice(start, end) +
      (end < body.length ? "…" : "")
    );
  }

  private buildUrl(
    fields: Record<string, Record<string, unknown> | undefined>
  ): string {
    const canonicalUrl = this.pickLocalized<string>(
      fields.canonicalUrl as Record<string, string> | undefined
    );
    if (canonicalUrl) return canonicalUrl;
    const slug = this.pickLocalized<string>(
      fields.slug as Record<string, string> | undefined
    );
    if (!slug) return "";
    const lang =
      this.pickLocalized<string>(
        fields.language as Record<string, string> | undefined
      ) ?? "ja";
    if (lang === "ja") return `https://dev.classmethod.jp/articles/${slug}/`;
    return `https://dev.classmethod.jp/${lang}/articles/${slug}/`;
  }
}
