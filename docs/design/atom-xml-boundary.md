# Atom/XML境界

- XMLパーサーはnamespace prefixを除いたlocal nameで処理し、任意のprefixと数値文字参照を受け入れる。
- エントリではedit link由来ID、Atom ID、title、content、updated、control/draftを必須とし、yes/no以外の制御値を拒否する。
- XML生成ではXML 1.0で禁止された文字を送信前に拒否し、テキストと属性を用途別にescapeする。
- はてなからのXMLレスポンスは8 MiB、エラーボディは16 KiBまで読み取る。
- 画像はデコード後10 MiB、記事本文は4 MiB、titleは1024文字、identifierは2048文字、カテゴリは100件かつ各256文字を上限とする。
