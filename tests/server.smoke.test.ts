import { describe, it, expect } from "vitest";
import { tools } from "../src/tools/index.js";

describe("tool registry smoke", () => {
  it("registers exactly 6 tools with expected names", () => {
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "create_local_draft",
      "get_article",
      "list_my_articles",
      "search_all_articles",
      "search_my_articles",
      "update_local_article",
    ]);
  });

  it("every tool has a non-empty description", () => {
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(20);
    }
  });

  it("every tool has a non-empty inputShape (ZodRawShape)", () => {
    for (const t of tools) {
      const keys = Object.keys(t.inputShape);
      expect(keys.length, `tool ${t.name} has empty inputShape`).toBeGreaterThan(0);
    }
  });

  it("tool names are unique", () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
