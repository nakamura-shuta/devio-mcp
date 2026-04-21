# devio-mcp 設計書

作成日: 2026-04-17（rev.2 レビュー反映）

DevIO (Contentful) 記事執筆者向けのMCPサーバ。Claude Code等のAIエージェントから、記事の検索・取得・ネタ被りチェック・ローカル下書き作成/更新を行えるようにする。

配布先: https://github.com/classmethod/claude-code-marketplace/

---

## 1. Overview & Goals

### 目的

DevIO記事執筆者が、AIエージェント経由で以下をスムーズに行えるようにする:

- **執筆AI補助**: 手持ちのローカル記事Markdownを読み込ませ、AIと対話しながら書く/レビュー/改稿する
- **分析/メタ操作**: 過去記事検索・他執筆者とのネタ被り確認・記事ステータス確認

### 非目的 (Non-goals)

- VSCode拡張 (`devio-vscode-plugin`) の置き換えではない。**共存する補完ツール**。画像アップロード、プレビュー、Contentful同期は従来どおりVSCode拡張の責務
- v1では **Contentfulへの書き込みはしない**（Read-only）
- PV/アクセス解析などの外部データソースは扱わない

### 前提

- 利用者はVSCode拡張で `articles/` ディレクトリを作成済み、または新規ワークスペースで使う
- Contentful Management APIトークン、Space ID、Author IDを利用者が自分で設定する

### 成功条件

1. `search_my_articles "Bedrock"` で過去の自分の記事がヒットし、ローカル存在有無が分かる
2. ローカル `articles/<articleId>.md` が存在する記事は、ファイルパス情報を付与して返される
3. **未同期ローカルドラフトも検索/一覧に現れる**（AIが最新の下書き状態を見落とさない）
4. `classmethod/claude-code-marketplace` から `/plugin install` 一発で使える
5. Contentful側のデータを変更しない
6. `search_all_articles` で他の執筆者の類似記事を引き出し、AIが「ネタ被り警告」や「差別化提案」を行える

---

## 2. Architecture

### 全体構成

```
┌─────────────────────────────────────┐
│  Claude Code / Claude Desktop       │
│  (MCPクライアント)                      │
└────────────┬────────────────────────┘
             │ stdio (MCP protocol)
             ▼
┌─────────────────────────────────────┐
│  devio-mcp (Node.js プロセス)           │
│  ┌──────────────────────────┐        │
│  │  MCP Server (SDK)        │        │
│  │  - tool registry         │        │
│  │  - request handler       │        │
│  └──────────┬───────────────┘        │
│             │                        │
│  ┌──────────▼───────────────┐        │
│  │  Tools Layer             │        │
│  │  - search.ts / list.ts   │        │
│  │  - article.ts / local.ts │        │
│  └──────────┬───────────────┘        │
│             │                        │
│  ┌──────────▼───────────────┐        │
│  │  Adapter Layer           │        │
│  │  ┌──────────┬──────────┐ │        │
│  │  │Contentful│ LocalFS  │ │        │
│  │  │ Client   │ Adapter  │ │        │
│  │  └────┬─────┴────┬─────┘ │        │
│  └───────┼──────────┼───────┘        │
└──────────┼──────────┼────────────────┘
           │          │
           ▼          ▼
   ┌──────────┐ ┌───────────────────┐
   │Contentful│ │ ARTICLES_DIR      │
   │ CMA API  │ │ articles/*.md     │
   └──────────┘ └───────────────────┘
```

### レイヤー責務

| レイヤー | 責務 | ファイル例 |
|---|---|---|
| MCP Server | MCP SDKの初期化、ツール登録、エラーハンドリング | `src/server.ts` |
| Tools | ツールごとのロジック。Adapterを組み合わせる | `src/tools/*.ts` |
| Adapter (Contentful) | CMA APIのラッパ。Entry/Asset/Searchを型付きで提供 | `src/adapters/contentful.ts` |
| Adapter (LocalFS) | `ARTICLES_DIR` 配下の `<articleId>.md` 読み書き | `src/adapters/local.ts` |
| Config | 環境変数の検証、起動時バリデーション | `src/config.ts` |

### 識別子の統一（`articleId`）

