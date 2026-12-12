import { describe, expect, it } from "vitest";
import {
  MAX_ERROR_RESPONSE_BYTES,
  ResponseBodyTooLargeError,
  readBytesWithLimit,
  readErrorText,
  readTextWithLimit,
} from "../../src/utils/body.js";

const streamOf = (...chunks: number[][]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    },
  });

describe("ResponseBodyTooLargeError", () => {
  it("a known actual size", () => {
    const error = new ResponseBodyTooLargeError(10, 100);

    expect({
      message: error.message,
      maxBytes: error.maxBytes,
      actualBytes: error.actualBytes,
    }).toEqual({
      message: "Response body is 100 bytes (limit: 10)",
      maxBytes: 10,
      actualBytes: 100,
    });
  });

  it("an unknown actual size", () => {
    expect(new ResponseBodyTooLargeError(10).message).toEqual("Response body exceeded 10 bytes");
  });
});

describe("readBytesWithLimit", () => {
  it("no body", async () => {
    await expect(readBytesWithLimit(null, 10)).resolves.toEqual(new Uint8Array());
  });

  it("an empty stream", async () => {
    await expect(readBytesWithLimit(streamOf(), 10)).resolves.toEqual(new Uint8Array());
  });

  it("several chunks that fit", async () => {
    await expect(readBytesWithLimit(streamOf([1, 2], [3], [4, 5]), 5)).resolves.toEqual(
      new Uint8Array([1, 2, 3, 4, 5]),
    );
  });

  it("a body exactly at the limit", async () => {
    await expect(readBytesWithLimit(streamOf([1, 2, 3]), 3)).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it("a body one byte over the limit", async () => {
    await expect(readBytesWithLimit(streamOf([1, 2], [3, 4]), 3)).rejects.toEqual(
      new ResponseBodyTooLargeError(3, 4),
    );
  });

  it("a stream is cancelled once the limit is exceeded", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(4));
      },
      cancel() {
        cancelled = true;
      },
    });

    await expect(readBytesWithLimit(body, 10)).rejects.toBeInstanceOf(ResponseBodyTooLargeError);
    expect(cancelled).toBe(true);
  });
});

describe("readTextWithLimit", () => {
  it("a multi-byte UTF-8 body", async () => {
    await expect(readTextWithLimit(new Response("日本語"), 9)).resolves.toEqual("日本語");
  });

  it("a Content-Length over the limit is rejected before the body is read", async () => {
    const response = new Response("small", { headers: { "Content-Length": "100" } });

    await expect(readTextWithLimit(response, 10)).rejects.toEqual(
      new ResponseBodyTooLargeError(10, 100),
    );
  });

  it("a Content-Length exactly at the limit", async () => {
    const response = new Response("12345", { headers: { "Content-Length": "5" } });

    await expect(readTextWithLimit(response, 5)).resolves.toEqual("12345");
  });

  it("a chunked body that grows past the limit", async () => {
    const response = new Response(streamOf([1, 2, 3], [4, 5, 6]));

    await expect(readTextWithLimit(response, 5)).rejects.toEqual(
      new ResponseBodyTooLargeError(5, 6),
    );
  });

  it("a Content-Length that is not a number falls back to counting the body", async () => {
    const response = new Response("123456", { headers: { "Content-Length": "abc" } });

    await expect(readTextWithLimit(response, 5)).rejects.toEqual(
      new ResponseBodyTooLargeError(5, 6),
    );
  });

  it("a Content-Length that understates the body", async () => {
    const response = new Response("123456", { headers: { "Content-Length": "1" } });

    await expect(readTextWithLimit(response, 5)).rejects.toEqual(
      new ResponseBodyTooLargeError(5, 6),
    );
  });
});

describe("readErrorText", () => {
  it("a small error body", async () => {
    await expect(readErrorText(new Response("bad request"))).resolves.toEqual("bad request");
  });

  describe("a read that is aborted", () => {
    const failingResponse = (error: Error) =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(error);
          },
        }),
      );
    const withCode = (code: string) => Object.assign(new Error("aborted"), { code });

    it.each([
      ["AbortError", new DOMException("aborted", "AbortError")],
      ["TimeoutError", new DOMException("timed out", "TimeoutError")],
      ["ABORT_ERR", withCode("ABORT_ERR")],
    ])("%s is rethrown", async (_name, error) => {
      await expect(readErrorText(failingResponse(error))).rejects.toBe(error);
    });
  });

  it("any other read failure is dropped", async () => {
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new Error("socket closed"));
        },
      }),
    );

    await expect(readErrorText(response)).resolves.toEqual("");
  });

  it("an oversized Content-Length is dropped", async () => {
    const response = new Response("error", {
      headers: { "Content-Length": String(MAX_ERROR_RESPONSE_BYTES + 1) },
    });

    await expect(readErrorText(response)).resolves.toEqual("");
  });

  it("a body that grows past the limit is dropped", async () => {
    const response = new Response("x".repeat(MAX_ERROR_RESPONSE_BYTES + 1));

    await expect(readErrorText(response)).resolves.toEqual("");
  });
});
