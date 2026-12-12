# hatena-blog-mcp

**English** | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português (Brasil)](./README.pt-BR.md)

[![npm version](https://img.shields.io/npm/v/@kagayoi/hatena-blog-mcp)](https://www.npmjs.com/package/@kagayoi/hatena-blog-mcp)

> [!IMPORTANT]
> Unofficial, independently maintained fork of [Keisuke69/hatena-blog-mcp](https://github.com/Keisuke69/hatena-blog-mcp) adding Fotolife support, update-conflict detection, size limits, and a local stdio runtime. Report fork issues [here](https://github.com/1llum1n4t1s/KG.hatena-blog-mcp/issues); see [CHANGELOG.md](./CHANGELOG.md).

A local MCP (Model Context Protocol) server for reading and writing the [Hatena Blog AtomPub API](https://developer.hatena.ne.jp/ja/documents/blog/apis/atom) and [Hatena Fotolife Atom API](https://developer.hatena.ne.jp/ja/documents/fotolife/apis/atom/). It runs locally over stdio on Node.js; no hosted endpoint is needed.

## Quick start

Requires Node.js 22+, your Hatena ID, and the API key from Hatena Blog → Settings → Advanced → AtomPub. Register the server in any stdio MCP client:

```jsonc
{
  "mcpServers": {
    "hatena-blog": {
      "command": "npx",
      "args": ["--yes", "@kagayoi/hatena-blog-mcp@latest"],
      "env": {
        "HATENA_ID": "your-hatena-id",
        "HATENA_API_KEY": "your-atompub-api-key"
      }
    }
  }
}
```

On Windows, use `npx.cmd` if `npx` is not found. Prefer secret storage over plain credentials in shared configuration files.

### Updates

`@latest` resolves npm's `latest` dist-tag at each launch; the MCP never updates itself. Pin an exact version for reproducibility, or switch an old pinned registration to `@latest` to follow releases.

## Authentication

`HATENA_ID` and `HATENA_API_KEY` are kept only in memory; nothing is persisted. `blog_id` is the blog domain (such as `example.hatenablog.com`); on group blogs, `hatena_id` overrides only the ID in the upstream URL.

## Tool reference

All blog tools take `blog_id` and an optional `hatena_id`.

| Tool | Required | Main options |
| --- | --- | --- |
| `list_entries` (7 per page) | — | `page`, `include_html` |
| `get_entry` | `entry_id` | `include_html` |
| `create_entry` | `title`, `content` | `content_type`, `eyecatch_image_url`, `categories`, `draft`, `preview`, `scheduled`, `updated`, `custom_url` |
| `update_entry` | `entry_id` | `title`, `content`, `eyecatch_image_url`, `categories`, `draft`, `preview`, `custom_url`, `touch_updated`, `expected_edited` |
| `delete_entry` | `entry_id` | — |
| `list_pages` (10 per page) | — | `page`, `include_html` |
| `get_page` | `page_id` | `include_html` |
| `create_page` | `title`, `content`, `custom_url` | `content_type`, `draft`, `preview`, `updated` |
| `update_page` | `page_id` | `title`, `content`, `draft`, `preview`, `custom_url`, `touch_updated`, `expected_edited` |
| `delete_page` | `page_id` | — |
| `list_categories` | — | — |

Fotolife tools (no `blog_id`): `get_image` (`image_id`) returns image metadata; `upload_image` (`title`, `content_type`, `data_base64`, optional `folder`, default `Hatena Blog`) returns the image URL and blog syntax. No image-list tool exists because the official feed omits the private “Hatena Blog” folder.

`update_entry` and `update_page` merge only supplied fields into the current item, preserving everything omitted (`categories: []` clears categories). A mismatched `expected_edited` aborts before PUT; the timestamp changes only with `touch_updated: true`. Scheduling a new entry requires `scheduled: true`, `draft: true`, and `updated`.

`eyecatch_image_url` (such as an `image_url` from `upload_image`) inserts a marked image block at the top of the body so Hatena Blog picks it as the eyecatch; supplying it again replaces the block. The official eyecatch field is not set.

## Limits and retries

XML responses are capped at 8 MiB, error bodies 16 KiB, entry bodies 4 MiB, decoded images 10 MiB, and categories at 100 × 256 characters. Each upstream attempt times out after 30 seconds. Only idempotent methods are retried, never POST. Cancellation propagates upstream, but sent writes cannot be undone.

## Development

```sh
git clone https://github.com/1llum1n4t1s/KG.hatena-blog-mcp.git
cd KG.hatena-blog-mcp
bun install --frozen-lockfile
bun run verify   # Biome, TypeScript, Vitest with coverage, stdio/E2E smoke checks
```

To run from source, `bun run build` and launch `node <absolute path>/dist/cli.js` with the same variables. Architecture: [DESIGN.md](./DESIGN.md).

## Security

Remove environment values before sharing a client configuration, and rotate a leaked key in Hatena Blog's AtomPub settings. Logs exclude credentials, upstream bodies, and exception messages.

## License

MIT © Keisuke Nishitani