全ツールが `articleId: string` を受け取る。内部で形式判別する。

| articleId 形式 | 意味 | 例 |
|---|---|---|
| Contentfulが許容するID形式 (`[A-Za-z0-9_.-]{1,64}`) | Contentful Entry ID（sync済み記事）。自動生成は22文字Base62、カスタムIDも許容 | `4abC5Dxyz9lmn0pqrs1tuv`, `my-custom-id` |
| `_draft_<timestamp>-<rand>` | ローカル限定の未sync下書き | `_draft_20260417T120000123-a8f1` |

- VSCode拡張がContentfulと同期するとローカルファイルは `<entryId>.md` にリネームされる（既存挙動）
- MCPはファイル名を `articleId` として扱うだけで自動追従
- `_draft_<timestamp>` のサフィックスはミリ秒精度＋ランダム文字列で衝突回避

### データソース連携ルール

ファイル名 `<articleId>.md` 規約を活用し、**`articleId`を主キー**として突き合わせる。

- **検索/一覧はローカル＋Contentfulのマージ**
  - `search_my_articles`: ローカル全文検索の結果と、Contentful検索結果を合成
  - `list_my_articles`: Contentful記事とContentfulに無いローカル下書きを合成
  - 重複（同じarticleId）はローカルを優先
  - 各要素に `source: "contentful" | "local" | "contentful+local" | "local-only"` を付与
- `get_article(articleId)` は `source` 引数で local / contentful / auto を選択。`auto` は「ローカルがあればローカル、なければContentful」

### ローカル検索の仕様（ノイズ低減）

`search_my_articles` のローカル検索は以下のルールに従う:

- **検索対象**: ファイル先頭〜200文字のタイトル相当 + 本文全体
- **frontmatter**: 存在すれば `title:` フィールドを優先的に検索対象に含める。存在しない場合は先頭行（`# タイトル` 相当）を title 候補とする
- **snippet生成**: マッチ箇所の前後80文字を抜粋
- **大小文字**: 既定で case-insensitive
- **検索単位**: 単純な文字列部分一致（v1では正規表現や形態素解析は導入しない）

### 起動フロー

1. Claude Code が `node ${CLAUDE_PLUGIN_ROOT}/dist/server.js` でMCPサーバプロセスを起動（`.mcp.json` の定義に従う）
2. `config.ts` が環境変数を検証（欠落時はエラー終了、欠けた変数名と取得方法を表示）
3. ContentfulクライアントとLocalFSアダプタをインスタンス化
4. ツール登録
5. stdio でMCPプロトコル待受開始

Contentfulへの疎通テストは**起動時にはしない**（起動遅延を避け、初回ツール実行時のエラーとして扱う）。

### 主要依存ライブラリ

| 用途 | ライブラリ |
|---|---|
| MCP SDK | `@modelcontextprotocol/sdk` |
| Contentful | `contentful-management` |
| スキーマ検証 | `zod` |
| テスト | `vitest` |

---

## 3. MCP Tools Catalog

全6本。全ツールは識別子に `articleId` を使用。

### 3.1 `search_my_articles`

自分の記事を検索（タイトル・本文）。**ローカル全文検索とContentful検索をマージ**。同じarticleIdが両方にある場合はローカルを優先。

```
input:  { query: string, status?: "draft"|"published"|"all", limit?: number }
output: Array<{
  articleId: string,
  title: string,
  slug?: string,
  status?: "draft"|"published"|"archived",
  snippet: string,
  source: "contentful" | "local" | "contentful+local" | "local-only",
  localPath?: string
}>
```

未sync下書き (`_draft_<timestamp>`) は `source: "local-only"` で返る。

### 3.2 `list_my_articles`

自分の記事を状態別に一覧。**Contentful記事 + Contentfulに対応エントリが無いローカル下書きをマージ**。

```
input:  { status?: "draft"|"published"|"archived"|"all", updatedAfter?: ISO8601, limit?: number }
output: Array<{
  articleId: string,
  title: string,
  slug?: string,
  status?: "draft"|"published"|"archived",
  updatedAt: ISO8601,
  source: "contentful" | "local-only",
  localPath?: string
}>
```

### 3.3 `search_all_articles`

全社記事を検索（作者問わず）。ネタ被りチェック用途にも使う。

