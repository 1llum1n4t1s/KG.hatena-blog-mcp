import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DICTIONARIES,
  detectLanguage,
  type Language,
  type MessageKey,
  matchLanguage,
  SUPPORTED_LANGUAGES,
  translate,
} from "../src/i18n.js";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("辞書の整合", () => {
  it("locales ディレクトリが対応9言語と一致する", () => {
    const files = readdirSync(new URL("../src/locales/", import.meta.url))
      .map((f) => f.replace(/\.json$/, ""))
      .sort();
    expect(files).toEqual([...SUPPORTED_LANGUAGES].sort());
  });

  it("全言語が同じキー集合と同じプレースホルダーを持つ", () => {
    const base = DICTIONARIES.en;
    for (const language of SUPPORTED_LANGUAGES) {
      const dict = DICTIONARIES[language];
      expect(Object.keys(dict).sort(), language).toEqual(Object.keys(base).sort());
      for (const key of Object.keys(base)) {
        expect(placeholders(dict[key] ?? ""), `${language}:${key}`).toEqual(
          placeholders(base[key] ?? ""),
        );
        expect((dict[key] ?? "").trim(), `${language}:${key}`).not.toBe("");
      }
    }
  });

  it("コードが参照するキーが辞書にある", () => {
    const source = readFileSync(new URL("../src/cli.ts", import.meta.url), "utf8");
    const keys = [...source.matchAll(/translate\("([^"]+)"/g)].map((m) => m[1] as string);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(DICTIONARIES.en[key], key).toBeDefined();
  });
});

describe("matchLanguage", () => {
  it.each<[string, Language]>([
    ["zh-Hans", "zh-CN"],
    ["zh_SG.UTF-8", "zh-CN"],
    ["zh", "zh-CN"],
    ["zh-Hant-TW", "zh-TW"],
    ["zh_HK", "zh-TW"],
    ["zh-MO", "zh-TW"],
    ["pt", "pt-BR"],
    ["pt_PT.UTF-8", "pt-BR"],
    ["ja-JP", "ja"],
    ["de_DE@euro", "de"],
    ["EN_us", "en"],
    ["ko", "ko"],
    ["ru_RU", "en"],
  ])("%s", (value, language) => {
    expect(matchLanguage(value)).toEqual(language);
  });

  it.each(["", "  ", "C", "C.UTF-8", "POSIX", "posix"])("%j cannot decide a language", (value) => {
    expect(matchLanguage(value)).toBeUndefined();
  });
});

describe("detectLanguage", () => {
  const all = {
    HATENA_BLOG_MCP_LANGUAGE: "ko",
    LC_ALL: "fr",
    LC_MESSAGES: "de",
    LANG: "es",
  };

  it("HATENA_BLOG_MCP_LANGUAGE comes first", () => {
    expect(detectLanguage(all, "ja")).toEqual("ko");
  });

  it("an empty HATENA_BLOG_MCP_LANGUAGE falls through to LC_ALL", () => {
    expect(detectLanguage({ ...all, HATENA_BLOG_MCP_LANGUAGE: "" }, "ja")).toEqual("fr");
  });

  it("LC_MESSAGES comes before LANG", () => {
    expect(detectLanguage({ LC_MESSAGES: "de", LANG: "es" }, "ja")).toEqual("de");
  });

  it("a C locale in LC_ALL falls through to LANG", () => {
    expect(detectLanguage({ LC_ALL: "C", LANG: "es_ES.UTF-8" }, "ja")).toEqual("es");
  });

  it("an unsupported language in an environment variable stops the search at English", () => {
    expect(detectLanguage({ LC_ALL: "ru_RU", LANG: "ja" }, "ja")).toEqual("en");
  });

  it("the Intl locale is used when no variable decides", () => {
    expect(detectLanguage({ LANG: "C.UTF-8" }, "pt-BR")).toEqual("pt-BR");
  });

  it("an empty Intl locale falls back to English", () => {
    expect(detectLanguage({}, "")).toEqual("en");
  });
});

describe("translate", () => {
  it("English with a placeholder", () => {
    expect(translate("cli.startFailed", { errorName: "Boom" }, "en")).toEqual(
      "hatena-blog-mcp: Failed to start (Boom).",
    );
  });

  it("Japanese with a placeholder", () => {
    expect(translate("cli.startFailed", { errorName: "Boom" }, "ja")).toEqual(
      "hatena-blog-mcp: 起動できません (Boom)。",
    );
  });

  it("a placeholder without a value is left as written", () => {
    expect(translate("cli.startFailed", {}, "en")).toEqual(
      "hatena-blog-mcp: Failed to start ({errorName}).",
    );
  });

  it("a message without placeholders", () => {
    expect(translate("cli.missingCredentials", {}, "de")).toEqual(
      "hatena-blog-mcp: Setzen Sie HATENA_ID und HATENA_API_KEY als Umgebungsvariablen.",
    );
  });

  it("a key that no dictionary has returns the key", () => {
    expect(translate("no.such.key" as MessageKey, {}, "fr")).toEqual("no.such.key");
  });
});
