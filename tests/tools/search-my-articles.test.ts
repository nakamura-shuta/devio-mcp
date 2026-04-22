import { describe, it, expect, vi } from "vitest";
import { searchMyArticlesTool } from "../../src/tools/search-my-articles.js";

describe("search_my_articles tool", () => {
  it("merges local matches with contentful results (local takes priority on same articleId)", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue([
        "abc12345678901234567890",
        "_draft_20260417T120000123-aaaa",
      ]),
      read: vi.fn().mockImplementation(async (id: string) => {
        const bodies: Record<string, string> = {
          abc12345678901234567890: "# Remote\n\nhas the QUERY inside body",
          "_draft_20260417T120000123-aaaa": "# Draft\n\nalso mentions QUERY",
        };
        return {
          articleId: id,
          filePath: `/tmp/${id}.md`,
          body: bodies[id] ?? "",
          mtime: new Date(),
        };
      }),
    };
    const mockContentful = {
      searchMyArticles: vi.fn().mockResolvedValue([
        {
          articleId: "abc12345678901234567890",
          title: "Remote",
          slug: "remote",
          status: "published",
          snippet: "contentful snippet mentioning QUERY",
          source: "contentful",
        },
      ]),
    };

    const res = (await searchMyArticlesTool.handler(
      { query: "QUERY" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as Array<{
      articleId: string;
      source: string;
      localPath?: string;
      snippet: string;
      title: string;
    }>;

    expect(res.length).toBe(2);
    const remote = res.find((x) => x.articleId === "abc12345678901234567890");
    expect(remote!.source).toBe("contentful+local");
    expect(remote!.localPath).toBe("/tmp/abc12345678901234567890.md");
    // snippet from local (priority)
    expect(remote!.snippet).toContain("QUERY");
    // title preserved from contentful
    expect(remote!.title).toBe("Remote");

    const draft = res.find(
      (x) => x.articleId === "_draft_20260417T120000123-aaaa"
    );
    expect(draft!.source).toBe("local-only");
    expect(draft!.snippet).toContain("QUERY");
  });

  it("returns source=contentful when local has no file for that articleId", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue([]),
      read: vi.fn(),
    };
    const mockContentful = {
      searchMyArticles: vi.fn().mockResolvedValue([
        {
          articleId: "abc12345678901234567890",
          title: "R",
          snippet: "s",
          source: "contentful",
        },
      ]),
    };
    const res = (await searchMyArticlesTool.handler(
      { query: "s" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as Array<{ source: string }>;
    expect(res[0]!.source).toBe("contentful");
  });

  it("returns source=local when local has match but contentful search did not (entry exists in contentful)", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue(["xyz12345678901234567890"]),
      read: vi.fn().mockResolvedValue({
        articleId: "xyz12345678901234567890",
        filePath: "/tmp/xyz12345678901234567890.md",
        body: "# Local\n\ncontains QUERY",
        mtime: new Date(),
      }),
    };
    const mockContentful = {
      searchMyArticles: vi.fn().mockResolvedValue([]),
    };
    const res = (await searchMyArticlesTool.handler(
      { query: "QUERY" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as Array<{ source: string; articleId: string }>;
    expect(res.length).toBe(1);
    expect(res[0]!.source).toBe("local");
    expect(res[0]!.articleId).toBe("xyz12345678901234567890");
  });

  it("is case-insensitive", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue(["abc12345678901234567890"]),
      read: vi.fn().mockResolvedValue({
        articleId: "abc12345678901234567890",
        filePath: "/tmp/abc12345678901234567890.md",
        body: "# X\n\nLowercase MATCH here",
        mtime: new Date(),
      }),
    };
    const mockContentful = {
      searchMyArticles: vi.fn().mockResolvedValue([]),
    };
    const res = (await searchMyArticlesTool.handler(
      { query: "match" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as unknown[];
    expect(res.length).toBe(1);
  });

  it("extracts title from frontmatter for local-only hits", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue(["_draft_20260417T120000456-zzzz"]),
      read: vi.fn().mockResolvedValue({
        articleId: "_draft_20260417T120000456-zzzz",
        filePath: "/tmp/_draft_20260417T120000456-zzzz.md",
        body: "---\ntitle: Frontmatter Title\n---\n\n# Not this\n\nbody has QUERY",
        mtime: new Date(),
      }),
    };
    const mockContentful = { searchMyArticles: vi.fn().mockResolvedValue([]) };
    const res = (await searchMyArticlesTool.handler(
      { query: "QUERY" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as Array<{ title: string }>;
    expect(res[0]!.title).toBe("Frontmatter Title");
  });

  it("skips local files that do not contain the query", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue([
        "aaa12345678901234567890",
        "bbb12345678901234567890",
      ]),
      read: vi.fn().mockImplementation(async (id: string) => ({
        articleId: id,
        filePath: `/tmp/${id}.md`,
        body: id === "aaa12345678901234567890" ? "has QUERY" : "no match here",
        mtime: new Date(),
      })),
    };
    const mockContentful = {
      searchMyArticles: vi.fn().mockResolvedValue([]),
    };
    const res = (await searchMyArticlesTool.handler(
      { query: "QUERY" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as Array<{ articleId: string }>;
    expect(res.length).toBe(1);
    expect(res[0]!.articleId).toBe("aaa12345678901234567890");
  });

  it("applies limit AFTER merging", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue([
        "_draft_20260417T120000001-aaaa",
        "_draft_20260417T120000002-bbbb",
        "_draft_20260417T120000003-cccc",
      ]),
      read: vi.fn().mockImplementation(async (id: string) => ({
        articleId: id,
        filePath: `/tmp/${id}.md`,
        body: "QUERY in body",
        mtime: new Date(),
      })),
    };
    const mockContentful = {
      searchMyArticles: vi.fn().mockResolvedValue([]),
    };
    const res = (await searchMyArticlesTool.handler(
      { query: "QUERY", limit: 2 },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as unknown[];
    expect(res.length).toBe(2);
  });

  it("passes through status to contentful adapter", async () => {
    const mockLocal = { list: vi.fn().mockResolvedValue([]), read: vi.fn() };
    const mockContentful = {
      searchMyArticles: vi.fn().mockResolvedValue([]),
    };
    await searchMyArticlesTool.handler(
      { query: "x", status: "draft" },
      { local: mockLocal as never, contentful: mockContentful as never }
    );
    expect(mockContentful.searchMyArticles).toHaveBeenCalledWith({
      query: "x",
      status: "draft",
      limit: undefined,
    });
  });
});
