import type { ZodType, ZodTypeDef } from "zod/v3";
import type { ContentfulAdapter } from "../adapters/contentful.js";
import type { LocalAdapter } from "../adapters/local.js";

export interface ToolContext {
  contentful: ContentfulAdapter;
  local: LocalAdapter;
}

export interface ToolDefinition<TInput> {
  name: string;
  description: string;
  inputSchema: ZodType<TInput, ZodTypeDef, unknown>;
  handler: (input: TInput, ctx: ToolContext) => Promise<unknown>;
}

export type AnyToolDefinition = ToolDefinition<unknown>;

export const tools: AnyToolDefinition[] = [];

import { getArticleTool } from "./get-article.js";
import { listMyArticlesTool } from "./list-my-articles.js";
import { searchMyArticlesTool } from "./search-my-articles.js";

tools.push(getArticleTool as AnyToolDefinition);
tools.push(listMyArticlesTool as AnyToolDefinition);
tools.push(searchMyArticlesTool as AnyToolDefinition);

import { searchAllArticlesTool } from "./search-all-articles.js";
tools.push(searchAllArticlesTool as AnyToolDefinition);

import { createLocalDraftTool } from "./create-local-draft.js";
tools.push(createLocalDraftTool as AnyToolDefinition);

import { updateLocalArticleTool } from "./update-local-article.js";
tools.push(updateLocalArticleTool as AnyToolDefinition);
