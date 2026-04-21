import { describe, it, expect, beforeEach } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalAdapter } from "../../src/adapters/local.js";

async function makeTempDir() {
  return await mkdtemp(join(tmpdir(), "devio-mcp-test-"));
}

describe("LocalAdapter (list/read)", () => {
  let dir: string;
  let adapter: LocalAdapter;

  beforeEach(async () => {
    dir = await makeTempDir();
    adapter = new LocalAdapter(dir);
  });

  it("lists .md files as articleIds", async () => {
    await writeFile(join(dir, "4abC5Dxyz9lmn0pqrs1tuv.md"), "# hello");
    await writeFile(join(dir, "_draft_20260417T120000123-a8f1.md"), "# draft");
    await writeFile(join(dir, "notes.txt"), "ignored");
    const ids = await adapter.list();
    expect(ids.sort()).toEqual([
      "4abC5Dxyz9lmn0pqrs1tuv",
      "_draft_20260417T120000123-a8f1",
    ]);
  });

  it("returns empty array when dir has no md files", async () => {
    expect(await adapter.list()).toEqual([]);
  });

  it("reads an article by articleId", async () => {
    await writeFile(join(dir, "4abC5Dxyz9lmn0pqrs1tuv.md"), "# Hello\n\nBody");
    const result = await adapter.read("4abC5Dxyz9lmn0pqrs1tuv");
    expect(result?.body).toBe("# Hello\n\nBody");
    expect(result?.filePath).toBe(join(dir, "4abC5Dxyz9lmn0pqrs1tuv.md"));
    expect(result?.articleId).toBe("4abC5Dxyz9lmn0pqrs1tuv");
    expect(result?.mtime).toBeInstanceOf(Date);
  });

  it("returns null when articleId file does not exist", async () => {
    expect(await adapter.read("4abC5Dxyz9lmn0pqrs1tuv")).toBeNull();
  });
});

describe("LocalAdapter (write/update)", () => {
  let dir: string;
  let adapter: LocalAdapter;

  beforeEach(async () => {
    dir = await makeTempDir();
    adapter = new LocalAdapter(dir);
  });

  it("writes a new draft and returns filePath + bytesWritten", async () => {
    const result = await adapter.createDraft({
      articleId: "_draft_20260417T120000123-a8f1",
      body: "# New draft\n\nContent",
    });
    expect(result.bytesWritten).toBeGreaterThan(0);
    expect(result.filePath).toBe(join(dir, "_draft_20260417T120000123-a8f1.md"));
    const read = await adapter.read("_draft_20260417T120000123-a8f1");
    expect(read?.body).toBe("# New draft\n\nContent");
  });

  it("rejects creating an existing article (no overwrite)", async () => {
    await writeFile(join(dir, "4abC5Dxyz9lmn0pqrs1tuv.md"), "existing");
    await expect(
      adapter.createDraft({
        articleId: "4abC5Dxyz9lmn0pqrs1tuv",
        body: "new",
      })
    ).rejects.toThrow(/already exists/);
  });

  it("updates an existing article with replace mode", async () => {
    await writeFile(join(dir, "4abC5Dxyz9lmn0pqrs1tuv.md"), "old");
    const result = await adapter.update(
      "4abC5Dxyz9lmn0pqrs1tuv",
      "new",
      "replace"
    );
    expect(result.bytesWritten).toBe(3);
    const read = await adapter.read("4abC5Dxyz9lmn0pqrs1tuv");
    expect(read?.body).toBe("new");
  });

  it("updates with append mode", async () => {
    await writeFile(join(dir, "4abC5Dxyz9lmn0pqrs1tuv.md"), "first");
    await adapter.update("4abC5Dxyz9lmn0pqrs1tuv", "-second", "append");
    expect((await adapter.read("4abC5Dxyz9lmn0pqrs1tuv"))?.body).toBe(
      "first-second"
    );
  });

  it("updates with prepend mode", async () => {
    await writeFile(join(dir, "4abC5Dxyz9lmn0pqrs1tuv.md"), "second");
    await adapter.update("4abC5Dxyz9lmn0pqrs1tuv", "first-", "prepend");
    expect((await adapter.read("4abC5Dxyz9lmn0pqrs1tuv"))?.body).toBe(
      "first-second"
    );
  });

  it("throws when updating a non-existent article", async () => {
    await expect(
      adapter.update("4abC5Dxyz9lmn0pqrs1tuv", "x", "replace")
    ).rejects.toThrow(/does not exist/);
  });
});

describe("LocalAdapter (path traversal)", () => {
  let dir: string;
  let adapter: LocalAdapter;

  beforeEach(async () => {
    dir = await makeTempDir();
    adapter = new LocalAdapter(dir);
  });

  it("blocks articleId containing '..'", () => {
    expect(() => adapter.resolveArticlePath("../etc/passwd")).toThrow(
      /traversal/
    );
  });

  it("blocks articleId with absolute path", () => {
    expect(() => adapter.resolveArticlePath("/absolute/path")).toThrow(
      /traversal/
    );
  });

  it("blocks articleId trying to escape via nested segments", () => {
    expect(() =>
      adapter.resolveArticlePath("../../outside")
    ).toThrow(/traversal/);
  });

  it("accepts a plain valid articleId", () => {
    expect(() =>
      adapter.resolveArticlePath("4abC5Dxyz9lmn0pqrs1tuv")
    ).not.toThrow();
  });
});
