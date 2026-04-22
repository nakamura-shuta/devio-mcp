# Security Policy

## 脆弱性報告

脆弱性を発見した場合は、Classmethod 内部の Slack チャンネル `#devio-mcp`（または担当メンテナ）に直接連絡してください。公開の GitHub Issue には記載しないでください。

## セキュリティ方針

- **npm publish なし**: 本パッケージは公開 npm に publish しません。配布は marketplace リポジトリへの bundle commit のみ
- **依存最小化**: ランタイム依存は慎重に選定（詳細は README の依存ポリシー）
- **ビルド時の保護**: `npm ci --ignore-scripts` を CI・ローカル共に強制し、postinstall の任意コード実行を封じる
- **バージョン厳密指定**: `^` / `~` を使わず固定バージョンで pin
- **SHA256 検証**: bundle 配布時に `dist/server.js.sha256` を同梱し、marketplace CI で自動検証
- **Dependabot 有効**: 脆弱性通知を受信、手動レビューのうえマージ

## CMA トークンの取り扱い

- `CONTENTFUL_ACCESS_TOKEN` は Claude Code の `settings.json` に平文で置かれるため、ファイル権限に注意（推奨: `chmod 600`）
- `.env` や `settings.json` を git にコミットしないこと
- ログやエラーメッセージでトークン値を露出しないこと

## 書き込み範囲の制約

MCP サーバの書き込みは **`ARTICLES_DIR` 配下に限定**しており、`LocalAdapter.resolveArticlePath()` でパストラバーサルを拒否します。Contentful への書き込みは一切行いません。
