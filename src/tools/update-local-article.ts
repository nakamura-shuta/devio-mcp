import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";

const input = z.object({
  articleId: z.string(),
  body: z.string(),
  mode: z.enum(["replace", "append", "prepend"]).default("replace"),
});
type Input = z.infer<typeof input>;

export const updateLocalArticleTool: ToolDefinition<Input> = {
  name: "update_local_article",
  description:
    "Update the body of an existing local markdown file under ARTICLES_DIR. Does NOT touch Contentful (sync via the DevIO VSCode extension). Errors if the file does not exist.",
  inputSchema: input,
  handler: async (i, ctx) => ctx.local.update(i.articleId, i.body, i.mode ?? "replace"),
};
