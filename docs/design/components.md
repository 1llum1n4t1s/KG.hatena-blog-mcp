# 主要コンポーネント

[DESIGN.md](../../DESIGN.md) の補足として、`src/` 配下の各モジュールの責務を示す。

| コンポーネント | 責務 |
| --- | --- |
| `src/cli.ts` | npmの実行入口。stdioサーバーを起動し、秘密を含まない起動エラーだけを、実行環境の言語（`src/i18n.ts`・`src/locales/*.json` の9言語）でstderrへ出す |
| `src/index.ts` | npmのライブラリ公開入口。サーバーfactory、認証helper、server情報をexportする |
| `src/adapters/stdio/index.ts` | 環境変数から認証contextを作り、`StdioServerTransport` とMCPサーバーを接続する |
| `src/mcp/server.ts` | MCP initializeで公開するサーバー名とversionを保持し、1つの `McpServer` へ13ツールを登録する |
| `src/mcp/context.ts` | 認証情報、fetch、retry、signal、timeout、request IDをツールへ渡す |
| `src/mcp/tools/entries.ts` | エントリ5ツール、部分更新、公開予約条件、競合検出、自動アイキャッチ |
| `src/mcp/tools/pages.ts` | 固定ページ5ツール、部分更新、競合検出 |
| `src/mcp/tools/categories.ts` | カテゴリ一覧ツール |
| `src/mcp/tools/images.ts` | Fotolife画像取得・投稿の2ツール |
| `src/utils/request.ts` | AtomPubとFotolifeが共有する要求送信。retry・timeout付き送信、通信失敗と非2xx応答の `AtomPubError` 変換、上限付き本文読み取り |
| `src/atompub/client.ts` | はてなブログAtomPubのURL構築と各API呼び出し（送信は `src/utils/request.ts` を使う） |
| `src/atompub/xml.ts` | Atom/XMLと型付きモデルの相互変換 |
| `src/fotolife/client.ts` | FotolifeのGET/POST、各試行のWSSE生成（送信は `src/utils/request.ts` を使う） |
| `src/fotolife/xml.ts` | Fotolife XML、base64画像、記事用記法の変換 |
| `src/mcp/response.ts` | MCP成功結果、英語エラー（AIが読む文言は英語固定）、秘密を除いた構造化ログ |
| `src/utils/` | 認証生成、サイズ上限、ストリーム読み取り、retry、XML 1.0文字検証 |
