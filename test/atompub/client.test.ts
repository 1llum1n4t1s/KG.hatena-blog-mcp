import { describe, expect, it } from "vitest";
import { AtomPubClient } from "../../src/atompub/client.js";
import { CREDENTIALS, planFetch } from "../helpers/fetch-plan.js";
import { readFixture } from "../helpers/fixtures.js";

const blogId = "example_user.hatenablog.com";

function makeClient(plan: Array<Response | Error>) {
  const spy = planFetch(plan);
  const client = new AtomPubClient({
    credentials: CREDENTIALS,
    blogId,
    fetchImpl: spy.fetchImpl,
    retry: { maxRetries: 0, baseDelayMs: 0 },
  });
  return { client, ...spy };
}

describe("AtomPubClient — entries", () => {
  it("GET list_entries sends Authorization header to the right URL", async () => {
    const { client, calls } = makeClient([
      new Response(readFixture("entry-list.xml"), { status: 200 }),
    ]);
    const feed = await client.listEntries();
    expect(feed.entries).toHaveLength(3);
    expect(calls[0]?.url).toBe(
      "https://blog.hatena.ne.jp/example_user/example_user.hatenablog.com/atom/entry",
    );
    expect(calls[0]?.method).toBe("GET");
    expect(calls[0]?.headers.authorization).toBe(CREDENTIALS.authHeader);
  });

  it("GET get_entry hits the member URL", async () => {
    const { client, calls } = makeClient([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    const entry = await client.getEntry("3000000000000000010");
    expect(entry.id).toBe("3000000000000000010");
    expect(calls[0]?.url).toBe(
      "https://blog.hatena.ne.jp/example_user/example_user.hatenablog.com/atom/entry/3000000000000000010",
    );
  });

  it("POST create_entry sends XML with Content-Type and full control block", async () => {
    const { client, calls } = makeClient([
      new Response(readFixture("entry-single.xml"), { status: 201 }),
    ]);
    await client.createEntry({
      title: "new",
      content: "body",
      contentType: "text/x-markdown",
      categories: ["技術"],
    });
    const [call] = calls;
    expect(call?.method).toBe("POST");
    expect(call?.headers["content-type"]).toContain("application/xml");
    expect(call?.body).toContain("<title>new</title>");
    // creating mode emits a full control block with all three booleans.
    expect(call?.body).toContain("<hatenablog:scheduled>no</hatenablog:scheduled>");
  });

  it("PUT update_entry sends a partial-update body (no scheduled, no updated)", async () => {
    const { client, calls } = makeClient([
      new Response(readFixture("entry-single.xml"), { status: 200 }),
    ]);
    await client.updateEntry("3000000000000000010", {
      categories: ["新カテゴリ"],
    });
    const [call] = calls;
    expect(call?.method).toBe("PUT");
    expect(call?.body).toContain('<category term="新カテゴリ" />');
    // partial update must NOT emit fields we didn't set — this is the whole
    // point of the "update" vs "create" distinction.
    expect(call?.body).not.toContain("<updated>");
    expect(call?.body).not.toContain("<hatenablog:scheduled>");
    expect(call?.body).not.toContain("<title>");
    expect(call?.body).not.toContain("custom-url");
  });

  it("DELETE delete_entry issues DELETE and returns void", async () => {
    const { client, calls } = makeClient([new Response(null, { status: 204 })]);
    await expect(client.deleteEntry("3000000000000000010")).resolves.toBeUndefined();
    expect(calls[0]?.method).toBe("DELETE");
  });

  it("DELETE closes a successful response body", async () => {
    let cancelled = false;
    const body = new ReadableStream({
      cancel() {
        cancelled = true;
      },
    });
    const { client } = makeClient([new Response(body, { status: 200 })]);
    await client.deleteEntry("3000000000000000010");
    expect(cancelled).toBe(true);
  });

  it("DELETE still succeeds when closing the body fails", async () => {
    const body = new ReadableStream({
      cancel() {
        throw new Error("cancel failed");
      },
    });
    const { client } = makeClient([new Response(body, { status: 200 })]);
    await expect(client.deletePage("3000000000000000010")).resolves.toBeUndefined();
  });
});

describe("AtomPubClient — pages", () => {
  it("GET list_pages uses the /atom/page collection", async () => {
    const { client, calls } = makeClient([
      new Response(readFixture("page-list.xml"), { status: 200 }),
    ]);
    const feed = await client.listPages();
    expect(feed.pages).toHaveLength(2);
    expect(calls[0]?.url).toContain("/atom/page");
  });

  it("GET get_page parses a page member document", async () => {
    const { client } = makeClient([new Response(readFixture("page-single.xml"), { status: 200 })]);
    const page = await client.getPage("8000000000000000001");
    expect(page.title).toBe("About");
    expect(page.customUrl).toBe("about");
  });

  it("PUT update_page sends XML without hatenablog:scheduled", async () => {
    const { client, calls } = makeClient([
      new Response(readFixture("page-single.xml"), { status: 200 }),
    ]);
    await client.updatePage("8000000000000000001", { title: "改題" });
    expect(calls[0]?.body).not.toContain("<hatenablog:scheduled>");
    expect(calls[0]?.body).toContain("<title>改題</title>");
  });
});

describe("AtomPubClient — categories", () => {
  it("parses category document", async () => {
    const { client, calls } = makeClient([
      new Response(readFixture("category-document.xml"), { status: 200 }),
    ]);
    const cats = await client.listCategories();
    expect(cats.categories).toContain("技術");
    expect(cats.fixed).toBe(false);
    expect(calls[0]?.url).toContain("/atom/category");
  });
});

describe("AtomPubClient — error mapping", () => {
  it("GETの試行timeout後は新しいsignalで再試行する", async () => {
    let calls = 0;
    const signals: AbortSignal[] = [];
    const client = new AtomPubClient({
      credentials: CREDENTIALS,
      blogId,
      requestTimeoutMs: 1,
      retry: {
        maxRetries: 1,
        baseDelayMs: 0,
        sleep: async () => {},
      },
      fetchImpl: async (_input, init) => {
        calls += 1;
        const signal = init?.signal;
        if (!signal) throw new Error("attempt signal is missing");
        signals.push(signal);
        if (calls === 1) {
          return new Promise<Response>((_resolve, reject) => {
            const onAbort = () => reject(signal.reason);
            if (signal.aborted) onAbort();
            else signal.addEventListener("abort", onAbort, { once: true });
          });
        }
        return new Response(readFixture("entry-list.xml"), { status: 200 });
      },
    });
    const result = await client.listEntries();
    expect(result.entries.length).toBeGreaterThan(0);
    expect(calls).toBe(2);
    expect(signals[0]).not.toBe(signals[1]);
  });

  it("401 maps to AtomPubError(code=unauthorized)", async () => {
    const { client } = makeClient([new Response("nope", { status: 401 })]);
    await expect(client.getEntry("1")).rejects.toMatchObject({
      name: "AtomPubError",
      status: 401,
      code: "unauthorized",
    });
  });

  it("404 maps to not_found", async () => {
    const { client } = makeClient([new Response("missing", { status: 404 })]);
    await expect(client.getEntry("missing")).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
  });

  it("403 maps to forbidden", async () => {
    const { client } = makeClient([new Response("no", { status: 403 })]);
    await expect(client.getEntry("1")).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
      message: "Hatena AtomPub forbade the request (403)",
    });
  });

  it("429 maps to rate_limited once retries are exhausted", async () => {
    const { client, calls } = makeClient([new Response("slow down", { status: 429 })]);
    await expect(client.getEntry("1")).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
    });
    expect(calls).toHaveLength(1);
  });

  it("500 maps to server_error without retrying", async () => {
    const { client, calls } = makeClient([new Response("boom", { status: 500 })]);
    // 500 is NOT in the retry set (we only retry 429/502/503/504), so a single
    // call surfaces immediately.
    await expect(client.getEntry("x")).rejects.toMatchObject({
      name: "AtomPubError",
      status: 500,
      code: "server_error",
      bodySnippet: "boom",
    });
    expect(calls).toHaveLength(1);
  });

  it("an aborted read of an error body maps to network_error", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new DOMException("aborted", "AbortError"));
      },
    });
    const { client } = makeClient([new Response(body, { status: 500 })]);

    await expect(client.getEntry("x")).rejects.toMatchObject({
      status: 0,
      code: "network_error",
    });
  });

  it("a rejected fetch maps to network_error with status 0", async () => {
    const { client } = makeClient([new Error("socket hang up")]);
    await expect(client.getEntry("x")).rejects.toMatchObject({
      status: 0,
      code: "network_error",
    });
  });

  it("400 maps to bad_request", async () => {
    const { client } = makeClient([new Response("nope", { status: 400 })]);
    await expect(client.createEntry({ title: "x" })).rejects.toMatchObject({
      status: 400,
      code: "bad_request",
    });
  });

  it("URL-encodes the hatenaId and blogId path segments", async () => {
    const { fetchImpl, calls } = planFetch([
      new Response(readFixture("entry-list.xml"), { status: 200 }),
    ]);
    const client = new AtomPubClient({
      credentials: { authHeader: "Basic x", hatenaId: "user with space" },
      blogId: "blog/weird",
      fetchImpl,
      retry: { maxRetries: 0 },
    });
    await client.listEntries();
    expect(calls[0]?.url).toContain("/user%20with%20space/blog%2Fweird/atom/entry");
  });
});
