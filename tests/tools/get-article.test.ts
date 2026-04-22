import { describe, it, expect, vi } from "vitest";
import { getArticleTool } from "../../src/tools/get-article.js";

const mockLocal = {
  read: vi.fn(),
};
const mockContentful = {
  getArticle: vi.fn(),
};

describe("get_article tool", () => {
  it("returns local article when source=local and file exists", async () => {
    mockLocal.read.mockResolvedValueOnce({
      articleId: "abc12345678901234567890",
      filePath: "/tmp/articles/abc12345678901234567890.md",
      body: "# Local body",
      mtime: new Date("2026-04-17T00:00:00Z"),
    });
    const res = await getArticleTool.handler(
      { articleId: "abc12345678901234567890", source: "local" },
      { local: mockLocal as never, contentful: mockContentful as never }
    );
    expect(res).toMatchObject({
      articleId: "abc12345678901234567890",
      body: "# Local body",
      source: "local",
    });
  });

  it("auto prefers local when file exists", async () => {
    mockLocal.read.mockResolvedValueOnce({
      articleId: "abc12345678901234567890",
      filePath: "/tmp/articles/abc12345678901234567890.md",
      body: "# Title\n\nlocal",
      mtime: new Date(),
    });
    const res = (await getArticleTool.handler(
      { articleId: "abc12345678901234567890", source: "auto" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as { source: string; title: string };
    expect(res.source).toBe("local");
    expect(res.title).toBe("Title");
    expect(mockContentful.getArticle).not.toHaveBeenCalled();
  });

  it("auto falls back to contentful when local missing", async () => {
    mockLocal.read.mockResolvedValueOnce(null);
    mockContentful.getArticle.mockResolvedValueOnce({
      articleId: "abc12345678901234567890",
      title: "remote",
      body: "remote body",
      tags: [],
      updatedAt: "2026-04-17T00:00:00Z",
      source: "contentful",
    });
    const res = (await getArticleTool.handler(
      { articleId: "abc12345678901234567890", source: "auto" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as { source: string };
    expect(res.source).toBe("contentful");
  });

  it("throws when source=contentful but articleId is local draft", async () => {
    await expect(
      getArticleTool.handler(
        { articleId: "_draft_20260417T120000123-a8f1", source: "contentful" },
        { local: mockLocal as never, contentful: mockContentful as never }
      )
    ).rejects.toThrow(/local draft/i);
  });

  it("throws when source=local but file is missing", async () => {
    mockLocal.read.mockResolvedValueOnce(null);
    await expect(
      getArticleTool.handler(
        { articleId: "abc12345678901234567890", source: "local" },
        { local: mockLocal as never, contentful: mockContentful as never }
      )
    ).rejects.toThrow(/local article not found/i);
  });

  it("extracts title from frontmatter", async () => {
    mockLocal.read.mockResolvedValueOnce({
      articleId: "abc12345678901234567890",
      filePath: "/tmp/articles/abc12345678901234567890.md",
      body: "---\ntitle: Frontmatter Title\n---\n\n# Not this\n\nbody",
      mtime: new Date(),
    });
    const res = (await getArticleTool.handler(
      { articleId: "abc12345678901234567890", source: "local" },
      { local: mockLocal as never, contentful: mockContentful as never }
    )) as { title: string };
    expect(res.title).toBe("Frontmatter Title");
  });
});