```
input:  { query: string, limit?: number }
output: Array<{ articleId, title, authorName, publishedAt, snippet, url }>
```

類似度判定はClaude側がコンテキスト内で行う前提。MCPは候補を返すのみ。

#### URL生成ルール（実装前確認事項あり）

優先順位:
1. Contentful entry に canonical URL 相当のフィールドがあればそれを使用
2. 無ければ slug + 言語コードから組み立て: 日本語は `https://dev.classmethod.jp/articles/{slug}/`、その他言語は `https://dev.classmethod.jp/{lang}/articles/{slug}/`

**実装前確認事項**:
- Contentful `article` content type に `canonicalUrl` / `permalink` / `publishedUrl` 等のフィールド名で canonical URL が格納されているか
- 無ければ、どの言語がどのプレフィックスを使うかのマッピング（ribbon-generator/src/bigquery.ts および devio-vscode-plugin のコード参照）

### 3.4 `get_article`

articleIdから記事詳細を取得。

```
input:  { articleId: string, source?: "auto"|"local"|"contentful" }  // auto=デフォルト
output: {
  articleId: string,
  title: string,
  slug?: string,
  status?: "draft"|"published"|"archived",
  tags: string[],
  authorId?: string,
  body: string,
  updatedAt: ISO8601,
  source: "local"|"contentful"
}
```

- `source: "contentful"` が指定された場合、articleId がローカル限定下書き (`_draft_*`) なら明示エラー
- `source: "local"` が指定された場合、対応ファイルが無ければ明示エラー

### 3.5 `create_local_draft`

新規ドラフトMarkdownをローカルに作成。Contentfulには触れない。ファイル名は `_draft_<YYYYMMDDTHHmmssSSS>-<rand4>.md` の形式で衝突を避ける。

```
input:  { fileName?: string, title?: string, body?: string, template?: "basic"|"tech" }
output: { articleId: string, filePath: string }
```

返される `articleId` は `_draft_<timestamp>-<rand>` 形式。以降のツール（`update_local_article`、`get_article` 等）にそのまま渡せる。VSCode拡張がContentfulと同期したタイミングで `<entryId>.md` にリネームされ、MCP側はそれ以降 Contentful Entry ID で扱う。

### 3.6 `update_local_article`

既存ローカル記事の本文を更新。

```
input:  { articleId: string, body: string, mode?: "replace"|"append"|"prepend" }
output: { filePath: string, bytesWritten: number }
```

**挙動**:
- `articleId` がContentful Entry ID形式でも、対応するローカルファイルが `ARTICLES_DIR` に存在しなければ**明示エラー**。このツールはローカルファイル専用（Contentfulは書き換えない）
- `articleId` がローカル下書き形式 (`_draft_*`) でファイルが無ければ明示エラー

### 安全性

- 書き込みツールは `ARTICLES_DIR` 配下に限定（パストラバーサル検査）
- Contentful書き込み系は含めない（v1方針）
- レスポンスは上限50件 or 20KBで切り詰め（AI暴走防止）
- 検索系の `limit` デフォルトは10、最大50

---

## 4. Configuration

### 環境変数

| 変数名 | 必須 | デフォルト | 説明 |
|---|:---:|---|---|
| `CONTENTFUL_ACCESS_TOKEN` | ✅ | — | CMAトークン（VSCode拡張と同じものでOK） |
| `CONTENTFUL_SPACE_ID` | ✅ | — | Space ID（DevIOは `ct0aopd36mqt`） |
| `CONTENTFUL_ENVIRONMENT_ID` | — | `master` | Contentful Environment ID |
| `CONTENTFUL_AUTHOR_ID` | ✅ | — | 自分のAuthor Entry ID |
| `CONTENTFUL_ARTICLE_CONTENT_TYPE` | — | `article` | 記事のcontent type ID |
| `ARTICLES_DIR` | ✅ | — | ローカル記事ディレクトリ（絶対パス） |

### 起動時バリデーション

- 必須変数の欠落 → 即エラー終了、欠けた変数名と取得方法を出力
- `ARTICLES_DIR` が存在しない/書き込み不可 → エラー終了
- `CONTENTFUL_ACCESS_TOKEN` が空文字等の明らかな異常値 → エラー終了
- Contentful疎通は起動時にはテストしない

