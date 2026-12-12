import type { ToolContext } from "../../src/mcp/context.js";

/** 認証情報はテスト用の固定値（authHeader は example_user:secret の Basic）。 */
export const CREDENTIALS = {
  authHeader: "Basic ZXhhbXBsZV91c2VyOnNlY3JldA==",
  hatenaId: "example_user",
};

export type RecordedCall = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
};

/**
 * 応答の台本を順に返す fetch の fake。Error は送出し、台本が尽きたら失敗させる。
 * 受け取った要求は calls へ記録する。
 */
export function planFetch(plan: Array<Response | Error>): {
  fetchImpl: typeof fetch;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  let index = 0;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const headers: Record<string, string> = {};
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });
    }
    const body = typeof init?.body === "string" ? init.body : undefined;
    calls.push({
      url,
      method: init?.method ?? "GET",
      headers,
      ...(body !== undefined ? { body } : {}),
    });
    const step = plan[index];
    index += 1;
    if (!step) throw new Error(`fetch plan exhausted (call ${index})`);
    if (step instanceof Error) throw step;
    return step;
  };
  return { fetchImpl, calls };
}

/** planFetch を使い、再試行なしで動くツール用 context を作る。 */
export function planToolContext(plan: Array<Response | Error>): {
  ctx: ToolContext;
  calls: RecordedCall[];
} {
  const { fetchImpl, calls } = planFetch(plan);
  return {
    ctx: { credentials: CREDENTIALS, fetchImpl, retry: { maxRetries: 0, baseDelayMs: 0 } },
    calls,
  };
}
