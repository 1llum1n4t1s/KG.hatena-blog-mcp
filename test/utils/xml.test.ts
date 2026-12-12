import { describe, expect, it } from "vitest";
import { assertValidXmlChars } from "../../src/utils/xml.js";

describe("assertValidXmlChars", () => {
  it.each([
    ["an empty string", ""],
    ["tab, line feed and carriage return", "a\tb\nc\rd"],
    ["the first printable character U+0020", " "],
    ["a Japanese string", "日本語のテキスト"],
    ["the last character before the surrogates U+D7FF", "퟿"],
    ["the first character after the surrogates U+E000", ""],
    ["the last allowed BMP character U+FFFD", "�"],
    ["the first supplementary character U+10000", "\u{10000}"],
    ["the last character U+10FFFF", "\u{10FFFF}"],
    ["an emoji pair", "😀"],
  ])("accepts %s", (_name, value) => {
    expect(assertValidXmlChars(value)).toEqual(value);
  });

  it.each([
    ["U+0000", "bad\u0000text", "U+0"],
    ["U+0008", "\u0008", "U+8"],
    ["U+000B", "a\u000Bb", "U+B"],
    ["U+000C", "\u000C", "U+C"],
    ["U+001F", "\u001F", "U+1F"],
    ["U+FFFE", "￾", "U+FFFE"],
    ["U+FFFF", "￿", "U+FFFF"],
    ["a lone high surrogate U+D800", "\uD800", "U+D800"],
    ["a lone low surrogate U+DFFF", "\uDFFF", "U+DFFF"],
  ])("rejects %s", (_name, value, shown) => {
    expect(() => assertValidXmlChars(value)).toThrow(
      `Contains the character ${shown}, which is not allowed in XML 1.0.`,
    );
  });
});
