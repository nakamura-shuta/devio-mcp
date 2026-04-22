# devio-mcp

DevIO (Contentful) 記事執筆者向け Model Context Protocol サーバ。Claude Code 等の AI エージェントから、記事検索・取得・ネタ被りチェック・ローカル下書き作成/更新を行えます。

## 提供する MCP ツール

| ツール | 用途 |
|---|---|
| `search_my_articles` | 自分の記事を検索（Contentful + ローカルマージ） |
| `list_my_articles` | 自分の記事一覧（ローカル限定 `_draft_*` も含む）。status に `"draft"`/`"published"`/`"changed"`/`"archived"`/`"all"` を指定可能 |
| `search_all_articles` | 全社記事検索（ネタ被りチェック） |
| `get_article` | articleId から記事詳細取得 |
| `create_local_draft` | 新規下書き Markdown をローカル作成（Contentful には触れない） |
| `update_local_article` | 既存ローカル記事本文を更新（Contentful には触れない、同期は VSCode 拡張経由） |

## セットアップ

1. `classmethod/claude-code-marketplace` を marketplace に追加
2. `/plugin install devio-mcp`
3. 環境変数を Claude Code の `settings.json` に記述（下記）
4. Claude Code 再起動 or `/mcp reload`

### 環境変数を `settings.json` に設定

`~/.claude/settings.json`（ユーザーグローバル）または プロジェクト `.claude/settings.json` の `env` ブロックに:

```json
{
  "env": {
    "CONTENTFUL_ACCESS_TOKEN": "CFPAT-xxxxx",
    "CONTENTFUL_SPACE_ID": "ct0aopd36mqt",
    "CONTENTFUL_AUTHOR_ID": "<自分の Author Entry ID>",
    "ARTICLES_DIR": "/Users/you/path/to/articles"
  }
}
```

Claude Code が起動時に子プロセス（MCP サーバ）の環境変数として注入します。平文トークンを置くため、`settings.json` のファイル権限とコミット除外に注意。

### 環境変数一覧

| 変数 | 必須 | デフォルト | 説明 |
|---|:---:|---|---|
| `CONTENTFUL_ACCESS_TOKEN` | ✅ | — | Contentful Management API Token（CMA Token）。VSCode 拡張と同じものでOK |
| `CONTENTFUL_SPACE_ID` | ✅ | — | Space ID。DevIO は `ct0aopd36mqt` |
| `CONTENTFUL_ENVIRONMENT_ID` | — | `master` | Contentful Environment ID |
| `CONTENTFUL_AUTHOR_ID` | ✅ | — | 自分の Author Entry ID（下記取得手順参照） |
| `CONTENTFUL_ARTICLE_CONTENT_TYPE` | — | `blogPost` | 記事の content type ID。DevIO のデフォルト |
| `ARTICLES_DIR` | ✅ | — | ローカル記事ディレクトリ（絶対パス） |

#### optional 変数の override について

`CONTENTFUL_ENVIRONMENT_ID` / `CONTENTFUL_ARTICLE_CONTENT_TYPE` は plugin の `.mcp.json` に含まれていません（デフォルト値が発動するようにするため）。別の値を使いたい場合は、Claude Code 起動前にシェルで `export` してください:

```bash
export CONTENTFUL_ENVIRONMENT_ID=staging
export CONTENTFUL_ARTICLE_CONTENT_TYPE=myArticleType
```

Claude Code はそのシェル環境を継承して起動した MCP サーバに引き継ぎます。

### `CONTENTFUL_AUTHOR_ID` の取得手順

1. `https://app.contentful.com/spaces/<SPACE_ID>/entries` にアクセス
2. 左上の **Environment セレクタ**で対象 Environment（通常 `master`）を選択
3. Content Type 絞り込みで **Author** を選択
4. 自分の Author entry を開く
5. 右サイドバー **Info** タブ → **Entry ID** をコピー

Author entry の見つけ方が分からない場合は、関連 Slack チャンネル等で確認してください。

## 出力スキーマ補足

### `status` フィールドの値

| 値 | 意味 |
|---|---|
| `draft` | 一度も公開されていない記事（`publishedVersion` 無し） |
| `published` | 公開済みで未編集（`version === publishedVersion + 1`） |
| `changed` | 公開後に編集された記事（`version >= publishedVersion + 2`） |
| `archived` | アーカイブ済み |

status フィルタは厳密に判定します。`status="published"` では "changed" 状態は含まれません（明示的に `"changed"` を指定してください）。

### `tags` フィールド

`get_article` の `tags` はタグID文字列の配列 (例: `["9430", "9606", "1446"]`) を返します。DevIO のスキーマでは tags が plain string 配列で保存されている仕様に合わせています。

## 重要な挙動

### `_draft_*.md` ファイル

`create_local_draft` で生成されるファイル名は `_draft_<YYYYMMDDTHHmmssSSS>-<rand4>.md` の形式で、**MCP 専用の AI 作業用下書き**です。VSCode 拡張は `_draft_*.md` を認識しません（同期対象外）。

AI 下書きを正式記事として Contentful に公開したい場合:
1. VSCode 拡張で新規記事を作成（Contentful Entry ID が発行され `<entryId>.md` が生成）
2. `_draft_*.md` の本文を `<entryId>.md` にコピー
3. `_draft_*.md` を削除
4. VSCode 拡張の通常フローで Contentful に push

### 書き込みツールの責務

- **`create_local_draft`**: ローカル `ARTICLES_DIR` 配下にのみ書き込む。**Contentful には触れない**。
- **`update_local_article`**: **ローカルファイル専用**。既存の `<entryId>.md` または `_draft_*.md` の本文を更新する。Contentful への反映は **VSCode 拡張経由で同期**。

MCP サーバは Contentful に書き込まない設計。誤公開を防ぎつつ、AI の執筆支援と既存記事の検索・取得に集中する。

## 開発

```bash
npm ci --ignore-scripts
npm test              # vitest
npm run typecheck     # tsc --noEmit
npm run build         # scripts/build.sh -> dist/server.js + dist/server.js.sha256
```

本リポジトリは **npm publish しません**。配布は `classmethod/claude-code-marketplace` の `plugins/devio-mcp/dist/server.js` にバンドル済み JS を commit する形で行います。

## 依存ポリシー

新規ランタイム依存を追加する際は以下を確認:

- 本当に必要か（Node 標準 API で代替可能か）
- maintainer の信頼性（公式 / 長期実績あり）
- 週次ダウンロード数・スター数
- 直接/間接依存のツリーサイズ

詳しくは `.docs/spec.md` Section 6 を参照（ローカル開発用）。

## ライセンス

MIT
