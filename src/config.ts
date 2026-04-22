import { z } from "zod";

const schema = z.object({
  CONTENTFUL_ACCESS_TOKEN: z
    .string()
    .min(1, "CONTENTFUL_ACCESS_TOKEN is required"),
  CONTENTFUL_SPACE_ID: z.string().min(1, "CONTENTFUL_SPACE_ID is required"),
  CONTENTFUL_ENVIRONMENT_ID: z.string().min(1).default("master"),
  CONTENTFUL_AUTHOR_ID: z.string().min(1, "CONTENTFUL_AUTHOR_ID is required"),
  CONTENTFUL_ARTICLE_CONTENT_TYPE: z.string().min(1).default("blogPost"),
  ARTICLES_DIR: z.string().min(1, "ARTICLES_DIR is required"),
});

export interface Config {
  contentful: {
    accessToken: string;
    spaceId: string;
    environmentId: string;
    authorId: string;
    articleContentType: string;
  };
  articlesDir: string;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>
): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const messages = parsed.error.issues.map(
      (i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`
    );
    throw new Error(
      "Configuration error. Check the following environment variables:\n" +
        messages.join("\n") +
        "\n\nSee .docs/spec.md Section 4 for details."
    );
  }
  const v = parsed.data;
  return {
    contentful: {
      accessToken: v.CONTENTFUL_ACCESS_TOKEN,
      spaceId: v.CONTENTFUL_SPACE_ID,
      environmentId: v.CONTENTFUL_ENVIRONMENT_ID,
      authorId: v.CONTENTFUL_AUTHOR_ID,
      articleContentType: v.CONTENTFUL_ARTICLE_CONTENT_TYPE,
    },
    articlesDir: v.ARTICLES_DIR,
  };
}