### `CONTENTFUL_AUTHOR_ID` 取得手順（README記述案）

1. Contentful (`https://app.contentful.com/spaces/<SPACE_ID>/entries`) にアクセス
2. **左上のEnvironmentセレクタで対象Environment（通常 `master`）を選択**
3. Content Type 絞り込みで「Author」を選択
4. 自分のAuthor entryを開く
5. 右サイドバーの **Info** タブ → **Entry ID** をコピーし、環境変数 `CONTENTFUL_AUTHOR_ID` に設定

「自分のAuthor entryの見つけ方」はDevIO運用依存のため、README末尾に**補足Tips**（slackで聞く等）を記載。

将来拡張（v2以降）として、`CONTENTFUL_AUTHOR_EMAIL` 等から解決する設計余地を残す。

### 汎用性の扱い

DevIO固有の前提は**Contentfulのコンテンツモデル**（`article` content typeとそのフィールド構成）に限定。`CONTENTFUL_ARTICLE_CONTENT_TYPE` を env var化したことで、同じスキーマを持つ別Contentfulスペースでも利用可能。

- Node package name（`package.json` の `name`）: `@classmethod/devio-mcp`。npm publishはしないため、**開発リポジトリ内での識別用のみ**。配布には使わない
- 開発リポジトリ名: `classmethod/devio-mcp`（GitHub上）
- README にて「DevIO以外のContentfulでも、互換スキーマがあれば使える」と注記

---

## 5. Distribution

### 方針: npm publishは行わず、bundle済み単一JSをmarketplaceリポジトリにcommit配置する

**理由**: npmレジストリ経由の配布は近年サプライチェーン攻撃の標的になりやすい。devio-mcpは社内ツールであり、npm publishによる広範配布メリットよりも、**配布アーティファクトをgit管理下で可視化する**セキュリティメリットを優先する。

### 2リポジトリ構成

| リポジトリ | 役割 | 備考 |
|---|---|---|
| `classmethod/devio-mcp` (新規) | MCPサーバ本体のTypeScript開発 | **npm publishはしない**。CIでbundle生成 |
| `classmethod/claude-code-marketplace` (既存) | Claude Codeプラグイン配布 | bundle済み `dist/server.js` をcommit |

### 開発リポジトリ (`classmethod/devio-mcp`) 構成

```
devio-mcp/
├── src/
│   ├── server.ts
│   ├── config.ts
│   ├── tools/              # 6ツール実装
│   ├── adapters/
│   │   ├── contentful.ts
│   │   └── local.ts
│   └── types.ts
├── dist/
│   ├── server.js           # esbuild bundle（gitignore、CIで生成）
│   └── server.js.sha256
├── package.json
├── package-lock.json       # commit必須、npm ci で再現
├── tsconfig.json
├── .github/workflows/
│   └── release.yml         # tag push時に bundle + SHA256 生成し marketplaceへPR
├── README.md
├── SECURITY.md
└── LICENSE
```

**ビルドコマンド**:
```bash
npm ci --ignore-scripts
npx esbuild src/server.ts --bundle --platform=node --target=node20 \
  --format=cjs --outfile=dist/server.js
shasum -a 256 dist/server.js > dist/server.js.sha256
```

`--ignore-scripts` でpostinstallを無効化し、依存インストール時の任意コード実行を封じる。

### marketplaceプラグイン (`plugins/devio-mcp/`) 構成

```
plugins/devio-mcp/
├── .claude-plugin/
│   └── plugin.json
├── .mcp.json
├── dist/
│   ├── server.js           # bundle済みJS（git管理）
│   └── server.js.sha256
└── README.md
```

`.claude-plugin/plugin.json`:
```json
{
  "name": "devio-mcp",
  "description": "DevIO (Contentful) 記事執筆のAI補助MCPサーバ",
  "version": "0.1.0",
  "author": { "name": "Classmethod" },
  "keywords": ["devio", "contentful", "mcp", "articles"]
}
```

