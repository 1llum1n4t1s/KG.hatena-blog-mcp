import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it } from "vitest";
import type { Entry } from "../../src/atompub/types.js";
import {
  applyAutoEyecatch,
  createEntryHandler,
  deleteEntryHandler,
  entryView,
  getEntryHandler,
  listEntriesHandler,
  mergeEntry,
  registerEntryTools,
  updateEntryHandler,
} from "../../src/mcp/tools/entries.js";
import { MAX_CONTENT_CHARS } from "../../src/utils/limits.js";
import { planToolContext } from "../helpers/fetch-plan.js";
import { readFixture } from "../helpers/fixtures.js";

const baseEntry: Entry = {
  id: "3000000000000000010",
  atomId: "tag:...",
  title: "元タイトル",
  authorName: "example_user",
  content: "元本文",
  contentType: "text/x-markdown",
  categories: ["技術"],
  control: { draft: false, preview: false, scheduled: false },
  updated: "2026-04-18T10:15:00+09:00",
  published: "2026-04-18T10:15:00+09:00",
  edited: "2026-04-18T10:15:00+09:00",
  url: "https://example_user.hatenablog.com/entry/2026/04/18/101500",
  customUrl: "oldslug",
};

describe("applyAutoEyecatch", () => {
  it("本文先頭に識別済みの画像ブロックを追加する", () => {
    const result = applyAutoEyecatch(
      "本文",
      "https://example.com/cover.png?width=1200&format=webp",
    );

    expect(result).toContain("<!-- hatena-blog-mcp:auto-eyecatch:start -->");
    expect(result).toContain('src="https://example.com/cover.png?width=1200&amp;format=webp"');
    expect(result.endsWith("本文")).toBe(true);
  });

  it("再指定時は以前追加した画像ブロックを置換する", () => {
    const first = applyAutoEyecatch("本文", "https://example.com/first.png");
    const second = applyAutoEyecatch(first, "https://example.com/second.png");

    expect(second).not.toContain("first.png");
    expect(second).toContain("second.png");
    expect(second.match(/hatena-blog-mcp:auto-eyecatch:start/g)).toHaveLength(1);
    expect(second.endsWith("本文")).toBe(true);
  });

  it("HTTP(S)以外と認証情報入りURLを拒否する", () => {
    expect(() => applyAutoEyecatch("本文", "data:image/png;base64,AAAA")).toThrow("http or https");
    expect(() => applyAutoEyecatch("本文", "https://user:secret@example.com/cover.png")).toThrow(
      "contains no credentials",
    );
  });

  it("画像ブロック追加後の本文上限を検証する", () => {
    expect(() =>
      applyAutoEyecatch("x".repeat(MAX_CONTENT_CHARS), "https://example.com/cover.png"),
    ).toThrow("character limit");
  });

  const BLOCK =
    '<!-- hatena-blog-mcp:auto-eyecatch:start -->\n<p><img src="https://example.com/cover.png" alt=""></p>\n<!-- hatena-blog-mcp:auto-eyecatch:end -->';

  it("the exact block placed before the body", () => {
    expect(applyAutoEyecatch("本文", "https://example.com/cover.png")).toEqual(`${BLOCK}\n\n本文`);
  });

  it("an empty body gets only the block", () => {
    expect(applyAutoEyecatch("", "https://example.com/cover.png")).toEqual(BLOCK);
  });

  it("applying the same URL twice is stable", () => {
    const once = applyAutoEyecatch("本文", "https://example.com/cover.png");

    expect(applyAutoEyecatch(once, "https://example.com/cover.png")).toEqual(once);
  });

  it("a prior block with CRLF line breaks is replaced", () => {
    const prior = `${BLOCK.replaceAll("\n", "\r\n")}\r\n\r\n本文`;

    expect(applyAutoEyecatch(prior, "https://example.com/cover.png")).toEqual(`${BLOCK}\n\n本文`);
  });

  it("a block that is not at the start of the body is kept", () => {
    const content = `前文\n${BLOCK}`;

    expect(applyAutoEyecatch(content, "https://example.com/cover.png")).toEqual(
      `${BLOCK}\n\n${content}`,
    );
  });

  it("an unparseable URL", () => {
    expect(() => applyAutoEyecatch("本文", "not a url")).toThrow(
      "eyecatch_image_url must be an http or https image URL that contains no credentials.",
    );
  });

  it("a non-HTTP scheme with a valid URL syntax", () => {
    expect(() => applyAutoEyecatch("本文", "ftp://example.com/cover.png")).toThrow(
      "eyecatch_image_url must be an http or https image URL that contains no credentials.",
    );
  });

  it("a URL with a username only", () => {
    expect(() => applyAutoEyecatch("本文", "https://user@example.com/cover.png")).toThrow(
      "contains no credentials",
    );
  });

  it("the URL is normalised before it is written", () => {
    expect(applyAutoEyecatch("", "HTTPS://Example.COM")).toContain('src="https://example.com/"');
  });

  it("a body that fills the limit exactly", () => {
    const content = "x".repeat(MAX_CONTENT_CHARS - BLOCK.length - 2);

    expect(applyAutoEyecatch(content, "https://example.com/cover.png").length).toEqual(
      MAX_CONTENT_CHARS,
    );
  });

  it("a body one character over the limit", () => {
    const content = "x".repeat(MAX_CONTENT_CHARS - BLOCK.length - 1);

    expect(() => applyAutoEyecatch(content, "https://example.com/cover.png")).toThrow(
      `Adding the automatic eyecatch image would push the content over the ${MAX_CONTENT_CHARS}-character limit. Shorten the content.`,
    );
  });
});

