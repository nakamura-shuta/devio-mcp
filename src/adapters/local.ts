import { access, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

export interface LocalArticle {
  articleId: string;
  filePath: string;
  body: string;
  mtime: Date;
}

export class LocalAdapter {
  private root: string;

  constructor(articlesDir: string) {
    this.root = resolve(articlesDir);
  }

  async list(): Promise<string[]> {
    const entries = await readdir(this.root);
    return entries
      .filter((name) => name.endsWith(".md"))
      .map((name) => name.replace(/\.md$/, ""));
  }

  async read(articleId: string): Promise<LocalArticle | null> {
    const filePath = this.resolveArticlePath(articleId);
    try {
      const [body, s] = await Promise.all([
        readFile(filePath, "utf8"),
        stat(filePath),
      ]);
      return { articleId, filePath, body, mtime: s.mtime };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async createDraft(input: {
    articleId: string;
    body: string;
  }): Promise<{ filePath: string; bytesWritten: number }> {
    const filePath = this.resolveArticlePath(input.articleId);
    try {
      await access(filePath);
      throw new Error(`Article already exists: ${input.articleId}`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    await writeFile(filePath, input.body, "utf8");
    return {
      filePath,
      bytesWritten: Buffer.byteLength(input.body, "utf8"),
    };
  }

  async update(
    articleId: string,
    body: string,
    mode: "replace" | "append" | "prepend"
  ): Promise<{ filePath: string; bytesWritten: number }> {
    const existing = await this.read(articleId);
    if (!existing) {
      throw new Error(`Article does not exist: ${articleId}`);
    }
    const newBody =
      mode === "replace"
        ? body
        : mode === "append"
          ? existing.body + body
          : body + existing.body;
    await writeFile(existing.filePath, newBody, "utf8");
    return {
      filePath: existing.filePath,
      bytesWritten: Buffer.byteLength(newBody, "utf8"),
    };
  }

  resolveArticlePath(articleId: string): string {
    const full = resolve(this.root, `${articleId}.md`);
    if (full !== this.root && !full.startsWith(this.root + sep)) {
      throw new Error(`Path traversal detected: ${articleId}`);
    }
    return full;
  }
}
