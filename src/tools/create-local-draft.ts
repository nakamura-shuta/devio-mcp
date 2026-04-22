import { z } from "zod/v3";
import type { ToolDefinition } from "./index.js";
import { generateLocalDraftId } from "../utils/article-id.js";

const inputShape = {
  title: z.string().optional(),
  body: z.string().optional(),
  template: z.enum(["basic", "tech"]).optional(),
};
type Input = z.infer<z.ZodObject<typeof inputShape>>;

const TEMPLATES = {
  basic: (title: string) => `# ${title}\n\n## はじめに\n\n## 本文\n\n## まとめ\n`,
  tech: (title: string) =>
    `# ${title}\n\n## 背景\n\n## 前提\n\n## やってみる\n\n## まとめ\n\n## 参考\n`,
};

export const createLocalDraftTool: ToolDefinition<typeof inputShape> = {
  name: "create_local_draft",
  description:
    "Create a new local markdown draft under ARTICLES_DIR. Returns a generated articleId (_draft_ form). Does NOT touch Contentful. To publish, manually copy the content into a new article created via the DevIO VSCode extension.",
  inputShape,
  handler: async (i, ctx) => {
    const articleId = generateLocalDraftId();
    const title = i.title ?? "New Draft";
    let body: string;
    if (i.body) {
      body = i.body.startsWith("# ") ? i.body : `# ${title}\n\n${i.body}`;
    } else {
      body = TEMPLATES[i.template ?? "basic"](title);
    }
    const r = await ctx.local.createDraft({ articleId, body });
    return { articleId, filePath: r.filePath };
  },
};
