import { describe, expect, it } from "vitest";
import { listCategoriesHandler } from "../../src/mcp/tools/categories.js";
import { planToolContext } from "../helpers/fetch-plan.js";
import { readFixture } from "../helpers/fixtures.js";

describe("listCategoriesHandler", () => {
  it("/atom/category を取得し categories と fixed を返す", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("category-document.xml"), { status: 200 }),
    ]);
    const res = await listCategoriesHandler({ blog_id: "example_user.hatenablog.com" }, ctx);
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent?.categories).toEqual(expect.arrayContaining(["技術"]));
    expect(res.structuredContent?.fixed).toBe(false);
    expect(calls[0]?.url).toContain("/atom/category");
  });

  it("401はisError:trueで日本語メッセージ", async () => {
    const { ctx } = planToolContext([new Response("nope", { status: 401 })]);
    const res = await listCategoriesHandler({ blog_id: "example_user.hatenablog.com" }, ctx);
    expect(res.isError).toBe(true);
    expect(res.content[0]?.text).toContain("Authentication");
  });

  it("hatena_id override が URL パスに反映される", async () => {
    const { ctx, calls } = planToolContext([
      new Response(readFixture("category-document.xml"), { status: 200 }),
    ]);
    await listCategoriesHandler(
      { blog_id: "group.hatenablog.com", hatena_id: "another_user" },
      ctx,
    );
    expect(calls[0]?.url).toContain("/another_user/group.hatenablog.com/atom/category");
  });
});
