import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it } from "vitest";
import type { Page } from "../../src/atompub/types.js";
import {
  createPageHandler,
  deletePageHandler,
  getPageHandler,
  listPagesHandler,
  mergePage,
  pageView,
  registerPageTools,
  updatePageHandler,
} from "../../src/mcp/tools/pages.js";
import { planToolContext } from "../helpers/fetch-plan.js";
import { readFixture } from "../helpers/fixtures.js";

const basePage: Page = {
  id: "8000000000000000001",
  atomId: "tag:...",
  title: "About",
  authorName: "example_user",
  content: "# About",
  contentType: "text/x-markdown",
  control: { draft: false, preview: false },
  updated: "2026-02-01T09:00:00+09:00",
  published: "2026-02-01T09:00:00+09:00",
  edited: "2026-02-01T09:00:00+09:00",
  url: "https://example_user.hatenablog.com/about",
  customUrl: "about",
};

describe("mergePage", () => {
  it("a title-only patch keeps everything else from the existing page (DoD)", () => {
    expect(mergePage(basePage, { title: "改題" })).toEqual({
      title: "改題",
      content: "# About",
      contentType: "text/x-markdown",
      authorName: "example_user",
      control: { draft: false, preview: false },
    });
  });

  it("a content-only patch", () => {
    expect(mergePage(basePage, { content: "新本文" }).content).toEqual("新本文");
  });

  it("an empty content in the patch replaces the existing content", () => {
    expect(mergePage(basePage, { content: "" }).content).toEqual("");
  });

  it("draft=false and preview=false override existing true values", () => {
    const page: Page = { ...basePage, control: { draft: true, preview: true } };

    expect(mergePage(page, { draft: false, preview: false }).control).toEqual({
      draft: false,
      preview: false,
    });
  });

  it("draft=true leaves preview as it was", () => {
    expect(mergePage(basePage, { draft: true }).control).toEqual({ draft: true, preview: false });
  });

  it("touch_updated=true sends the current time as updated", () => {
    const before = Date.now();
    const payload = mergePage(basePage, { touchUpdated: true });
    const after = Date.now();
    const ts = Date.parse(payload.updated as string);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });

  it("touch_updated=false sends no updated", () => {
    expect(mergePage(basePage, { touchUpdated: false }).updated).toBeUndefined();
  });

  it("custom_url sends customUrl only when given", () => {
    expect(mergePage(basePage, { customUrl: "new-slug" }).customUrl).toEqual("new-slug");
  });

  it("content_type is always the existing one", () => {
    const page: Page = { ...basePage, contentType: "text/x-hatena-syntax" };

    expect(mergePage(page, { content: "body" }).contentType).toEqual("text/x-hatena-syntax");
  });

  it("an existing page without a content type sends none", () => {
    const page: Page = { ...basePage, contentType: undefined };

    expect("contentType" in mergePage(page, { title: "x" })).toBe(false);
  });

  it("an existing page without an author name sends none", () => {
    expect("authorName" in mergePage({ ...basePage, authorName: "" }, { title: "x" })).toBe(false);
  });
});

describe("pageView", () => {
  it("every optional field present", () => {
    const page: Page = { ...basePage, formattedContent: "<h1>About</h1>" };

    expect(pageView(page, true)).toEqual({
      id: "8000000000000000001",
      title: "About",
      author: "example_user",
      content: "# About",
      content_type: "text/x-markdown",
      draft: false,
      preview: false,
      updated: "2026-02-01T09:00:00+09:00",
      published: "2026-02-01T09:00:00+09:00",
      edited: "2026-02-01T09:00:00+09:00",
      url: "https://example_user.hatenablog.com/about",
      custom_url: "about",
      formatted_content: "<h1>About</h1>",
    });
  });

  it("no optional field", () => {
    const page: Page = {
      id: "1",
      atomId: "tag:x",
      title: "T",
      authorName: "me",
      content: "c",
      contentType: undefined,
      control: { draft: true, preview: false },
      updated: "2026-02-01T09:00:00+09:00",
    };

    expect(pageView(page, true)).toEqual({
      id: "1",
      title: "T",
      author: "me",
      content: "c",
      content_type: undefined,
      draft: true,
      preview: false,
      updated: "2026-02-01T09:00:00+09:00",
    });
  });

  it("include_html=false leaves formatted_content out", () => {
    const page: Page = { ...basePage, formattedContent: "<h1>About</h1>" };

    expect("formatted_content" in pageView(page, false)).toBe(false);
  });

  it("the internal fields are never exposed", () => {
    const view = pageView(basePage, true);

    expect(["atomId", "editUrl"].filter((key) => key in view)).toEqual([]);
  });
});

