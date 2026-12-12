# retry・timeout・エラー

- 429、502、503、504とnetwork例外をretry対象とする。
- 自動retryはGET、PUT、DELETE、HEAD、OPTIONS、TRACEに限定する。POSTは重複作成を防ぐため再試行しない。
- `Retry-After` を優先し、通常は指数backoff、jitter、最大待機時間を適用する。
- 呼び出し元abortは即時伝播する。試行timeoutは冪等メソッドなら新しいtimeoutで再試行し、retry待機中は呼び出し元abortだけを監視する。
- 各ツール登録はSDKの要求単位signalと呼び出し元のcontext signalを合成し、共有contextを変更せず上流clientへ渡す。キャンセル後に新たなPUTを送らず、他の要求のsignalへ影響しない。送信済みの書き込みを取り消す保証はない。
- 上流network例外と、最終試行まで失敗したtimeoutは `AtomPubError` の `network_error` へ正規化する。
- 本文読込中の通信切断・timeoutも `network_error` とし、サイズ上限超過は `parse_error` のまま維持する。本文読込失敗による再試行は追加しない。
- FotolifeのGETは各試行で新しいWSSEヘッダを生成する。
- 非成功HTTPレスポンスはstatusに対応する `AtomPubError` へ変換し、MCP層で英語メッセージへ写像する。
