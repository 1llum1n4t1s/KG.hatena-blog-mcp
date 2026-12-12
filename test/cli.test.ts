import { afterEach, describe, expect, it, vi } from "vitest";

describe("cli", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it("認証用環境変数が無いと案内を出して exitCode=1 で終わる", async () => {
    vi.stubEnv("HATENA_ID", "");
    vi.stubEnv("HATENA_API_KEY", "");
    vi.stubEnv("HATENA_BLOG_MCP_LANGUAGE", "en");
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    await import("../src/cli.js");

    expect(errorLog.mock.calls).toEqual([
      ["hatena-blog-mcp: Set HATENA_ID and HATENA_API_KEY as environment variables."],
    ]);
    expect(process.exitCode).toEqual(1);
  });
});
