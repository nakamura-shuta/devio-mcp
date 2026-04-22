import { describe, it, expect, vi } from "vitest";
import { listMyArticlesTool } from "../../src/tools/list-my-articles.js";

describe("list_my_articles tool", () => {
  it("merges contentful articles with local-only drafts", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue([
        "abc12345678901234567890",
        "_draft_20260417T120000123-a8f1",
      ]),
      read: vi.fn().mockImplementation(async (id: string) => {
        if (id === "abc12345678901234567890") {
          return {
            articleId: id,
            filePath: "/tmp/articles/abc12345678901234567890.md",
            body: "local",
            mtime: new Date(),
          };
        }
        if (id === "_draft_20260417T120000123-a8f1") {
          return {
            articleId: id,
            filePath: "/tmp/articles/_draft_20260417T120000123-a8f1.md",
            body: "# Draft title\n\nBody",
            mtime: new Date("2026-04-16T00:00:00Z"),
          };
        }
        return null;
      }),
    };
    const mockContentful = {
      listMyArticles: vi.fn().mockResolvedValue([
        {
          articleId: "abc12345678901234567890",
          title: "Remote article",
          status: "published",
          updatedAt: "2026-04-17T00:00:00Z",
          source: "contentful",
        },
      ]),
    };

    const res = (await listMyArticlesTool.handler(
      { status: "all" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as Array<{
      articleId: string;
      source: string;
      localPath?: string;
      title: string;
    }>;

    expect(res.length).toBe(2);
    const remote = res.find((x) => x.articleId === "abc12345678901234567890");
    expect(remote!.source).toBe("contentful");
    expect(remote!.localPath).toBe(
      "/tmp/articles/abc12345678901234567890.md"
    );
    const draft = res.find(
      (x) => x.articleId === "_draft_20260417T120000123-a8f1"
    );
    expect(draft!.source).toBe("local-only");
    expect(draft!.title).toBe("Draft title");
    expect(draft!.localPath).toBe(
      "/tmp/articles/_draft_20260417T120000123-a8f1.md"
    );
  });

  it("passes through status / updatedAfter / limit to contentful adapter", async () => {
    const mockLocal = { list: vi.fn().mockResolvedValue([]), read: vi.fn() };
    const mockContentful = {
      listMyArticles: vi.fn().mockResolvedValue([]),
    };
    await listMyArticlesTool.handler(
      { status: "draft", updatedAfter: "2026-04-01T00:00:00Z", limit: 5 },
      { local: mockLocal as never, contentful: mockContentful as never }
    );
    expect(mockContentful.listMyArticles).toHaveBeenCalledWith({
      status: "draft",
      updatedAfter: "2026-04-01T00:00:00Z",
      limit: 5,
    });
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
        body: "# draft",
        mtime: new Date(),
      })),
    };
    const mockContentful = {
      listMyArticles: vi.fn().mockResolvedValue([
        {
          articleId: "abc12345678901234567890",
          title: "One",
          source: "contentful",
          updatedAt: "2026-04-17T00:00:00Z",
        },
      ]),
    };
    const res = (await listMyArticlesTool.handler(
      { limit: 2 },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as unknown[];
    expect(res.length).toBe(2);
  });

  it("does NOT include non-draft local files missing from contentful (orphan entryId.md files)", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue(["orphanEntryId12345678"]),
      read: vi.fn(),
    };
    const mockContentful = {
      listMyArticles: vi.fn().mockResolvedValue([]),
    };
    const res = (await listMyArticlesTool.handler(
      {},
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as unknown[];
    expect(res).toEqual([]);
  });

  it("extracts title from frontmatter for local-only drafts", async () => {
    const mockLocal = {
      list: vi.fn().mockResolvedValue(["_draft_20260417T120000456-zzzz"]),
      read: vi.fn().mockResolvedValue({
        articleId: "_draft_20260417T120000456-zzzz",
        filePath: "/tmp/_draft_20260417T120000456-zzzz.md",
        body: "---\ntitle: Frontmatter Title\n---\n\n# Not this\n\nbody",
        mtime: new Date(),
      }),
    };
    const mockContentful = { listMyArticles: vi.fn().mockResolvedValue([]) };
    const res = (await listMyArticlesTool.handler(
      {},
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as Array<{ title: string }>;
    expect(res[0]!.title).toBe("Frontmatter Title");
  });
});
