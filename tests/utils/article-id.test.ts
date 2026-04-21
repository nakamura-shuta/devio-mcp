import { describe, it, expect } from "vitest";
import {
  isContentfulId,
  isLocalDraftId,
  generateLocalDraftId,
} from "../../src/utils/article-id.js";

describe("articleId utilities", () => {
  it("identifies Contentful entry IDs (22 alphanum chars)", () => {
    expect(isContentfulId("4abC5Dxyz9lmn0pqrs1tuv")).toBe(true);
    expect(isContentfulId("_draft_20260417T120000123-a8f1")).toBe(false);
    expect(isContentfulId("too-short")).toBe(false);
    expect(isContentfulId("has-hyphen-and-more-chars12")).toBe(false);
  });

  it("identifies local draft IDs", () => {
    expect(isLocalDraftId("_draft_20260417T120000123-a8f1")).toBe(true);
    expect(isLocalDraftId("4abC5Dxyz9lmn0pqrs1tuv")).toBe(false);
  });

  it("generates unique local draft IDs", () => {
    const a = generateLocalDraftId();
    const b = generateLocalDraftId();
    expect(a).toMatch(/^_draft_\d{8}T\d{9}-[a-z0-9]{4}$/);
    expect(a).not.toBe(b);
  });
});
