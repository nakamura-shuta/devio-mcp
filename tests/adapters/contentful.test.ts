import { describe, it, expect, vi, beforeEach } from "vitest";
import { ContentfulAdapter } from "../../src/adapters/contentful.js";

const mockGetEntries = vi.fn();
const mockGetEntry = vi.fn();

vi.mock("contentful-management", () => {
  return {
    createClient: vi.fn(() => ({
      entry: {
        getMany: vi.fn(({ query }: { query: Record<string, unknown> }) =>
          mockGetEntries(query)
        ),
        get: vi.fn(({ entryId }: { entryId: string }) =>
          mockGetEntry(entryId)
        ),
      },
    })),
  };
});

describe("ContentfulAdapter", () => {
  let adapter: ContentfulAdapter;

  beforeEach(() => {
    mockGetEntries.mockReset();
    mockGetEntry.mockReset();
    adapter = new ContentfulAdapter({
      accessToken: "t",
      spaceId: "s",
      environmentId: "master",
      authorId: "auth1",
      articleContentType: "article",
    });
  });

  it("lists my articles with author filter", async () => {
    mockGetEntries.mockResolvedValueOnce({
      items: [
        {
          sys: {
            id: "abc12345678901234567890",
            updatedAt: "2026-04-17T00:00:00Z",
            version: 2,
            publishedVersion: 1,
            publishedAt: "2026-04-17T00:00:00Z",
          },
          fields: {
            title: { "en-US": "Hello" },
            slug: { "en-US": "hello" },
          },
        },
      ],
    });
    const res = await adapter.listMyArticles({ limit: 10 });
    expect(mockGetEntries).toHaveBeenCalledWith(
      expect.objectContaining({
        content_type: "article",
        "fields.author.sys.id": "auth1",
        limit: 10,
      })
    );
    expect(res[0]?.articleId).toBe("abc12345678901234567890");
    expect(res[0]?.title).toBe("Hello");
    expect(res[0]?.source).toBe("contentful");
    expect(res[0]?.status).toBe("published");
  });

  it("passes updatedAfter filter when provided", async () => {
    mockGetEntries.mockResolvedValueOnce({ items: [] });
    await adapter.listMyArticles({ updatedAfter: "2026-04-01T00:00:00Z" });
    expect(mockGetEntries).toHaveBeenCalledWith(
      expect.objectContaining({
        "sys.updatedAt[gte]": "2026-04-01T00:00:00Z",
      })
    );
  });

  it("applies status=draft filter to list query", async () => {
    mockGetEntries.mockResolvedValueOnce({ items: [] });
    await adapter.listMyArticles({ status: "draft" });
    const call = mockGetEntries.mock.calls[0]![0] as Record<string, unknown>;
    expect(call["sys.publishedAt[exists]"]).toBe("false");
    expect(call["sys.archivedAt[exists]"]).toBe("false");
  });

  it("applies status=published filter to list query", async () => {
    mockGetEntries.mockResolvedValueOnce({ items: [] });
    await adapter.listMyArticles({ status: "published" });
    const call = mockGetEntries.mock.calls[0]![0] as Record<string, unknown>;
    expect(call["sys.publishedAt[exists]"]).toBe("true");
    expect(call["sys.archivedAt[exists]"]).toBe("false");
  });

  it("applies status=archived filter to list query", async () => {
    mockGetEntries.mockResolvedValueOnce({ items: [] });
    await adapter.listMyArticles({ status: "archived" });
    const call = mockGetEntries.mock.calls[0]![0] as Record<string, unknown>;
    expect(call["sys.archivedAt[exists]"]).toBe("true");
  });

  it("status=all does not add status filters", async () => {
    mockGetEntries.mockResolvedValueOnce({ items: [] });
    await adapter.listMyArticles({ status: "all" });
    const call = mockGetEntries.mock.calls[0]![0] as Record<string, unknown>;
    expect(call["sys.publishedAt[exists]"]).toBeUndefined();
    expect(call["sys.archivedAt[exists]"]).toBeUndefined();
  });

  it("searches my articles with query and snippet", async () => {
    mockGetEntries.mockResolvedValueOnce({
      items: [
        {
          sys: {
            id: "abc12345678901234567890",
            updatedAt: "2026-04-17T00:00:00Z",
            version: 1,
          },
          fields: {
            title: { "en-US": "Post" },
            body: { "en-US": "Some text with QUERY inside it somewhere" },
          },
        },
      ],
    });
    const res = await adapter.searchMyArticles({ query: "QUERY", limit: 5 });
    expect(mockGetEntries).toHaveBeenCalledWith(
      expect.objectContaining({
        content_type: "article",
        "fields.author.sys.id": "auth1",
        query: "QUERY",
        limit: 5,
      })
    );
    expect(res[0]?.snippet).toContain("QUERY");
    expect(res[0]?.source).toBe("contentful");
  });

  it("applies status filter to searchMyArticles", async () => {
    mockGetEntries.mockResolvedValueOnce({ items: [] });
    await adapter.searchMyArticles({ query: "q", status: "draft" });
    const call = mockGetEntries.mock.calls[0]![0] as Record<string, unknown>;
    expect(call["sys.publishedAt[exists]"]).toBe("false");
  });

  it("searches all articles and resolves authorName via includes.Entry", async () => {
    mockGetEntries.mockResolvedValueOnce({
      items: [
        {
          sys: {
            id: "xyz12345678901234567890",
            publishedAt: "2026-04-01T00:00:00Z",
            version: 1,
          },
          fields: {
            title: { "en-US": "Other" },
            author: { "en-US": { sys: { id: "authorEntryId", linkType: "Entry" } } },
            slug: { "en-US": "other" },
            language: { "en-US": "ja" },
            body: { "en-US": "body text here" },
          },
        },
      ],
      includes: {
        Entry: [
          {
            sys: { id: "authorEntryId" },
            fields: {
              name: { "en-US": "Alice" },
            },
          },
        ],
      },
    });
    const res = await adapter.searchAllArticles({ query: "body" });
    const call = mockGetEntries.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.content_type).toBe("article");
    expect(call["fields.author.sys.id"]).toBeUndefined();
    expect(res[0]?.authorName).toBe("Alice");
    expect(res[0]?.url).toBe("https://dev.classmethod.jp/articles/other/");
  });

  it("falls back to denormalized authorName when no author link", async () => {
    mockGetEntries.mockResolvedValueOnce({
      items: [
        {
          sys: {
            id: "xyz12345678901234567890",
            publishedAt: "2026-04-01T00:00:00Z",
            version: 1,
          },
          fields: {
            title: { "en-US": "T" },
            authorName: { "en-US": "Bob" },
            slug: { "en-US": "s" },
            language: { "en-US": "ja" },
            body: { "en-US": "b" },
          },
        },
      ],
    });
    const res = await adapter.searchAllArticles({ query: "b" });
    expect(res[0]?.authorName).toBe("Bob");
  });

  it("builds English URL when language=en", async () => {
    mockGetEntries.mockResolvedValueOnce({
      items: [
        {
          sys: {
            id: "xyz12345678901234567890",
            publishedAt: "2026-04-01T00:00:00Z",
            version: 1,
          },
          fields: {
            title: { "en-US": "T" },
            slug: { "en-US": "greeting" },
            language: { "en-US": "en" },
            body: { "en-US": "hi" },
            authorName: { "en-US": "A" },
          },
        },
      ],
    });
    const res = await adapter.searchAllArticles({ query: "hi" });
    expect(res[0]?.url).toBe("https://dev.classmethod.jp/en/articles/greeting/");
  });

  it("prefers canonicalUrl when field present", async () => {
    mockGetEntries.mockResolvedValueOnce({
      items: [
        {
          sys: {
            id: "xyz12345678901234567890",
            publishedAt: "2026-04-01T00:00:00Z",
            version: 1,
          },
          fields: {
            title: { "en-US": "T" },
            slug: { "en-US": "s" },
            language: { "en-US": "ja" },
            body: { "en-US": "b" },
            authorName: { "en-US": "A" },
            canonicalUrl: { "en-US": "https://example.com/custom" },
          },
        },
      ],
    });
    const res = await adapter.searchAllArticles({ query: "b" });
    expect(res[0]?.url).toBe("https://example.com/custom");
  });

  it("returns empty url when both canonicalUrl and slug are missing", async () => {
    mockGetEntries.mockResolvedValueOnce({
      items: [
        {
          sys: {
            id: "xyz12345678901234567890",
            publishedAt: "2026-04-01T00:00:00Z",
            version: 1,
          },
          fields: {
            title: { "en-US": "T" },
            authorName: { "en-US": "A" },
            body: { "en-US": "b" },
          },
        },
      ],
    });
    const res = await adapter.searchAllArticles({ query: "b" });
    expect(res[0]?.url).toBe("");
  });

  it("gets article detail by ID", async () => {
    mockGetEntry.mockResolvedValueOnce({
      sys: {
        id: "xyz12345678901234567890",
        updatedAt: "2026-04-17T00:00:00Z",
        version: 1,
      },
      fields: {
        title: { "en-US": "Title" },
        body: { "en-US": "Body text" },
        slug: { "en-US": "t" },
      },
    });
    const res = await adapter.getArticle("xyz12345678901234567890");
    expect(res?.title).toBe("Title");
    expect(res?.body).toBe("Body text");
    expect(res?.source).toBe("contentful");
  });

  it("returns null when article not found (404)", async () => {
    mockGetEntry.mockRejectedValueOnce({ status: 404, name: "NotFound" });
    const res = await adapter.getArticle("xyz12345678901234567890");
    expect(res).toBeNull();
  });

  it("propagates non-404 errors from getEntry", async () => {
    mockGetEntry.mockRejectedValueOnce({ status: 500, name: "ServerError" });
    await expect(
      adapter.getArticle("xyz12345678901234567890")
    ).rejects.toMatchObject({ status: 500 });
  });
});
