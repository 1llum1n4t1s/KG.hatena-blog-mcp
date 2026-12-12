import { describe, expect, it } from "vitest";
import type { FotolifeUploadPayload } from "../../src/fotolife/types.js";
import {
  buildFotolifeUploadXml,
  normalizeImageBase64,
  parseFotolifeImage,
} from "../../src/fotolife/xml.js";
import { MAX_IMAGE_BASE64_CHARS } from "../../src/utils/limits.js";
import { readFixture } from "../helpers/fixtures.js";

const entryXml = (inner: string) =>
  `<?xml version="1.0" encoding="utf-8"?><entry xmlns="http://purl.org/atom/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:hatena="http://www.hatena.ne.jp/info/xmlns#">${inner}</entry>`;

const IMAGE_URL = "<hatena:imageurl>https://cdn.example/a.png</hatena:imageurl>";
const SYNTAX = "<hatena:syntax>f:id:example_user:20260824010101p:image</hatena:syntax>";
const EDIT_LINK =
  '<link rel="service.edit" href="https://f.hatena.ne.jp/atom/edit/20260824010101" />';

describe("parseFotolifeImage", () => {
  it("a full image entry", () => {
    expect(parseFotolifeImage(readFixture("fotolife-entry.xml"))).toEqual({
      id: "20260824010101",
      title: "Sample image",
      syntax: "f:id:example_user:20260824010101p:image",
      blogSyntax: "[f:id:example_user:20260824010101p:plain]",
      imageUrl:
        "https://cdn-ak.f.st-hatena.com/images/fotolife/e/example_user/20260824/20260824010101.png",
      imageUrlSmall:
        "https://cdn-ak.f.st-hatena.com/images/fotolife/e/example_user/20260824/20260824010101_m.gif",
      pageUrl: "https://f.hatena.ne.jp/example_user/20260824010101",
      editUrl: "https://f.hatena.ne.jp/atom/edit/20260824010101",
      folder: "Hatena Blog",
      issued: "2026-08-24T01:01:01+09:00",
    });
  });

  it("only the required fields, with the id taken from the syntax", () => {
    expect(parseFotolifeImage(entryXml(IMAGE_URL + SYNTAX))).toEqual({
      id: "20260824010101",
      title: "",
      syntax: "f:id:example_user:20260824010101p:image",
      blogSyntax: "[f:id:example_user:20260824010101p:plain]",
      imageUrl: "https://cdn.example/a.png",
    });
  });

  it("an edit link is preferred over the syntax for the id", () => {
    const image = parseFotolifeImage(
      entryXml(
        `<link rel="edit" href="https://f.hatena.ne.jp/atom/edit/999" />${IMAGE_URL}${SYNTAX}`,
      ),
    );

    expect(image.id).toEqual("999");
    expect(image.editUrl).toEqual("https://f.hatena.ne.jp/atom/edit/999");
  });

  it("links without an href or with another rel are ignored", () => {
    const image = parseFotolifeImage(
      entryXml(
        `<link rel="alternate" /><link rel="related" href="https://example.com/x" />${IMAGE_URL}${SYNTAX}`,
      ),
    );

    expect({ pageUrl: image.pageUrl, editUrl: image.editUrl }).toEqual({
      pageUrl: undefined,
      editUrl: undefined,
    });
  });

  it("a title element that carries attributes", () => {
    const image = parseFotolifeImage(
      entryXml(`<title lang="ja">題名</title>${IMAGE_URL}${SYNTAX}`),
    );

    expect(image.title).toEqual("題名");
  });

  describe("blog syntax", () => {
    const blogSyntaxOf = (syntax: string) =>
      parseFotolifeImage(
        entryXml(`${IMAGE_URL}<hatena:syntax>${syntax}</hatena:syntax>${EDIT_LINK}`),
      ).blogSyntax;

    it("a syntax that ends in :image becomes :plain", () => {
      expect(blogSyntaxOf("f:id:u:1p:image")).toEqual("[f:id:u:1p:plain]");
    });

    it("a syntax that already ends in :plain", () => {
      expect(blogSyntaxOf("f:id:u:1p:plain")).toEqual("[f:id:u:1p:plain]");
    });

    it("a syntax that already has brackets", () => {
      expect(blogSyntaxOf("[f:id:u:1p:image]")).toEqual("[f:id:u:1p:plain]");
    });
  });

  describe("missing required fields", () => {
    const message = "Fotolife response is missing required image fields";

    it("no image URL", () => {
      expect(() => parseFotolifeImage(entryXml(SYNTAX))).toThrow(message);
    });

    it("no syntax", () => {
      expect(() => parseFotolifeImage(entryXml(IMAGE_URL + EDIT_LINK))).toThrow(message);
    });

    it("no id in either the edit link or the syntax", () => {
      expect(() =>
        parseFotolifeImage(
          entryXml(`${IMAGE_URL}<hatena:syntax>f:id:example_user:image</hatena:syntax>`),
        ),
      ).toThrow(message);
    });
  });

  it("a namespace prefix other than the usual ones", () => {
    const xml = readFixture("fotolife-entry.xml")
      .replaceAll("xmlns:hatena", "xmlns:x")
      .replaceAll("hatena:", "x:")
      .replaceAll("xmlns:dc", "xmlns:y")
      .replaceAll("dc:", "y:");

    const image = parseFotolifeImage(xml);

    expect({ imageUrl: image.imageUrl, folder: image.folder }).toEqual({
      imageUrl:
        "https://cdn-ak.f.st-hatena.com/images/fotolife/e/example_user/20260824/20260824010101.png",
      folder: "Hatena Blog",
    });
  });

  it("a root other than entry", () => {
    expect(() => parseFotolifeImage("<feed/>")).toThrow("Expected <entry> root element");
  });
});

