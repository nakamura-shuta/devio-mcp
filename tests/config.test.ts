import { describe, it, expect } from "vitest";
import { loadConfig } from "../src/config.js";

const validEnv = {
  CONTENTFUL_ACCESS_TOKEN: "CFPAT-xxxxx",
  CONTENTFUL_SPACE_ID: "ct0aopd36mqt",
  CONTENTFUL_AUTHOR_ID: "abcDEF123",
  ARTICLES_DIR: "/tmp/articles",
};

describe("loadConfig", () => {
  it("returns config with all required vars", () => {
    const cfg = loadConfig(validEnv);
    expect(cfg.contentful.accessToken).toBe("CFPAT-xxxxx");
    expect(cfg.contentful.spaceId).toBe("ct0aopd36mqt");
    expect(cfg.contentful.authorId).toBe("abcDEF123");
    expect(cfg.contentful.environmentId).toBe("master");
    expect(cfg.contentful.articleContentType).toBe("blogPost");
    expect(cfg.articlesDir).toBe("/tmp/articles");
  });

  it("applies defaults for optional vars", () => {
    const cfg = loadConfig({
      ...validEnv,
      CONTENTFUL_ENVIRONMENT_ID: "staging",
      CONTENTFUL_ARTICLE_CONTENT_TYPE: "customType",
    });
    expect(cfg.contentful.environmentId).toBe("staging");
    expect(cfg.contentful.articleContentType).toBe("customType");
  });

  it("throws when required env var is missing", () => {
    const { CONTENTFUL_ACCESS_TOKEN, ...rest } = validEnv;
    expect(() => loadConfig(rest)).toThrow(/CONTENTFUL_ACCESS_TOKEN/);
  });

  it("throws when ARTICLES_DIR is empty", () => {
    expect(() => loadConfig({ ...validEnv, ARTICLES_DIR: "" })).toThrow(
      /ARTICLES_DIR/
    );
  });

  it("throws with helpful error listing missing vars", () => {
    try {
      loadConfig({});
      throw new Error("Expected loadConfig to throw");
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toContain("CONTENTFUL_ACCESS_TOKEN");
      expect(msg).toContain("CONTENTFUL_SPACE_ID");
      expect(msg).toContain("CONTENTFUL_AUTHOR_ID");
      expect(msg).toContain("ARTICLES_DIR");
    }
  });
});
