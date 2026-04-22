import { describe, it, expect, vi } from "vitest";
import { searchAllArticlesTool } from "../../src/tools/search-all-articles.js";

describe("search_all_articles tool", () => {
  it("passes query and limit to contentful adapter", async () => {
    const mockContentful = {
      searchAllArticles: vi.fn().mockResolvedValue([
        {
          articleId: "xyz12345678901234567890",
          title: "Other author's article",
          authorName: "Alice",
          publishedAt: "2026-04-01T00:00:00Z",
          snippet: "…related content…",
          url: "https://dev.classmethod.jp/articles/hello/",
        },
      ]),
    };
    const res = (await searchAllArticlesTool.handler(
      { query: "Bedrock", limit: 5 },
      { local: {} as never, contentful: mockContentful as never }
    )) as Array<{ authorName: string }>;
    expect(mockContentful.searchAllArticles).toHaveBeenCalledWith({
      query: "Bedrock",
      limit: 5,
    });
    expect(res[0]!.authorName).toBe("Alice");
  });

  it("omits limit when not provided (adapter applies its default)", async () => {
    const mockContentful = {
      searchAllArticles: vi.fn().mockResolvedValue([]),
    };
    await searchAllArticlesTool.handler(
      { query: "x" },
      { local: {} as never, contentful: mockContentful as never }
    );
    expect(mockContentful.searchAllArticles).toHaveBeenCalledWith({
      query: "x",
      limit: undefined,
    });
  });
});