describe("mergeEntry", () => {
  it("categoriesのみを更新しても他のフィールドは既存値を保持する (DoD)", () => {
    const payload = mergeEntry(baseEntry, { categories: ["新カテゴリ"] });
    expect(payload.title).toBe("元タイトル");
    expect(payload.content).toBe("元本文");
    expect(payload.categories).toEqual(["新カテゴリ"]);
    expect(payload.contentType).toBe("text/x-markdown");
    expect(payload.control).toEqual({ draft: false, preview: false, scheduled: false });
    // updated は touch_updated=true のときだけ送る
    expect(payload.updated).toBeUndefined();
    // customUrl は patch で明示しない限り送らない (既存slugを保つため)
    expect(payload.customUrl).toBeUndefined();
  });

  it("content_typeは常に既存エントリの値を使う (patch側では指定できない)", () => {
    const entry: Entry = { ...baseEntry, contentType: "text/x-hatena-syntax" };
    const payload = mergeEntry(entry, { title: "改題" });
    expect(payload.contentType).toBe("text/x-hatena-syntax");
  });

  it("touch_updated=true のときだけ updated を現在時刻で送る", () => {
    const before = Date.now();
    const payload = mergeEntry(baseEntry, { touchUpdated: true });
    const after = Date.now();
    expect(payload.updated).toBeDefined();
    const ts = Date.parse(payload.updated as string);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });

  it("custom_url を明示したときのみ customUrl を送る", () => {
    const without = mergeEntry(baseEntry, {});
    expect(without.customUrl).toBeUndefined();
    const withSlug = mergeEntry(baseEntry, { customUrl: "newslug" });
    expect(withSlug.customUrl).toBe("newslug");
  });

  it("空配列のcategoriesで明示的にカテゴリを空にできる", () => {
    const payload = mergeEntry(baseEntry, { categories: [] });
    expect(payload.categories).toEqual([]);
  });

  it("draft/preview は既存値にマージされる", () => {
    const payload = mergeEntry(baseEntry, { draft: true });
    expect(payload.control?.draft).toBe(true);
    expect(payload.control?.preview).toBe(false);
    expect(payload.control?.scheduled).toBe(false);
  });

  it("GETにscheduledがない場合はfalseを補わず更新payloadでも省略する", () => {
    const { scheduled: _scheduled, ...control } = baseEntry.control;
    const payload = mergeEntry({ ...baseEntry, control }, { title: "改題" });

    expect(payload.control).toEqual({ draft: false, preview: false });
    expect(payload.control?.scheduled).toBeUndefined();
  });

  it("eyecatchImageUrl だけでも既存本文へ先頭画像を追加する", () => {
    const payload = mergeEntry(baseEntry, {
      eyecatchImageUrl: "https://example.com/cover.png",
    });

    expect(payload.content).toContain("hatena-blog-mcp:auto-eyecatch:start");
    expect(payload.content).toContain("https://example.com/cover.png");
    expect(payload.content).toContain("元本文");
  });

  it("a categories-only patch produces the full payload", () => {
    expect(mergeEntry(baseEntry, { categories: ["新カテゴリ"] })).toEqual({
      title: "元タイトル",
      content: "元本文",
      categories: ["新カテゴリ"],
      contentType: "text/x-markdown",
      authorName: "example_user",
      control: { draft: false, preview: false, scheduled: false },
    });
  });

  it("an empty content in the patch replaces the existing content", () => {
    expect(mergeEntry(baseEntry, { content: "" }).content).toEqual("");
  });

  it("draft=false and preview=false override existing true values", () => {
    const entry: Entry = {
      ...baseEntry,
      control: { draft: true, preview: true, scheduled: false },
    };

    expect(mergeEntry(entry, { draft: false, preview: false }).control).toEqual({
      draft: false,
      preview: false,
      scheduled: false,
    });
  });

  it("an existing scheduled=true is preserved", () => {
    const entry: Entry = {
      ...baseEntry,
      control: { draft: true, preview: false, scheduled: true },
    };

    expect(mergeEntry(entry, { title: "x" }).control?.scheduled).toEqual(true);
  });

  it("touch_updated=false sends no updated", () => {
    expect(mergeEntry(baseEntry, { touchUpdated: false }).updated).toBeUndefined();
  });

  it("an existing entry without a content type sends none", () => {
    const entry: Entry = { ...baseEntry, contentType: undefined };

    expect("contentType" in mergeEntry(entry, { title: "x" })).toBe(false);
  });

  it("an existing entry without an author name sends none", () => {
    expect("authorName" in mergeEntry({ ...baseEntry, authorName: "" }, { title: "x" })).toBe(
      false,
    );
  });

  it("an eyecatch URL is applied to the patched content, not the existing one", () => {
    const payload = mergeEntry(baseEntry, {
      content: "新本文",
      eyecatchImageUrl: "https://example.com/cover.png",
    });

    expect(payload.content).toEqual(applyAutoEyecatch("新本文", "https://example.com/cover.png"));
  });

  it("an invalid eyecatch URL is rejected", () => {
    expect(() => mergeEntry(baseEntry, { eyecatchImageUrl: "ftp://example.com/a.png" })).toThrow(
      "eyecatch_image_url must be an http or https image URL",
    );
  });
});