describe("listPagesHandler", () => {
  it("/atom/page を取得する", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-list.xml"), { status: 200 }),
    ]);
    const res = await listPagesHandler({ blog_id: "example_user.hatenablog.com" }, ctx);
    expect(res.isError).toBeUndefined();
    expect(calls[0]?.url).toContain("/atom/page");
  });

  it("the pages without a next page token", async () => {
    const { ctx } = planToolContext([new Response(readFixture("page-list.xml"), { status: 200 })]);

    const res = await listPagesHandler({ blog_id: "example_user.hatenablog.com" }, ctx);

    const content = res.structuredContent as {
      pages: Array<{ title: string }>;
      next_page: string | null;
    };
    expect({ titles: content.pages.map((p) => p.title), next: content.next_page }).toEqual({
      titles: ["About", "Contact"],
      next: null,
    });
  });

  it("a page token is sent as the page query", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-list.xml"), { status: 200 }),
    ]);

    await listPagesHandler({ blog_id: "example_user.hatenablog.com", page: "abc" }, ctx);

    expect(calls[0]?.url).toEqual(
      "https://blog.hatena.ne.jp/example_user/example_user.hatenablog.com/atom/page?page=abc",
    );
  });

  it("an upstream error", async () => {
    const { ctx } = planToolContext([new Response("missing", { status: 404 })]);

    const res = await listPagesHandler({ blog_id: "example_user.hatenablog.com" }, ctx);

    expect(res).toEqual({
      content: [{ type: "text", text: "The resource was not found (404)." }],
      isError: true,
    });
  });
});

describe("getPageHandler", () => {
  it("ページを1件取得する", async () => {
    const { ctx } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 200 }),
    ]);
    const res = await getPageHandler(
      { blog_id: "example_user.hatenablog.com", page_id: "8000000000000000001" },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent?.custom_url).toBe("about");
  });

  it("an upstream error", async () => {
    const { ctx } = planToolContext([new Response("missing", { status: 404 })]);

    const res = await getPageHandler({ blog_id: "example_user.hatenablog.com", page_id: "1" }, ctx);

    expect(res).toEqual({
      content: [{ type: "text", text: "The resource was not found (404)." }],
      isError: true,
    });
  });
});

describe("createPageHandler", () => {
  it("POSTで新規ページを作成する (custom_url 必須)", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 201 }),
    ]);
    const res = await createPageHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "新ページ",
        content: "body",
        updated: "2026-08-25T09:30:00+09:00",
        custom_url: "new-page",
      },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.body).toContain("<hatenablog:custom-url>new-page</hatenablog:custom-url>");
    expect(calls[0]?.body).toContain("<updated>2026-08-25T09:30:00+09:00</updated>");
    // ページには scheduled は無い
    expect(calls[0]?.body).not.toContain("<hatenablog:scheduled>");
  });

  it("draft and preview default to no", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 201 }),
    ]);

    await createPageHandler(
      { blog_id: "example_user.hatenablog.com", title: "t", content: "c", custom_url: "slug" },
      ctx,
    );

    expect(calls[0]?.body).toContain(
      "<app:draft>no</app:draft>\n    <app:preview>no</app:preview>",
    );
  });

  it("content_type, draft and preview are passed through", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 201 }),
    ]);

    await createPageHandler(
      {
        blog_id: "example_user.hatenablog.com",
        title: "t",
        content: "c",
        custom_url: "slug",
        content_type: "text/html",
        draft: true,
        preview: true,
      },
      ctx,
    );

    expect(calls[0]?.body).toContain('<content type="text/html">c</content>');
    expect(calls[0]?.body).toContain(
      "<app:draft>yes</app:draft>\n    <app:preview>yes</app:preview>",
    );
  });

  it("an upstream error", async () => {
    const { ctx, calls } = planToolContext([new Response("bad", { status: 400 })]);

    const res = await createPageHandler(
      { blog_id: "example_user.hatenablog.com", title: "t", content: "c", custom_url: "slug" },
      ctx,
    );

    expect(res).toEqual({
      content: [{ type: "text", text: "The request is invalid (400)." }],
      isError: true,
    });
    expect(calls).toHaveLength(1);
  });
});

