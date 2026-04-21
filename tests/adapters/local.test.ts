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