describe("entryView", () => {
  it("include_html=false のとき formatted_content を含めない", () => {
    const entry: Entry = { ...baseEntry, formattedContent: "<p>rendered</p>" };
    const view = entryView(entry, false);
    expect(view.formatted_content).toBeUndefined();
    expect(view.content).toBe("元本文");
  });

  it("include_html=true のとき formatted_content を含める", () => {
    const entry: Entry = { ...baseEntry, formattedContent: "<p>rendered</p>" };
    const view = entryView(entry, true);
    expect(view.formatted_content).toBe("<p>rendered</p>");
  });

  it("atomIdやeditUrlはビューに含まれない (内部フィールド)", () => {
    const view = entryView(baseEntry, false);
    expect(view.atomId).toBeUndefined();
    expect(view.editUrl).toBeUndefined();
  });

  it("every optional field present", () => {
    const entry: Entry = { ...baseEntry, formattedContent: "<p>rendered</p>" };

    expect(entryView(entry, true)).toEqual({
      id: "3000000000000000010",
      title: "元タイトル",
      author: "example_user",
      content: "元本文",
      content_type: "text/x-markdown",
      categories: ["技術"],
      draft: false,
      preview: false,
      scheduled: false,
      updated: "2026-04-18T10:15:00+09:00",
      published: "2026-04-18T10:15:00+09:00",
      edited: "2026-04-18T10:15:00+09:00",
      url: "https://example_user.hatenablog.com/entry/2026/04/18/101500",
      custom_url: "oldslug",
      formatted_content: "<p>rendered</p>",
    });
  });

  it("no optional field", () => {
    const entry: Entry = {
      id: "1",
      atomId: "tag:x",
      title: "T",
      authorName: "me",
      content: "c",
      contentType: undefined,
      categories: [],
      control: { draft: true, preview: false },
      updated: "2026-04-18T10:15:00+09:00",
    };

    expect(entryView(entry, true)).toEqual({
      id: "1",
      title: "T",
      author: "me",
      content: "c",
      content_type: undefined,
      categories: [],
      draft: true,
      preview: false,
      updated: "2026-04-18T10:15:00+09:00",
    });
  });
});

