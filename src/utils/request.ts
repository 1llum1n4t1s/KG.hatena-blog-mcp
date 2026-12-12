import { AtomPubError } from "../atompub/errors.js";
import {
  MAX_XML_RESPONSE_BYTES,
  ResponseBodyTooLargeError,
  readErrorText,
  readTextWithLimit,
} from "./body.js";
import { fetchWithRetry, type RetryOptions } from "./retry.js";

/** Hatena AtomPub と Fotolife が共有する、再試行・エラー変換・上限付き読込みの設定。 */
export interface HatenaRequestOptions {
  /** 例外メッセージに使う上流サービス名（例: "Hatena AtomPub"）。 */
  service: string;
  fetchImpl: typeof fetch;
  retry: RetryOptions;
  requestTimeoutMs: number;
  /** 非2xx応答の例外メッセージ。省略時は `<service> returned <status>`。 */
  describeStatus?: (status: number) => string;
}

/**
 * 再試行付きで要求を送り、通信失敗と非2xx応答を {@link AtomPubError} へ変換する。
 * 上流のエラー本文は上限付きで例外の診断情報にだけ残す。
 */
export async function sendHatenaRequest(
  url: string,
  init: RequestInit,
  opts: HatenaRequestOptions,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchWithRetry(url, init, {
      ...opts.retry,
      attemptTimeoutMs: opts.requestTimeoutMs,
      fetchImpl: opts.fetchImpl,
    });
  } catch (cause) {
    throw new AtomPubError(`${opts.service} network request failed`, {
      status: 0,
      code: "network_error",
      cause,
    });
  }
  if (!response.ok) {
    let text: string;
    try {
      text = await readErrorText(response);
    } catch (cause) {
      throw new AtomPubError(`${opts.service} network request failed`, {
        status: 0,
        code: "network_error",
        cause,
      });
    }
    throw new AtomPubError(
      opts.describeStatus?.(response.status) ?? `${opts.service} returned ${response.status}`,
      { status: response.status, body: text },
    );
  }
  return response;
}

/** XML応答本文を上限付きで読み、上限超過と読込み失敗を {@link AtomPubError} へ変換する。 */
export async function readXmlResponse(response: Response, service: string): Promise<string> {
  try {
    return await readTextWithLimit(response, MAX_XML_RESPONSE_BYTES);
  } catch (cause) {
    const oversized = cause instanceof ResponseBodyTooLargeError;
    throw new AtomPubError(
      oversized
        ? `${service} response exceeded the XML size limit`
        : `${service} response body could not be read`,
      { status: 0, code: oversized ? "parse_error" : "network_error", cause },
    );
  }
}
