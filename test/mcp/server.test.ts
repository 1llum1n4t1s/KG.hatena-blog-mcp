import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createServer, SERVER_INFO } from "../../src/mcp/server.js";
import { planToolContext } from "../helpers/fetch-plan.js";

describe("createServer", () => {
  it("公開するツール名を tools/list で列挙する", async () => {
    const server = createServer(planToolContext([]).ctx);
    const client = new Client({ name: "test-client", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const { tools } = await client.listTools();
    await client.close();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "create_entry",
      "create_page",
      "delete_entry",
      "delete_page",
      "get_entry",
      "get_image",
      "get_page",
      "list_categories",
      "list_entries",
      "list_pages",
      "update_entry",
      "update_page",
      "upload_image",
    ]);
  });

  it("サーバ名を公開している", () => {
    expect(SERVER_INFO.name).toEqual("hatena-blog-mcp");
  });

  it("バージョンが package.json と一致する", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { version: string };

    expect(SERVER_INFO.version).toEqual(pkg.version);
  });
});