describe("listEntriesHandler", () => {
  it("ブログIDでURLを組み立てフィードを返す", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-list.xml"), { status: 200 }),
    ]);
    const res = await listEntriesHandler({ blog_id: "example_user.hatenablog.com" }, ctx);
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent?.entries).toBeDefined();
    expect(calls[0]?.url).toContain("/atom/entry");
  });

  it("page トークンを渡すとクエリに付与される", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-list.xml"), { status: 200 }),
    ]);
    await listEntriesHandler({ blog_id: "example_user.hatenablog.com", page: "1377584217" }, ctx);
    expect(calls[0]?.url).toContain("?page=1377584217");
  });

  it("AtomPubエラーは isError:true で日本語メッセージを返す", async () => {
    const { ctx } = planToolContext([new Response("nope", { status: 401 })]);
    const res = await listEntriesHandler({ blog_id: "example_user.hatenablog.com" }, ctx);
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("Authentication");
  });
});

describe("getEntryHandler", () => {
  it("エントリを1件取得する", async () => {
    const { ctx } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    const res = await getEntryHandler(
      { blog_id: "example_user.hatenablog.com", entry_id: "3000000000000000010" },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent?.id).toBe("3000000000000000010");
  });

  it("取得エラーをisErrorへ変換する", async () => {
    const { ctx } = planToolContext([new Response("missing", { status: 404 })]);
    const res = await getEntryHandler(
      { blog_id: "example_user.hatenablog.com", entry_id: "missing" },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("not found");
  });
});

describe("createEntryHandler", () => {
  it("scheduled=true かつ updated 未指定はエラー", async () => {
    const { ctx } = planToolContext([]);
    const res = await createEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "x",
        content: "y",
        scheduled: true,
      },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("updated");
  });

  it("scheduled=true は updated があっても draft=true でなければ拒否する", async () => {
    const { ctx } = planToolContext([]);
    const res = await createEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "x",
        content: "y",
        scheduled: true,
        updated: "2026-08-25T09:00:00+09:00",
      },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("draft=true");
  });

  it("POSTで新規投稿しエントリを返す", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 201 }),
    ]);
    const res = await createEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "新規",
        content: "body",
        content_type: "text/x-markdown",
        categories: ["技術"],
      },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.body).toContain("<title>新規</title>");
    expect(calls[0]?.body).not.toContain("hatena-blog-mcp:auto-eyecatch");
  });

  it("eyecatch_image_url 指定時だけ本文先頭画像をPOSTする", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 201 }),
    ]);
    const res = await createEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "自動アイキャッチ付き",
        content: "body",
        eyecatch_image_url: "https://example.com/cover.png",
      },
      ctx,
    );

    expect(res.isError).toBeUndefined();
    expect(calls[0]?.body).toContain("hatena-blog-mcp:auto-eyecatch:start");
    expect(calls[0]?.body).toContain("https://example.com/cover.png");
  });

  it("a scheduled entry with draft=true and updated is accepted", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 201 }),
    ]);

    const res = await createEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "x",
        content: "y",
        scheduled: true,
        draft: true,
        updated: "2026-08-25T09:00:00+09:00",
      },
      ctx,
    );

    expect(res.isError).toBeUndefined();
    expect(calls[0]?.body).toContain(
      "<app:draft>yes</app:draft>\n    <app:preview>no</app:preview>\n    <hatenablog:scheduled>yes</hatenablog:scheduled>",
    );
  });

  it("a rejected scheduled entry sends no request", async () => {
    const { ctx, calls } = planToolContext([]);

    await createEntryHandler(
      { blog_id: "example_user.hatenablog.com", title: "x", content: "y", scheduled: true },
      ctx,
    );

    expect(calls).toEqual([]);
  });

  it("draft, preview and scheduled default to no", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 201 }),
    ]);

    await createEntryHandler(
      { blog_id: "example_user.hatenablog.com", title: "x", content: "y" },
      ctx,
    );

    expect(calls[0]?.body).toContain(
      "<app:draft>no</app:draft>\n    <app:preview>no</app:preview>\n    <hatenablog:scheduled>no</hatenablog:scheduled>",
    );
  });

  it("updated, custom_url and content_type are passed through", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 201 }),
    ]);

    await createEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "x",
        content: "y",
        content_type: "text/html",
        updated: "2026-08-25T09:00:00+09:00",
        custom_url: "my-slug",
      },
      ctx,
    );

    const body = calls[0]?.body ?? "";
    expect(body).toContain('<content type="text/html">y</content>');
    expect(body).toContain("<updated>2026-08-25T09:00:00+09:00</updated>");
    expect(body).toContain("<hatenablog:custom-url>my-slug</hatenablog:custom-url>");
  });

  it("an invalid eyecatch URL sends no request", async () => {
    const { ctx, calls } = planToolContext([]);

    const res = await createEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "x",
        content: "y",
        eyecatch_image_url: "ftp://example.com/a.png",
      },
      ctx,
    );

    expect(res).toEqual({
      content: [
        {
          type: "text",
          text: "eyecatch_image_url must be an http or https image URL that contains no credentials.",
        },
      ],
      isError: true,
    });
    expect(calls).toEqual([]);
  });

  it("an upstream error", async () => {
    const { ctx } = planToolContext([new Response("bad", { status: 400 })]);

    const res = await createEntryHandler(
      { blog_id: "example_user.hatenablog.com", title: "x", content: "y" },
      ctx,
    );

    expect(res).toEqual({
      content: [{ type: "text", text: "The request is invalid (400)." }],
      isError: true,
    });
  });
});

