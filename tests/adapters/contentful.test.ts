import { describe, it, expect, vi, beforeEach } from "vitest";
import { ContentfulAdapter } from "../../src/adapters/contentful.js";

const mockGetEntries = vi.fn();
const mockGetEntry = vi.fn();

vi.mock("contentful-management", () => {
  return {
    createClient: vi.fn(() => ({
      getSpace: vi.fn(async () => ({
        getEnvironment: vi.fn(async () => ({
          getEntries: mockGetEntries,
          getEntry: mockGetEntry,
        })),
      })),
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

  it("searches all articles (no author filter)", async () => {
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
            authorName: { "en-US": "Alice" },
            slug: { "en-US": "other" },
            language: { "en-US": "ja" },
            body: { "en-US": "body text here" },
          },
        },
      ],
    });
    const res = await adapter.searchAllArticles({ query: "body" });
    const call = mockGetEntries.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.content_type).toBe("article");
    expect(call["fields.author.sys.id"]).toBeUndefined();
    expect(res[0]?.authorName).toBe("Alice");
    expect(res[0]?.url).toBe("https://dev.classmethod.jp/articles/other/");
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
