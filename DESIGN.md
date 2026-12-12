# System Design

この文書は、現在の実装から確認できる `hatena-blog-mcp` の設計正本である。作業規約と必須コマンドは [AGENTS.md](./AGENTS.md) を参照する。

## 目的と外部境界

はてなブログAtomPub APIとはてなフォトライフAtom APIを、Node.js上のローカルMCP stdioサーバーとして提供する。MCPクライアントから子プロセスとして起動され、標準入出力だけでMCPメッセージを交換する。

- MCPクライアント: npm CLIを子プロセスとして起動する。
- プロセス環境: `HATENA_ID` と `HATENA_API_KEY` を起動時に渡す。
- はてなブログAtomPub: エントリ、固定ページ、カテゴリを読み書きする。
- はてなフォトライフAtom: 画像メタデータの取得と画像投稿を行う。

公開HTTP endpoint、永続ストレージ、サーバー側セッション、キャッシュ、独自更新サービスは使わない。

## 主要コンポーネント

`src/cli.ts`（実行入口）→ `src/adapters/stdio/`（認証context生成とtransport接続）→ `src/mcp/server.ts`（13ツール登録）→ `src/mcp/tools/*`（ツールhandler）→ `src/atompub/`・`src/fotolife/`（上流client・XML変換）の層で構成する。モジュールごとの責務は [docs/design/components.md](docs/design/components.md) を参照する。

## データフロー

1. クライアントがCLIを起動し、環境変数で認証情報を渡す。
2. stdioアダプターが2値を検証し、Basic Authorizationをメモリ上で生成する。
3. 認証contextを閉じ込めた `McpServer` をプロセスごとに1つ生成し、stdioへ接続する。
4. ツールhandlerが `AtomPubClient` または `FotolifeClient` を呼ぶ（各試行30秒timeout）。
5. XMLを型付きモデルへ変換し、text contentとstructured contentを返す。
6. 失敗時は英語エラーをMCP結果にし、stderrへ秘密を含まない分類済みログだけを出す。標準出力へ診断ログを書かない。

## 認証と秘密情報

- AtomPubは起動時のBasic Authorization、Fotolifeはリクエストごとに生成するWSSEヘッダを使う。
- `hatena_id` ツール引数はグループブログ用URLのIDだけを上書きし、APIキーは起動時の値を使う。
- 認証情報を引数、永続ストレージ、MCP応答、ログへ出さない。エラーログは操作名、request ID、HTTP status、エラーカテゴリ、エラー型だけを含む。

## 不変条件の詳細

- XMLの解釈・生成とサイズ上限: [docs/design/atom-xml-boundary.md](docs/design/atom-xml-boundary.md)
- GET→merge→PUTによる部分更新の保持規則と競合検出: [docs/design/update-invariants.md](docs/design/update-invariants.md)
- retry対象、POST非再試行、キャンセル伝播、エラー分類: [docs/design/retry-and-errors.md](docs/design/retry-and-errors.md)
- build構成、npm公開workflow、version同期、テストとsmoke検証: [docs/design/build-and-verification.md](docs/design/build-and-verification.md)

## 採用済み設計判断とトレードオフ

- ローカルstdioだけを提供する。利用者はNode.jsと環境変数を用意する必要があるが、公開endpointの運用、共有認証面、外部ホスティングを排除できる。
- MCPサーバーをプロセスごとに生成する。別アカウントを使う場合はプロセスを分ける。
- 認証情報は環境変数で渡し、プロセス一覧へ露出しやすいコマンドライン引数を避ける。
- 更新は起動設定のnpm specへ委ねる。`@latest` は起動時更新、version固定は再現性を優先できる。
- ブログ更新はGET→merge→PUTとする。省略値を保持できるが、完全な楽観的排他にはならない。
- POSTは再試行しない。一時的なnetwork失敗では利用者が結果を確認して再実行する。
- Fotolifeの一覧ツールは提供しない。公式feedの制約に合わせ、取得と投稿に限定する。
- npm tarballはコンパイル済みJavaScript、型宣言、利用者向け文書に限定する。
