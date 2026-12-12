import { describe, expect, it } from "vitest";
import { AtomPubError, type AtomPubErrorCode } from "../../src/atompub/errors.js";

describe("AtomPubError", () => {
  describe("code inferred from the status", () => {
    it.each<[number, AtomPubErrorCode]>([
      [401, "unauthorized"],
      [403, "forbidden"],
      [404, "not_found"],
      [429, "rate_limited"],
      [400, "bad_request"],
      [499, "bad_request"],
      [500, "server_error"],
      [599, "server_error"],
      [0, "network_error"],
      [200, "unknown"],
      [399, "unknown"],
    ])("status %i", (status, code) => {
      expect(new AtomPubError("failed", { status }).code).toEqual(code);
    });

    it("an explicit code wins over the status", () => {
      const error = new AtomPubError("failed", { status: 500, code: "parse_error" });
      expect(error.code).toEqual("parse_error");
    });
  });

  describe("body snippet", () => {
    it("no body", () => {
      expect(new AtomPubError("failed", { status: 500 }).bodySnippet).toEqual("");
    });

    it("a body exactly at the 500 character limit", () => {
      const body = "a".repeat(500);
      expect(new AtomPubError("failed", { status: 500, body }).bodySnippet).toEqual(body);
    });

    it("a body one character over the limit", () => {
      const body = "a".repeat(501);
      expect(new AtomPubError("failed", { status: 500, body }).bodySnippet).toEqual(
        `${"a".repeat(500)}…[truncated 1 chars]`,
      );
    });
  });

  describe("fields", () => {
    it("message, status and name", () => {
      const error = new AtomPubError("failed", { status: 404 });
      expect({ message: error.message, status: error.status, name: error.name }).toEqual({
        message: "failed",
        status: 404,
        name: "AtomPubError",
      });
    });

    it("a cause", () => {
      const cause = new Error("socket closed");
      expect(new AtomPubError("failed", { status: 0, cause }).cause).toBe(cause);
    });

    it("no cause", () => {
      expect("cause" in new AtomPubError("failed", { status: 0 })).toBe(false);
    });
  });
});