describe("updateEntryHandler", () => {
  it("GET→PUT で部分更新する (DoD)", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    const res = await updateEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        entry_id: "3000000000000000010",
        categories: ["新カテゴリ"],
      },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(calls[0]?.method).toBe("GET");
    expect(calls[1]?.method).toBe("PUT");
    const body = calls[1]?.body ?? "";
    // 送信XMLは既存タイトル・本文を保持しつつカテゴリのみ変わる
    expect(body).toContain("<title>MCPサーバーをCloudflare Workersで書く</title>");
    expect(body).toContain('<category term="新カテゴリ" />');
    expect(body).not.toContain('<category term="技術" />');
    // 部分更新は updated を送らない
    expect(body).not.toContain("<updated>");
    // content_type は既存値を保持
    expect(body).toContain('type="text/x-markdown"');
    expect(body).not.toContain("hatena-blog-mcp:auto-eyecatch");
  });

  it("eyecatch_image_url だけを指定して既存本文へ先頭画像を追加する", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    const res = await updateEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        entry_id: "3000000000000000010",
        eyecatch_image_url: "https://example.com/updated-cover.png",
      },
      ctx,
    );

    expect(res.isError).toBeUndefined();
    const body = calls[1]?.body ?? "";
    expect(body).toContain("hatena-blog-mcp:auto-eyecatch:start");
    expect(body).toContain("https://example.com/updated-cover.png");
    expect(body).toContain("Cloudflare Workers");
    expect(body).toContain('type="text/x-markdown"');
  });

  it("touch_updated=true のときのみ updated を送る", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    await updateEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        entry_id: "3000000000000000010",
        title: "新タイトル",
        touch_updated: true,
      },
      ctx,
    );
    expect(calls[1]?.body).toContain("<updated>");
  });

  it("expected_edited が現在値と異なる場合はPUTせず競合エラーを返す", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    const res = await updateEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        entry_id: "3000000000000000010",
        title: "競合する変更",
        expected_edited: "2026-04-18T09:00:00+09:00",
      },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("update conflict");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe("GET");
  });

  it("expected_edited が現在値と一致する場合はPUTする", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    const res = await updateEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        entry_id: "3000000000000000010",
        title: "競合なし",
        expected_edited: "2026-04-18T10:15:00+09:00",
      },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(calls[1]?.method).toBe("PUT");
  });

  it("every patch field reaches the PUT body", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);

    await updateEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        entry_id: "3000000000000000010",
        title: "新題",
        content: "新本文",
        categories: [],
        draft: true,
        preview: true,
        custom_url: "new-slug",
        touch_updated: true,
      },
      ctx,
    );

    const body = calls[1]?.body ?? "";
    expect(body).toContain("<title>新題</title>");
    expect(body).toContain('<content type="text/x-markdown">新本文</content>');
    expect(body).not.toContain("<category ");
    expect(body).toContain(
      "<app:draft>yes</app:draft>\n    <app:preview>yes</app:preview>\n    <hatenablog:scheduled>no</hatenablog:scheduled>",
    );
    expect(body).toContain("<hatenablog:custom-url>new-slug</hatenablog:custom-url>");
    expect(body).toMatch(/<updated>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z<\/updated>/);
  });

  it("the entry cannot be fetched", async () => {
    const { ctx, calls } = planToolContext([new Response("missing", { status: 404 })]);

    const res = await updateEntryHandler(
      { blog_id: "example_user.hatenablog.com", entry_id: "1", title: "x" },
      ctx,
    );

    expect(res).toEqual({
      content: [{ type: "text", text: "The resource was not found (404)." }],
      isError: true,
    });
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
  });

  it("the PUT is rejected", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response("boom", { status: 500 }),
    ]);

    const res = await updateEntryHandler(
      { blog_id: "example_user.hatenablog.com", entry_id: "3000000000000000010", title: "x" },
      ctx,
    );

    expect(res).toEqual({
      content: [{ type: "text", text: "The Hatena API returned a server error (500)." }],
      isError: true,
    });
    expect(calls.map((c) => c.method)).toEqual(["GET", "PUT"]);
  });

  it("an invalid eyecatch URL stops before the PUT", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);

    const res = await updateEntryHandler(
      {
        blog_id: "example_user.hatenablog.com",
        entry_id: "3000000000000000010",
        eyecatch_image_url: "ftp://example.com/a.png",
      },
      ctx,
    );

    expect(res.isError).toBe(true);
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
  });
});

