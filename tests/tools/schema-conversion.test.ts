import { describe, it, expect } from "vitest";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { ZodSchema } from "zod/v3";
import { tools } from "../../src/tools/index.js";

describe("zod-to-json-schema bridge", () => {
  it("converts get_article tool schema to JSON Schema without throwing", () => {
    const tool = tools.find((t) => t.name === "get_article");
    expect(tool).toBeDefined();
    const json = zodToJsonSchema(tool!.inputSchema as unknown as ZodSchema);
    expect(json).toBeTypeOf("object");
  });

  it("produces a JSON schema with articleId property for get_article", () => {
    const tool = tools.find((t) => t.name === "get_article");
    const json = zodToJsonSchema(tool!.inputSchema as unknown as ZodSchema) as {
      properties?: Record<string, unknown>;
    };
    expect(json.properties).toBeDefined();
    expect(json.properties!.articleId).toBeDefined();
    expect(json.properties!.source).toBeDefined();
  });
});
