import { describe, expect, it } from "vitest";
import { getImageHandler, uploadImageHandler } from "../../src/mcp/tools/images.js";
import { planToolContext } from "../helpers/fetch-plan.js";
import { readFixture } from "../helpers/fixtures.js";

const entryXml = readFixture("fotolife-entry.xml");

describe("Fotolife MCP tools", () => {
  it("get_imageはblog_syntaxを返す", async () => {
    const result = await getImageHandler(
      { image_id: "20260824010101p" },
      planToolContext([new Response(entryXml, { status: 200 })]).ctx,
    );
    expect(result.structuredContent?.blog_syntax).toBe("[f:id:example_user:20260824010101p:plain]");
  });

  it("upload_imageは投稿結果を返す", async () => {
    const result = await uploadImageHandler(
      { title: "Sample", content_type: "image/png", data_base64: "aGVsbG8=" },
      planToolContext([new Response(entryXml, { status: 201 })]).ctx,
    );
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent?.image_url).toContain("20260824010101.png");
  });
});
