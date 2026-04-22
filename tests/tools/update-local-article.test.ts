import { describe, it, expect, vi } from "vitest";
import { updateLocalArticleTool } from "../../src/tools/update-local-article.js";

describe("update_local_article tool", () => {
  it("delegates to LocalAdapter.update with default mode=replace", async () => {
    const mockLocal = {
      update: vi.fn().mockResolvedValue({
        filePath: "/tmp/articles/abc.md",
        bytesWritten: 10,
      }),
    };
    const res = (await updateLocalArticleTool.handler(
      { articleId: "abc12345678901234567890", body: "new body" },
      { local: mockLocal as never, contentful: {} as never }
    )) as { filePath: string; bytesWritten: number };
    expect(mockLocal.update).toHaveBeenCalledWith(
      "abc12345678901234567890",
      "new body",
      "replace"
    );
    expect(res.filePath).toBe("/tmp/articles/abc.md");
    expect(res.bytesWritten).toBe(10);
  });

  it("passes mode=append when specified", async () => {
    const mockLocal = {
      update: vi
        .fn()
        .mockResolvedValue({ filePath: "/tmp/x.md", bytesWritten: 1 }),
    };
    await updateLocalArticleTool.handler(
      { articleId: "abc12345678901234567890", body: "x", mode: "append" },
      { local: mockLocal as never, contentful: {} as never }
    );
    expect(mockLocal.update).toHaveBeenCalledWith(
      "abc12345678901234567890",
      "x",
      "append"
    );
  });

  it("passes mode=prepend when specified", async () => {
    const mockLocal = {
      update: vi
        .fn()
        .mockResolvedValue({ filePath: "/tmp/x.md", bytesWritten: 1 }),
    };
    await updateLocalArticleTool.handler(
      { articleId: "abc12345678901234567890", body: "x", mode: "prepend" },
      { local: mockLocal as never, contentful: {} as never }
    );
    expect(mockLocal.update).toHaveBeenCalledWith(
      "abc12345678901234567890",
      "x",
      "prepend"
    );
  });

  it("propagates LocalAdapter errors for missing files", async () => {
    const mockLocal = {
      update: vi
        .fn()
        .mockRejectedValue(new Error("Article does not exist: abc")),
    };
    await expect(
      updateLocalArticleTool.handler(
        { articleId: "abc12345678901234567890", body: "x" },
        { local: mockLocal as never, contentful: {} as never }
      )
    ).rejects.toThrow(/does not exist/);
  });
});
