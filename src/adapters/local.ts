import { readdir, readFile, stat } from "node:fs/promises";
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

  resolveArticlePath(articleId: string): string {
    const full = resolve(this.root, `${articleId}.md`);
    if (full !== this.root && !full.startsWith(this.root + sep)) {
      throw new Error(`Path traversal detected: ${articleId}`);
    }
    return full;
  }
}