`.mcp.json`:
```json
{
  "mcpServers": {
    "devio": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/dist/server.js"],
      "env": {
        "CONTENTFUL_ACCESS_TOKEN": "${CONTENTFUL_ACCESS_TOKEN}",
        "CONTENTFUL_SPACE_ID": "${CONTENTFUL_SPACE_ID}",
        "CONTENTFUL_ENVIRONMENT_ID": "${CONTENTFUL_ENVIRONMENT_ID}",
        "CONTENTFUL_AUTHOR_ID": "${CONTENTFUL_AUTHOR_ID}",
        "ARTICLES_DIR": "${ARTICLES_DIR}"
      }
    }
  }
}
```

### ユーザー視点のインストール手順

1. `/plugin marketplace add classmethod/claude-code-marketplace`
2. `/plugin install devio-mcp`
3. シェルで環境変数を設定（`~/.zshrc` など）
4. Claude Code再起動 or `/mcp reload`
5. `devio` ツール群が使えるようになる

**利用者はnpmレジストリに一切アクセスしない**。Node.js実行環境さえあればOK。

### リリースフロー（開発者向け、概略のみ）

1. `classmethod/devio-mcp` でコード変更 → PR → マージ
2. タグpush (`v0.1.0` など) → CIが bundle生成 + SHA256計算
3. CIが `classmethod/claude-code-marketplace` に自動PR（`plugins/devio-mcp/dist/` 更新）
4. **marketplace側のCIが `shasum -a 256 -c plugins/devio-mcp/dist/server.js.sha256` を実行してチェックサム一致を検証**（失敗したらPRブロック）
5. レビュアーが bundle差分とCI結果を確認してマージ

詳細な手順は開発リポジトリの README に記載（設計書スコープ外）。

---

## 6. 依存ライブラリとセキュリティポリシー

### ランタイム依存

最小限に絞りつつ、実用性を損なわないラインを採用。

| ライブラリ | 役割 | 選定理由 |
|---|---|---|
| `@modelcontextprotocol/sdk` | MCPプロトコル実装 | Anthropic公式、MCP実装の事実上の標準 |
| `contentful-management` | Contentful CMA API呼び出し | Contentful公式SDK、型定義が豊富で自作より堅牢 |
| `zod` | 入出力スキーマ検証 | MCPツール入出力の型安全担保、広く使われる信頼できるライブラリ |

### 開発依存

- `typescript`、`tsx`、`vitest`、`esbuild`、`@types/node`、`dotenv`

`dotenv` は開発時の `.env` 読み込み用途のみで、**本番（marketplace配布bundle）には含めない**。本番では Claude Code が `.mcp.json` の `env` 設定経由でプロセスに環境変数を渡すため、`.env` 読み込みロジックは不要。

### セキュリティ担保策

1. **配布物をgit管理下に置く**: `plugins/devio-mcp/dist/server.js` をmarketplace repoにcommit、PR diff でレビュー可能
2. **npmレジストリ経由の配布を避ける**: 利用者はnpmに触れない（Node.js処理系のみ必要）
3. **`package-lock.json` 必須**: 開発リポジトリでcommit、`npm ci` のみ使用（`npm install` 禁止）
4. **バージョン厳密指定**: `package.json` で `^` / `~` を使わず固定バージョン
5. **`--ignore-scripts`**: CI・ローカルともに `npm ci --ignore-scripts` でpostinstall実行を封じる
6. **Dependabot有効**: 脆弱性通知を受け、手動レビュー後にバンプ
7. **SHA256検証を marketplace側CIで自動実行**:
   - 開発リポジトリCIが `dist/server.js` と `dist/server.js.sha256` を同時にcommit
   - marketplace側CIがPR時に `shasum -a 256 -c plugins/devio-mcp/dist/server.js.sha256` を実行
   - 不一致ならPRをブロック（レビュアーがマージできない）
   - **利用者側での検証は不要**（CIが担保）
8. **依存追加の基準**: 新規ランタイム依存を入れる際は以下をREADMEの「依存ポリシー」節でチェック
   - 本当に必要か（標準APIで代替可能か）
   - maintainer信頼性（公式、または長期実績あり）
   - 週次DL数・スター数
   - 直接/間接依存のツリーサイズ

### 想定外リスクへの対応

- 依存ライブラリに脆弱性が発見された場合: Dependabot PR → 緊急時は手動修正 → bundle再生成 → marketplace更新
- Contentful API仕様変更: エラーハンドリングで明示し、ライブラリ更新で対応