describe("normalizeImageBase64", () => {
  it("a plain value", () => {
    expect(normalizeImageBase64("aGVsbG8=")).toEqual("aGVsbG8=");
  });

  it("whitespace and line breaks inside the value", () => {
    expect(normalizeImageBase64(" aGVs\r\nbG8= \t")).toEqual("aGVsbG8=");
  });

  it("an empty string", () => {
    expect(() => normalizeImageBase64("")).toThrow("The image base64 data is empty.");
  });

  it("only whitespace", () => {
    expect(() => normalizeImageBase64(" \n\t")).toThrow("The image base64 data is empty.");
  });

  it("a length that is not a multiple of 4", () => {
    expect(() => normalizeImageBase64("aGVsbG8")).toThrow("The image base64 data is invalid.");
  });

  it("a character outside the base64 alphabet", () => {
    expect(() => normalizeImageBase64("****")).toThrow("The image base64 data is invalid.");
  });

  it("padding in the middle of the value", () => {
    expect(() => normalizeImageBase64("QQ==QQ==")).toThrow("The image base64 data is invalid.");
  });

  it("three padding characters", () => {
    expect(() => normalizeImageBase64("QQ===")).toThrow("The image base64 data is invalid.");
  });

  it("one character over the base64 length limit", () => {
    expect(() => normalizeImageBase64("A".repeat(MAX_IMAGE_BASE64_CHARS + 1))).toThrow(
      "The image must be 10 MiB or smaller.",
    );
  });

  it("decoded bytes exactly at the 10 MiB limit", () => {
    const data = `${"A".repeat(MAX_IMAGE_BASE64_CHARS - 2)}==`;
    expect(normalizeImageBase64(data)).toEqual(data);
  });

  it("decoded bytes one over the 10 MiB limit", () => {
    const data = `${"A".repeat(MAX_IMAGE_BASE64_CHARS - 1)}=`;
    expect(() => normalizeImageBase64(data)).toThrow("The image must be 10 MiB or smaller.");
  });
});

describe("buildFotolifeUploadXml", () => {
  const payload: FotolifeUploadPayload = {
    title: "Sample",
    contentType: "image/png",
    dataBase64: "aGVsbG8=",
  };

  it("the default folder and generator", () => {
    expect(buildFotolifeUploadXml(payload)).toEqual(
      '<entry xmlns="http://purl.org/atom/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
        "<title>Sample</title>" +
        '<content mode="base64" type="image/png">aGVsbG8=</content>' +
        "<dc:subject>Hatena Blog</dc:subject>" +
        "<generator>hatena-blog-mcp</generator>" +
        "</entry>",
    );
  });

  it("a custom folder and generator", () => {
    const xml = buildFotolifeUploadXml({ ...payload, folder: "Trips", generator: "my-tool" });

    expect(xml).toContain("<dc:subject>Trips</dc:subject><generator>my-tool</generator>");
  });

  it("markup characters in the title and folder", () => {
    const xml = buildFotolifeUploadXml({ ...payload, title: "A & B <c>", folder: "x>y" });

    expect(xml).toContain("<title>A &amp; B &lt;c&gt;</title>");
    expect(xml).toContain("<dc:subject>x&gt;y</dc:subject>");
  });

  it("quotes in the content type attribute", () => {
    const xml = buildFotolifeUploadXml({ ...payload, contentType: `a"b'c` as never });

    expect(xml).toContain('type="a&quot;b&apos;c"');
  });

  it("whitespace in the base64 data", () => {
    const xml = buildFotolifeUploadXml({ ...payload, dataBase64: "aGVs\nbG8=" });

    expect(xml).toContain(">aGVsbG8=</content>");
  });

  it("invalid base64 data", () => {
    expect(() => buildFotolifeUploadXml({ ...payload, dataBase64: "***" })).toThrow(
      "The image base64 data is invalid.",
    );
  });

  it.each([
    ["title", { title: "bad\u0000title" }],
    ["content type", { contentType: "image/\u0001" as never }],
    ["folder", { folder: "bad\u0008folder" }],
    ["generator", { generator: "bad￾gen" }],
  ])("a character forbidden by XML 1.0 in the %s", (_field, override) => {
    expect(() => buildFotolifeUploadXml({ ...payload, ...override })).toThrow(/XML 1\.0/);
  });
});