describe("deleteEntryHandler", () => {
  it("DELETE を送信し ok:true を返す", async () => {
    const { ctx, calls } = planToolContext([new Response(null, { status: 204 })]);
    const res = await deleteEntryHandler(
      { blog_id: "example_user.hatenablog.com", entry_id: "3000000000000000010" },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent?.ok).toBe(true);
    expect(calls[0]?.method).toBe("DELETE");
  });

  it("an upstream error", async () => {
    const { ctx } = planToolContext([new Response("missing", { status: 404 })]);

    const res = await deleteEntryHandler(
      { blog_id: "example_user.hatenablog.com", entry_id: "1" },
      ctx,
    );

    expect(res).toEqual({
      content: [{ type: "text", text: "The resource was not found (404)." }],
      isError: true,
    });
  });
});

describe("registerEntryTools", () => {
  it("登録した5ツールのコールバックを各ハンドラへ接続する", async () => {
    type ToolCallback = (args: Record<string, unknown>) => Promise<unknown>;
    type StringSchema = { safeParse(value: unknown): { success: boolean } };
    type ToolDefinition = {
      inputSchema?: {
        title?: StringSchema;
        content?: StringSchema;
        custom_url?: StringSchema;
        eyecatch_image_url?: StringSchema;
      };
    };
    const callbacks = new Map<string, ToolCallback>();
    const definitions = new Map<string, ToolDefinition>();
    const server = {
      registerTool(name: string, definition: ToolDefinition, callback: ToolCallback) {
        definitions.set(name, definition);
        callbacks.set(name, callback);
      },
    } as unknown as McpServer;
    const { ctx, calls } = planToolContext([
      new Response(readFixture("entry-list.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 201 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(readFixture("entry-single.xml"), { status: 200 }),
      new Response(null, { status: 204 }),
    ]);

    registerEntryTools(server, ctx);

    expect([...callbacks.keys()]).toEqual([
      "list_entries",
      "get_entry",
      "create_entry",
      "update_entry",
      "delete_entry",
    ]);
    const eyecatchSchema = definitions.get("create_entry")?.inputSchema?.eyecatch_image_url;
    expect(eyecatchSchema?.safeParse("https://example.com/cover.png").success).toBe(true);
    expect(eyecatchSchema?.safeParse("not-a-url").success).toBe(false);
    const createSchema = definitions.get("create_entry")?.inputSchema;
    expect(createSchema?.custom_url?.safeParse("").success).toBe(false);
    const updateSchema = definitions.get("update_entry")?.inputSchema;
    expect(updateSchema?.title?.safeParse("").success).toBe(false);
    expect(updateSchema?.custom_url?.safeParse("").success).toBe(false);
    expect(updateSchema?.content?.safeParse("").success).toBe(true);
    await callbacks.get("list_entries")?.({ blog_id: "example_user.hatenablog.com" });
    await callbacks.get("get_entry")?.({
      blog_id: "example_user.hatenablog.com",
      entry_id: "3000000000000000010",
    });
    await callbacks.get("create_entry")?.({
      blog_id: "example_user.hatenablog.com",
      title: "登録経路テスト",
      content: "本文",
    });
    await callbacks.get("update_entry")?.({
      blog_id: "example_user.hatenablog.com",
      entry_id: "3000000000000000010",
      title: "更新経路テスト",
    });
    await callbacks.get("delete_entry")?.({
      blog_id: "example_user.hatenablog.com",
      entry_id: "3000000000000000010",
    });

    expect(calls.map(({ method }) => method)).toEqual([
      "GET",
      "GET",
      "POST",
      "GET",
      "PUT",
      "DELETE",
    ]);
  });
});