---

## 7. Testing & Error Handling

### テスト戦略

| レイヤー | 方針 | モック対象 |
|---|---|---|
| Adapter (Contentful) | 単体テスト、HTTPレスポンスをモック | `contentful-management` SDK |
| Adapter (LocalFS) | 単体テスト、一時ディレクトリで実ファイル操作 | なし |
| Tools | 単体テスト、AdapterをDIで差し替え | Adapter層 |
| Server起動 | スモークテスト、`tools/list` が返ることを確認 | Contentful疎通はしない |

テストランナは `vitest`。MVPゆえカバレッジ目標は設けない。

### エラーハンドリング

原則: MCPプロトコルのエラーレスポンスとして返し、プロセスを落とさない。

| エラー種別 | 扱い |
|---|---|
| 設定不備（env var欠落等） | 起動時に検出、プロセス終了 |
| Contentful認証エラー (401/403) | 明示エラー「認証失敗。CONTENTFUL_ACCESS_TOKENを確認してください」 |
| Contentful 404 (Entry not found) | 空結果 or 明示エラー（ツール別） |
| Contentful rate limit (429) | 1回だけリトライ、ダメなら明示エラー |
| ローカルファイル不在（書き込み系） | 明示エラー「articleId に対応するファイルが ARTICLES_DIR に存在しません」 |
| パストラバーサル試行 | 即エラー（`ARTICLES_DIR` 外へのアクセス拒否） |
| ネットワーク一般障害 | ラップして明示エラー |

### 実装しない/後回し

- E2Eテスト（実Contentfulスペースを叩く）は手動検証でカバー
- パフォーマンステスト
- カバレッジ計測

---

## 8. 実装前確認事項（Open Questions）

設計から確定できず、実装フェーズ入口で現物確認が必要な項目。

1. **Contentful `article` content type の canonical URL フィールド名**
   - 候補: `canonicalUrl` / `permalink` / `publishedUrl` / 無し
   - 無い場合は slug + language からURL組み立て
2. **英語/翻訳記事のURLプレフィックス構造**
   - `ribbon-generator/src/bigquery.ts` と `devio-vscode-plugin` のコードを参照
3. **Author entry の検索 / 探索手順のREADME記述**
   - 「自分のAuthor entry」を運用上どう見つけるか確認
4. **`CONTENTFUL_AUTHOR_ID` の代替識別子対応**（v2以降スコープ）
5. ~~**`${CLAUDE_PLUGIN_ROOT}` 変数のClaude Code側での解決可否**~~ → **確定済み (2026-04-17 調査)**
   - `.mcp.json` の `args` / `env` 内で `${CLAUDE_PLUGIN_ROOT}` は**展開される**（Claude Code v2.1.116で確認）
   - 関連 Issue: [anthropics/claude-code#9354](https://github.com/anthropics/claude-code/issues/9354) は command markdown の文脈でのバグであり、`.mcp.json` は影響を受けない
   - Section 2「起動フロー」および Section 5 `.mcp.json` サンプルの前提は妥当。**そのまま実装可**
   - 注: command markdown（`commands/*.md`）内では `${CLAUDE_PLUGIN_ROOT}` は未解決のままなので、将来コマンドを追加する際は注意

---

## 付録: 既存VSCode拡張との連携前提

`devio-vscode-plugin` のファイル命名規約:

- ローカル記事は `<ARTICLES_DIR>/<entryId>.md` に配置（Contentful同期済みの場合）
- ファイル名 (basename without `.md`) が Contentful Entry ID と一致
- メタデータ（title, tags, slug, status, authorId, thumbnail等）は VSCode拡張の `workspaceState` に保持される

devio-mcp はファイル本文とContentful API から直接メタデータを取得し、VSCode拡張の `workspaceState` には依存しない。

**未同期ローカル下書きの識別**:
- devio-mcp は `_draft_<timestamp>-<rand>.md` 形式のファイルをローカル限定下書きとして扱う
- VSCode拡張がContentfulとsyncしたタイミングで `<entryId>.md` にリネームする運用を前提とする（VSCode拡張側の対応要否は別途確認）
