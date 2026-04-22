import type { ZodType } from "zod";
import type { ContentfulAdapter } from "../adapters/contentful.js";
import type { LocalAdapter } from "../adapters/local.js";

export interface ToolContext {
  contentful: ContentfulAdapter;
  local: LocalAdapter;
}

export interface ToolDefinition<TInput> {
  name: string;
  description: string;
  inputSchema: ZodType<TInput>;
  handler: (input: TInput, ctx: ToolContext) => Promise<unknown>;
}

export type AnyToolDefinition = ToolDefinition<unknown>;

export const tools: AnyToolDefinition[] = [];
