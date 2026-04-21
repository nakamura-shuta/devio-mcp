import { describe, it, expect } from "vitest";
import {
  isContentfulId,
  isLocalDraftId,
  generateLocalDraftId,
} from "../../src/utils/article-id.js";

describe("articleId utilities", () => {
  describe("isContentfulId", () => {
    it("accepts 22-char Base62 (auto-generated)", () => {
      expect(isContentfulId("4abC5Dxyz9lmn0pqrs1tuv")).toBe(true);
    });

    it("accepts user-provided IDs with hyphens/underscores/dots", () => {
      expect(isContentfulId("my-custom-id")).toBe(true);
      expect(isContentfulId("my_custom_id")).toBe(true);
      expect(isContentfulId("article.v2")).toBe(true);
      expect(isContentfulId("a")).toBe(true); // 1 char, allowed
    });

    it("accepts IDs up to 64 chars", () => {
      expect(isContentfulId("a".repeat(64))).toBe(true);
    });

    it("rejects local draft format", () => {
      expect(isContentfulId("_draft_20260417T120000123-a8f1")).toBe(false);
    });

    it("rejects empty string", () => {
      expect(isContentfulId("")).toBe(false);
    });

    it("rejects IDs exceeding 64 chars", () => {
      expect(isContentfulId("a".repeat(65))).toBe(false);
    });

    it("rejects characters outside Contentful's allowed set", () => {
      expect(isContentfulId("has space")).toBe(false);
      expect(isContentfulId("has/slash")).toBe(false);
      expect(isContentfulId("日本語")).toBe(false);
    });
  });

  describe("isLocalDraftId", () => {
    it("accepts _draft_<timestamp>-<rand> format", () => {
      expect(isLocalDraftId("_draft_20260417T120000123-a8f1")).toBe(true);
    });

    it("rejects Contentful-style IDs", () => {
      expect(isLocalDraftId("4abC5Dxyz9lmn0pqrs1tuv")).toBe(false);
      expect(isLocalDraftId("my-custom-id")).toBe(false);
    });

    it("rejects almost-local-draft patterns", () => {
      expect(isLocalDraftId("_draft_20260417")).toBe(false); // missing suffix
      expect(isLocalDraftId("_draft_20260417T120000123-AB12")).toBe(false); // uppercase rand
    });
  });

  describe("generateLocalDraftId", () => {
    it("produces ID matching local-draft format", () => {
      expect(generateLocalDraftId()).toMatch(/^_draft_\d{8}T\d{9}-[a-z0-9]{4}$/);
    });

    it("is recognized by isLocalDraftId", () => {
      expect(isLocalDraftId(generateLocalDraftId())).toBe(true);
    });

    it("generates unique IDs on consecutive calls", () => {
      const a = generateLocalDraftId();
      const b = generateLocalDraftId();
      expect(a).not.toBe(b);
    });
  });
});
