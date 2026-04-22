import { describe, it, expect, vi } from "vitest";
import { createLocalDraftTool } from "../../src/tools/create-local-draft.js";

describe("create_local_draft tool", () => {
  it("creates a draft with generated _draft_ articleId", async () => {
    const mockLocal = {
      createDraft: vi.fn().mockResolvedValue({
        filePath: "/tmp/articles/_draft_XXXX.md",
        bytesWritten: 42,
      }),
    };
    const res = (await createLocalDraftTool.handler(
      { title: "My topic", body: "Body" },
      { local: mockLocal as never, contentful: {} as never }
    )) as { articleId: string; filePath: string };
    expect(res.articleId).toMatch(/^_draft_\d{8}T\d{9}-[a-z0-9]{4}$/);
    expect(res.filePath).toBe("/tmp/articles/_draft_XXXX.md");
    expect(mockLocal.createDraft).toHaveBeenCalledOnce();
    const callArg = mockLocal.createDraft.mock.calls[0]![0] as {
      articleId: string;
      body: string;
    };
    expect(callArg.articleId).toBe(res.articleId);
    expect(callArg.body).toContain("# My topic");
    expect(callArg.body).toContain("Body");
  });

  it("uses basic template when no body provided", async () => {
    const mockLocal = {
      createDraft: vi
        .fn()
        .mockResolvedValue({ filePath: "/tmp/x.md", bytesWritten: 1 }),
    };
    await createLocalDraftTool.handler(
      { title: "Topic", template: "basic" },
      { local: mockLocal as never, contentful: {} as never }
    );
    const bodyArg = mockLocal.createDraft.mock.calls[0]![0].body as string;
    expect(bodyArg).toContain("# Topic");
  });

  it("uses tech template when specified", async () => {
    const mockLocal = {
      createDraft: vi
        .fn()
        .mockResolvedValue({ filePath: "/tmp/x.md", bytesWritten: 1 }),
    };
    await createLocalDraftTool.handler(
      { title: "Tech Topic", template: "tech" },
      { local: mockLocal as never, contentful: {} as never }
    );
    const bodyArg = mockLocal.createDraft.mock.calls[0]![0].body as string;
    expect(bodyArg).toContain("# Tech Topic");
    expect(bodyArg).toContain("前提");
    expect(bodyArg).toContain("やってみる");
  });

  it("uses provided body as-is when it already starts with a heading", async () => {
    const mockLocal = {
      createDraft: vi
        .fn()
        .mockResolvedValue({ filePath: "/tmp/x.md", bytesWritten: 1 }),
    };
    await createLocalDraftTool.handler(
      { title: "Ignored", body: "# Different title\n\nBody" },
      { local: mockLocal as never, contentful: {} as never }
    );
    const bodyArg = mockLocal.createDraft.mock.calls[0]![0].body as string;
    expect(bodyArg).toBe("# Different title\n\nBody");
    expect(bodyArg).not.toContain("# Ignored");
  });

  it("defaults title to 'New Draft' when not provided", async () => {
    const mockLocal = {
      createDraft: vi
        .fn()
        .mockResolvedValue({ filePath: "/tmp/x.md", bytesWritten: 1 }),
    };
    await createLocalDraftTool.handler(
      {},
      { local: mockLocal as never, contentful: {} as never }
    );
    const bodyArg = mockLocal.createDraft.mock.calls[0]![0].body as string;
    expect(bodyArg).toContain("# New Draft");
  });
});
