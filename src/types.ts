export type ArticleStatus = "draft" | "published" | "changed" | "archived";

export type ArticleSource =
  | "contentful"
  | "local"
  | "contentful+local"
  | "local-only";

export interface ArticleSummary {
  articleId: string;
  title: string;
  slug?: string;
  status?: ArticleStatus;
  updatedAt?: string;
  snippet?: string;
  source: ArticleSource;
  localPath?: string;
}

export interface ArticleDetail {
  articleId: string;
  title: string;
  slug?: string;
  status?: ArticleStatus;
  tags: string[];
  authorId?: string;
  body: string;
  updatedAt: string;
  source: "local" | "contentful";
}

export interface AllArticleResult {
  articleId: string;
  title: string;
  authorName: string;
  publishedAt: string;
  snippet: string;
  url: string;
}
