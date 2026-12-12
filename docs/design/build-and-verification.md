# buildと検証境界

npm公開用publish.ymlは、npm Trusted Publishingとprovenanceのcloud-hosted build要件に合わせ、install・検証・build・pack・公開をGitHub-hosted ubuntu-latest内で実行します。dependency-validationはmainへのpushとすべてのpull requestでGitHub-hosted ubuntu-latest上の `bun run verify` と `npm pack --dry-run` を実行します。保存公開tokenは使わず、OIDCと--provenanceを維持します。一回packした同じtarballのSHA-512と既存版のintegrityを確認し、作り直さず公開します。workflow filenameと手動再実行の条件を維持し、公開は main のコミットに付けた軽量タグ `vX.Y.Z` の push で起動します（タグ・厳密な形・軽量タグが実行 commit を指すこと・既定ブランチの祖先であること・`v<package.json の版>` との一致を検査します）。

`tsconfig.json` は開発時の型検査、`tsconfig.build.json` は `dist/` のJavaScriptと型宣言生成を定義する。`package.json` はCLI、library export、npm配布version、tarball内容、public accessを定義する。MCP initializeで公開するversionは `src/mcp/server.ts` の `SERVER_INFO.version` が保持し、同一リリースを表すためnpm配布versionと常に一致させる。

自動テストはNode上のVitestでclients、XML、MCP handlers、認証、stdio adapterを検証する。`scripts/smoke-stdio.mjs` はbuild済みCLIを実プロセスとして起動し、MCP initialize、13ツールの列挙、アイキャッチschemaを検証する。coverage要件と必須コマンドは [AGENTS.md](./AGENTS.md) を参照する。

`scripts/smoke-behavior.mjs` はSDK clientからMCPツール・上流clientまでを通すE2Eと、localhost HTTPによる本文障害の検証を行う。最大10 MiB画像、不正入力時のPOST抑止、POST非再試行、要求単位・context単位キャンセル、部分更新保持、本文通信失敗とサイズ超過の分類を確認する。`bun run verify` から実行し、`--report <path>` を指定すると環境と各結果をJSONに保存する。
