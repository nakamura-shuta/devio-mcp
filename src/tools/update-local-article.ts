import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";

const inputShape = {
  articleId: z.string(),
  body: z.string(),
  mode: z.enum(["replace", "append", "prepend"]).optional(),
};
type Input = z.infer<z.ZodObject<typeof inputShape>>;

export const updateLocalArticleTool: ToolDefinition<typeof inputShape> = {
  name: "update_local_article",
  description:
    "Update the body of an existing local markdown file under ARTICLES_DIR. Does NOT touch Contentful (sync via the DevIO VSCode extension). Errors if the file does not exist.",
  inputShape,
  handler: async (i, ctx) => ctx.local.update(i.articleId, i.body, i.mode ?? "replace"),
};
