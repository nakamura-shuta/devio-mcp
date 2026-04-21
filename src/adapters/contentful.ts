import { createClient } from "contentful-management";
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

type AnyEnv = {
  getEntries: (q: Record<string, unknown>) => Promise<{
    items: unknown[];
    includes?: { Entry?: unknown[] };
  }>;
  getEntry: (id: string) => Promise<unknown>;
};

export class ContentfulAdapter {
  private cfg: ContentfulAdapterConfig;
  private envPromise?: Promise<AnyEnv>;

  constructor(cfg: ContentfulAdapterConfig) {
    this.cfg = cfg;
  }

  private env(): Promise<AnyEnv> {
    if (!this.envPromise) {
      const client = createClient({ accessToken: this.cfg.accessToken }) as unknown as {
        getSpace: (id: string) => Promise<{
          getEnvironment: (id: string) => Promise<AnyEnv>;
        }>;
      };
      this.envPromise = client
        .getSpace(this.cfg.spaceId)
        .then((s) => s.getEnvironment(this.cfg.environmentId));
    }
    return this.envPromise;
  }

  private pickLocalized<T>(field: Record<string, T> | undefined): T | undefined {
    if (!field) return undefined;
    if (DEFAULT_LOCALE in field) return field[DEFAULT_LOCALE];
    const values = Object.values(field);
    return values[0];
  }

  private statusFromSys(sys: {
    archivedAt?: string;
    publishedAt?: string;
    publishedVersion?: number;
    version?: number;
  }): ArticleStatus | undefined {
    if (sys.archivedAt) return "archived";
    if (sys.publishedAt) {
      if (
        typeof sys.publishedVersion === "number" &&
        typeof sys.version === "number" &&
        sys.publishedVersion === sys.version - 1
      ) {
        return "published";
      }
      return "draft";
    }
    return "draft";
  }

  private applyStatusFilter(
    query: Record<string, unknown>,
    status: "draft" | "published" | "archived" | "all" | undefined
  ): void {
    if (!status || status === "all") return;
    if (status === "archived") {
      query["sys.archivedAt[exists]"] = "true";
      return;
    }
    // Contentful requires archivedAt[exists]=false alongside published/draft
    // filters to exclude archived entries from the result set.
    query["sys.archivedAt[exists]"] = "false";
    if (status === "published") {
      query["sys.publishedAt[exists]"] = "true";
    } else if (status === "draft") {
      query["sys.publishedAt[exists]"] = "false";
    }
  }

  async listMyArticles(params: {
    status?: "draft" | "published" | "archived" | "all";
    updatedAfter?: string;
    limit?: number;
  }): Promise<ArticleSummary[]> {
    const env = await this.env();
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
    const res = await env.getEntries(query);
    return res.items.map((raw: unknown) => {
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
          slug?: Record<string, string>;
        };
      };
      return {
        articleId: item.sys.id,
        title: this.pickLocalized<string>(item.fields.title) ?? "(untitled)",
        slug: this.pickLocalized<string>(item.fields.slug),
        status: this.statusFromSys(item.sys),
        updatedAt: item.sys.updatedAt,
        source: "contentful" as const,
      };
    });
  }

  async searchMyArticles(params: {
    query: string;
    status?: "draft" | "published" | "all";
    limit?: number;
  }): Promise<ArticleSummary[]> {
    const env = await this.env();
    const q: Record<string, unknown> = {
      content_type: this.cfg.articleContentType,
      "fields.author.sys.id": this.cfg.authorId,
      query: params.query,
      limit: params.limit ?? 10,
    };
    this.applyStatusFilter(q, params.status);
    const res = await env.getEntries(q);
    return res.items.map((raw: unknown) => {
      const item = raw as {
        sys: {
          id: string;
          updatedAt?: string;
          archivedAt?: string;
          publishedAt?: string;
          publishedVersion?: number;
          version?: number;
        };
        fields: {
          title?: Record<string, string>;
          slug?: Record<string, string>;
          body?: Record<string, string>;
        };
      };
      return {
        articleId: item.sys.id,
        title: this.pickLocalized<string>(item.fields.title) ?? "(untitled)",
        slug: this.pickLocalized<string>(item.fields.slug),
        status: this.statusFromSys(item.sys),
        snippet: this.makeSnippet(
          this.pickLocalized<string>(item.fields.body) ?? "",
          params.query
        ),
        source: "contentful" as const,
      };
    });
  }

  async searchAllArticles(params: {
    query: string;
    limit?: number;
  }): Promise<AllArticleResult[]> {
    const env = await this.env();
    const res = await env.getEntries({
      content_type: this.cfg.articleContentType,
      query: params.query,
      limit: params.limit ?? 10,
      include: 1,
    }) as unknown as {
      items: Array<{
        sys: { id: string; publishedAt?: string };
        fields: Record<string, Record<string, unknown> | undefined>;
      }>;
      includes?: {
        Entry?: Array<{
          sys: { id: string };
          fields: Record<string, Record<string, unknown> | undefined>;
        }>;
      };
    };
    return res.items.map((item) => {
      const body = this.pickLocalized<string>(
        item.fields.body as Record<string, string> | undefined
      ) ?? "";

      const authorLink = this.pickLocalized<{ sys: { id: string } }>(
        item.fields.author as Record<string, { sys: { id: string } }> | undefined
      );
      const authorEntry = authorLink && res.includes?.Entry
        ? res.includes.Entry.find((e) => e.sys.id === authorLink.sys.id)
        : undefined;
      const authorName =
        (authorEntry && this.pickLocalized<string>(
          authorEntry.fields.name as Record<string, string> | undefined
        )) ??
        this.pickLocalized<string>(
          item.fields.authorName as Record<string, string> | undefined
        ) ??
        "";

      return {
        articleId: item.sys.id,
        title:
          this.pickLocalized<string>(
            item.fields.title as Record<string, string> | undefined
          ) ?? "(untitled)",
        authorName,
        publishedAt: item.sys.publishedAt ?? "",
        snippet: this.makeSnippet(body, params.query),
        url: this.buildUrl(item.fields),
      };
    });
  }

  async getArticle(articleId: string): Promise<ArticleDetail | null> {
    const env = await this.env();
    try {
      const raw: unknown = await env.getEntry(articleId);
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
          body?: Record<string, string>;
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
        body: this.pickLocalized<string>(item.fields.body) ?? "",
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
