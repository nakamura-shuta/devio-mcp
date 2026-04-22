import type { ZodRawShape } from "zod/v3";
import type { z } from "zod/v3";
import type { ContentfulAdapter } from "../adapters/contentful.js";
import type { LocalAdapter } from "../adapters/local.js";

export interface ToolContext {
  contentful: ContentfulAdapter;
  local: LocalAdapter;
}

export interface ToolDefinition<Shape extends ZodRawShape> {
  name: string;
  description: string;
  inputShape: Shape;
  handler: (
    input: z.infer<z.ZodObject<Shape>>,
    ctx: ToolContext
  ) => Promise<unknown>;
}

export type AnyToolDefinition = ToolDefinition<ZodRawShape>;

export const tools: AnyToolDefinition[] = [];

import { getArticleTool } from "./get-article.js";
import { listMyArticlesTool } from "./list-my-articles.js";
import { searchMyArticlesTool } from "./search-my-articles.js";

tools.push(getArticleTool as unknown as AnyToolDefinition);
tools.push(listMyArticlesTool as unknown as AnyToolDefinition);
tools.push(searchMyArticlesTool as unknown as AnyToolDefinition);

import { searchAllArticlesTool } from "./search-all-articles.js";
tools.push(searchAllArticlesTool as unknown as AnyToolDefinition);

import { createLocalDraftTool } from "./create-local-draft.js";
tools.push(createLocalDraftTool as unknown as AnyToolDefinition);

import { updateLocalArticleTool } from "./update-local-article.js";
tools.push(updateLocalArticleTool as unknown as AnyToolDefinition);