describe("updatePageHandler", () => {
  it("GET→PUT で部分更新する (DoD)", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 200 }),
      new Response(readFixture("page-single.xml"), { status: 200 }),
    ]);
    const res = await updatePageHandler(
      {
        blog_id: "example_user.hatenablog.com",
        page_id: "8000000000000000001",
        title: "改題",
      },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(calls[0]?.method).toBe("GET");
    expect(calls[1]?.method).toBe("PUT");
    const body = calls[1]?.body ?? "";
    expect(body).toContain("<title>改題</title>");
    expect(body).not.toContain("<updated>");
    expect(body).not.toContain("custom-url");
    expect(body).not.toContain("<hatenablog:scheduled>");
  });

  it("expected_edited が現在値と異なる場合はPUTしない", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 200 }),
    ]);
    const res = await updatePageHandler(
      {
        blog_id: "example_user.hatenablog.com",
        page_id: "8000000000000000001",
        title: "競合する変更",
        expected_edited: "2026-02-01T08:00:00+09:00",
      },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("update conflict");
    expect(calls).toHaveLength(1);
  });

  it("expected_edited が現在値と一致する場合はPUTする", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 200 }),
      new Response(readFixture("page-single.xml"), { status: 200 }),
    ]);

    const res = await updatePageHandler(
      {
        blog_id: "example_user.hatenablog.com",
        page_id: "8000000000000000001",
        title: "競合なし",
        expected_edited: "2026-02-01T09:00:00+09:00",
      },
      ctx,
    );

    expect(res.isError).toBeUndefined();
    expect(calls.map((c) => c.method)).toEqual(["GET", "PUT"]);
  });

  it("every patch field reaches the PUT body", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("page-single.xml"), { status: 200 }),
      new Response(readFixture("page-single.xml"), { status: 200 }),
    ]);

    await updatePageHandler(
      {
        blog_id: "example_user.hatenablog.com",
        page_id: "8000000000000000001",
        title: "新題",
        content: "新本文",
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
    expect(body).toContain("<app:draft>yes</app:draft>\n    <app:preview>yes</app:preview>");
    expect(body).toContain("<hatenablog:custom-url>new-slug</hatenablog:custom-url>");
    expect(body).toMatch(/<updated>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z<\/updated>/);
  });

  it("the page cannot be fetched", async () => {
    const { ctx, calls } = planToolContext([new Response("missing", { status: 404 })]);

    const res = await updatePageHandler(
      { blog_id: "example_user.hatenablog.com", page_id: "1", title: "x" },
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
      new Response(readFixture("page-single.xml"), { status: 200 }),
      new Response("boom", { status: 500 }),
    ]);

    const res = await updatePageHandler(
      { blog_id: "example_user.hatenablog.com", page_id: "8000000000000000001", title: "x" },
      ctx,
    );

    expect(res).toEqual({
      content: [{ type: "text", text: "The Hatena API returned a server error (500)." }],
      isError: true,
    });
    expect(calls.map((c) => c.method)).toEqual(["GET", "PUT"]);
  });
});

describe("deletePageHandler", () => {
  it("DELETE を送信する", async () => {
    const { ctx, calls } = planToolContext([new Response(null, { status: 204 })]);
    const res = await deletePageHandler(
      { blog_id: "example_user.hatenablog.com", page_id: "8000000000000000001" },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(calls[0]?.method).toBe("DELETE");
  });

  it("an upstream error", async () => {
    const { ctx } = planToolContext([new Response("missing", { status: 404 })]);

    const res = await deletePageHandler(
      { blog_id: "example_user.hatenablog.com", page_id: "1" },
      ctx,
    );

    expect(res).toEqual({
      content: [{ type: "text", text: "The resource was not found (404)." }],
      isError: true,
    });
  });
});

describe("registerPageTools", () => {
  it("update_pageは空タイトルと空custom_urlを拒否し、空本文は許可する", () => {
    type StringSchema = { safeParse(value: unknown): { success: boolean } };
    type ToolDefinition = {
      inputSchema?: {
        title?: StringSchema;
        content?: StringSchema;
        custom_url?: StringSchema;
      };
    };
    const definitions = new Map<string, ToolDefinition>();
    const server = {
      registerTool(name: string, definition: ToolDefinition) {
        definitions.set(name, definition);
      },
    } as unknown as McpServer;

    registerPageTools(server, planToolContext([]).ctx);

    const updateSchema = definitions.get("update_page")?.inputSchema;
    expect(updateSchema?.title?.safeParse("").success).toBe(false);
    expect(updateSchema?.custom_url?.safeParse("").success).toBe(false);
    expect(updateSchema?.content?.safeParse("").success).toBe(true);
  });
});
