import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";

const inputShape = {
  query: z.string().min(1),
  limit: z.number().int().positive().max(50).optional(),
};
type Input = z.infer<z.ZodObject<typeof inputShape>>;

export const searchAllArticlesTool: ToolDefinition<typeof inputShape> = {
  name: "search_all_articles",
  description:
    "Search all DevIO articles regardless of author. Useful for checking topic overlap with other authors' content before writing. Judge similarity yourself from the returned title/snippet.",
  inputShape,
  handler: async (i, ctx) => ctx.contentful.searchAllArticles(i),
};
