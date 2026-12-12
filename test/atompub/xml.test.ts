import { describe, expect, it } from "vitest";
import { AtomPubError } from "../../src/atompub/errors.js";
import {
  buildEntryXml,
  buildPageXml,
  parseCategories,
  parseEntry,
  parseFeed,
  parsePage,
  parsePageFeed,
} from "../../src/atompub/xml.js";
import { readFixture } from "../helpers/fixtures.js";

const NAMESPACES =
  'xmlns="http://www.w3.org/2005/Atom" xmlns:app="http://www.w3.org/2007/app" xmlns:hatenablog="http://www.hatena.ne.jp/info/xmlns#hatenablog"';

const REQUIRED_PARTS = {
  id: "<id>tag:example,2026:42</id>",
  edit: '<link rel="edit" href="https://example/atom/entry/42"/>',
  title: "<title>t</title>",
  updated: "<updated>2026-01-01T00:00:00+09:00</updated>",
  content: "<content>body</content>",
  control: "<app:control><app:draft>no</app:draft></app:control>",
};

/** 必須要素だけの member 文書。overrides の値で要素を差し替え、"" で取り除く。 */
function entryXml(overrides: Partial<typeof REQUIRED_PARTS> = {}, extra = ""): string {
  const parts = { ...REQUIRED_PARTS, ...overrides };
  return `<?xml version="1.0"?><entry ${NAMESPACES}>${Object.values(parts).join("")}${extra}</entry>`;
}

const feedXml = (inner: string) => `<?xml version="1.0"?><feed ${NAMESPACES}>${inner}</feed>`;

const ENTRY_OPEN =
  '<entry xmlns="http://www.w3.org/2005/Atom" xmlns:app="http://www.w3.org/2007/app" xmlns:hatenablog="http://www.hatena.ne.jp/info/xmlns#hatenablog">';

describe("parseFeed", () => {
  const feed = parseFeed(readFixture("entry-list.xml"));

  it("the epoch-only next_page token", () => {
    expect(feed.nextPage).toEqual("1377584217");
  });

  it("ids from the edit links", () => {
    expect(feed.entries.map((e) => e.id)).toEqual([
      "3000000000000000010",
      "3000000000000000009",
      "3000000000000000008",
    ]);
  });

  it("titles", () => {
    expect(feed.entries[0]?.title).toEqual("MCPサーバーをCloudflare Workersで書く");
  });

  it("author names", () => {
    expect(feed.entries[0]?.authorName).toEqual("example_user");
  });

  it("categories", () => {
    expect(feed.entries[0]?.categories).toEqual(["技術", "MCP", "Cloudflare"]);
  });

  it("the draft flag of each entry", () => {
    expect(feed.entries.map((e) => e.control.draft)).toEqual([false, true, false]);
  });

  it("the preview flag of a draft entry", () => {
    expect(feed.entries[1]?.control.preview).toEqual(false);
  });

  it("the original content type of each entry", () => {
    expect(feed.entries.map((e) => e.contentType)).toEqual([
      "text/x-markdown",
      "text/x-hatena-syntax",
      "text/html",
    ]);
  });

  it("a custom_url when present", () => {
    expect(feed.entries[2]?.customUrl).toEqual("old-entry-url");
  });

  it("no custom_url when absent", () => {
    expect(feed.entries[0]?.customUrl).toBeUndefined();
  });

  it("the formatted (rendered HTML) content", () => {
    expect(feed.entries[0]?.formattedContent).toContain("<h2>はじめに</h2>");
  });

  it("a feed with zero entries", () => {
    expect(parseFeed(feedXml("<title>empty</title>"))).toEqual({ entries: [], nextPage: null });
  });

  it("a single entry (not an array in the raw XML)", () => {
    const xml = feedXml(
      Object.values(REQUIRED_PARTS).join("").replace(/^/, "<entry>").replace(/$/, "</entry>"),
    );
    expect(parseFeed(xml).entries.map((e) => e.id)).toEqual(["42"]);
  });

  it("a feed without a feed root", () => {
    expect(() => parseFeed("<entry/>")).toThrow(
      "AtomPub response is missing required feed root element",
    );
  });

  describe("next page token", () => {
    const withNext = (...links: string[]) => parseFeed(feedXml(links.join(""))).nextPage;

    it("no next link", () => {
      expect(withNext('<link rel="self" href="https://example/atom/entry?page=1"/>')).toBeNull();
    });

    it("a next link without a page query", () => {
      expect(withNext('<link rel="next" href="https://example/atom/entry"/>')).toBeNull();
    });

    it("a next link with an empty page value", () => {
      expect(withNext('<link rel="next" href="https://example/atom/entry?page="/>')).toBeNull();
    });

    it("a page query after another parameter", () => {
      expect(
        withNext('<link rel="next" href="https://example/atom/entry?a=1&amp;page=77"/>'),
      ).toEqual("77");
    });

    it("a percent-encoded token", () => {
      expect(
        withNext('<link rel="next" href="https://example/atom/entry?page=a%2Fb%20c"/>'),
      ).toEqual("a/b c");
    });

    it("a malformed percent sequence in the token", () => {
      expect(() =>
        withNext('<link rel="next" href="https://example/atom/entry?page=%E0%A4%A"/>'),
      ).toThrow(
        expect.objectContaining({
          name: "AtomPubError",
          code: "parse_error",
          message: "AtomPub response has an invalid next page token",
        }),
      );
    });

    it("a next link without an href is skipped for the following one", () => {
      expect(
        withNext(
          '<link rel="next"/>',
          '<link rel="next" href="https://example/atom/entry?page=5"/>',
        ),
      ).toEqual("5");
    });

    it("the first usable next link decides", () => {
      expect(
        withNext(
          '<link rel="next" href="https://example/atom/entry"/>',
          '<link rel="next" href="https://example/atom/entry?page=5"/>',
        ),
      ).toBeNull();
    });
  });
});

describe("parseEntry", () => {
  const entry = parseEntry(readFixture("entry-single.xml"));

  it("the id from the edit link", () => {
    expect(entry.id).toEqual("3000000000000000010");
  });

  it("the Atom id", () => {
    expect(entry.atomId).toEqual(
      "tag:blog.hatena.ne.jp,2013:blog-example_user-20000000000000001-3000000000000000010",
    );
  });

  it("the title", () => {
    expect(entry.title).toEqual("MCPサーバーをCloudflare Workersで書く");
  });

  it("body content with the entities decoded once", () => {
    // The fixture has the string `"<example>"` escaped as &quot;&lt;example&gt;&quot;
    // in the <content> element. The parser should hand back the literal string.
    expect(entry.content).toContain('"<example>"');
  });

  it("formatted content with its HTML tags left as markup", () => {
    // formatted-content is double-encoded in the source; the parser's entity
    // processing handles the outer layer, leaving HTML tags as plain markup.
    expect(entry.formattedContent).toContain("<h2>はじめに</h2>");
  });

  it("the edit URL", () => {
    expect(entry.editUrl).toEqual(
      "https://blog.hatena.ne.jp/example_user/example_user.hatenablog.com/atom/entry/3000000000000000010",
    );
  });

  it("the public URL from the text/html alternate link", () => {
    expect(entry.url).toEqual("https://example_user.hatenablog.com/entry/2026/04/18/101500");
  });

  it("published and edited dates", () => {
    expect({ published: entry.published, edited: entry.edited }).toEqual({
      published: "2026-04-18T10:15:00+09:00",
      edited: "2026-04-18T10:15:00+09:00",
    });
  });

  it("the control block", () => {
    expect(entry.control).toEqual({ draft: false, preview: false, scheduled: false });
  });

  it("the scheduled element missing", () => {
    const xml = readFixture("entry-single.xml").replace(
      "<hatenablog:scheduled>no</hatenablog:scheduled>",
      "",
    );
    expect(parseEntry(xml).control.scheduled).toBeUndefined();
  });

  it("scheduled=yes", () => {
    const xml = readFixture("entry-single.xml").replace(
      "<hatenablog:scheduled>no</hatenablog:scheduled>",
      "<hatenablog:scheduled>yes</hatenablog:scheduled>",
    );
    expect(parseEntry(xml).control.scheduled).toEqual(true);
  });

  it("a content element without a type attribute", () => {
    const parsed = parseEntry(entryXml({ content: "<content>plain body</content>" }));
    expect({ content: parsed.content, contentType: parsed.contentType }).toEqual({
      content: "plain body",
      contentType: undefined,
    });
  });

  it("an empty content element without attributes", () => {
    expect(parseEntry(entryXml({ content: "<content></content>" })).content).toEqual("");
  });

  const EMPTY_TYPED_CONTENT = '<content type="text/x-markdown"></content>';

  it("a content element with child elements is rejected as invalid content", () => {
    expect(() =>
      parseEntry(entryXml({ content: '<content type="text/html"><p>x</p></content>' })),
    ).toThrow("AtomPub response has invalid required content");
  });

  it("an empty content element with a type attribute parses as an empty body", () => {
    const parsed = parseEntry(entryXml({ content: EMPTY_TYPED_CONTENT }));
    expect({ content: parsed.content, contentType: parsed.contentType }).toEqual({
      content: "",
      contentType: "text/x-markdown",
    });
  });

  it("decimal and hexadecimal numeric character references", () => {
    const xml = entryXml({ content: "<content>A&#39;B&#x41;&#10;C</content>" });
    expect(parseEntry(xml).content).toEqual("A'BA\nC");
  });

  it("arbitrary namespace prefixes", () => {
    const xml = readFixture("entry-single.xml")
      .replaceAll("xmlns:app", "xmlns:x")
      .replaceAll("app:", "x:")
      .replaceAll("xmlns:hatenablog", "xmlns:y")
      .replaceAll("hatenablog:", "y:")
      .replaceAll("xmlns:hatena", "xmlns:z")
      .replaceAll("hatena:", "z:");
    const parsed = parseEntry(xml);
    expect({
      id: parsed.id,
      draft: parsed.control.draft,
      formatted: parsed.formattedContent?.includes("<h2>はじめに</h2>"),
    }).toEqual({ id: "3000000000000000010", draft: false, formatted: true });
  });

  it("no optional elements", () => {
    expect(parseEntry(entryXml())).toEqual({
      id: "42",
      atomId: "tag:example,2026:42",
      title: "t",
      authorName: "",
      content: "body",
      contentType: undefined,
      categories: [],
      control: { draft: false, preview: false },
      updated: "2026-01-01T00:00:00+09:00",
      editUrl: "https://example/atom/entry/42",
    });
  });

  it("a category without a term is skipped", () => {
    const xml = entryXml({}, '<category label="x"/><category term="a"/>');
    expect(parseEntry(xml).categories).toEqual(["a"]);
  });

  it("an alternate link that is not text/html is not the public URL", () => {
    const xml = entryXml(
      {},
      '<link rel="alternate" type="application/pdf" href="https://example/x.pdf"/>',
    );
    expect(parseEntry(xml).url).toBeUndefined();
  });

  it("a link without an href is skipped", () => {
    const xml = entryXml({}, '<link rel="alternate" type="text/html"/>');
    expect(parseEntry(xml).url).toBeUndefined();
  });

  it("a page edit URL with a query string and fragment", () => {
    const xml = entryXml({
      edit: '<link rel="edit" href="https://example/atom/page/77?x=1#top"/>',
    });
    expect(parseEntry(xml).id).toEqual("77");
  });

  describe("invalid documents", () => {
    it("not XML", () => {
      expect(() => parseEntry("not xml <<<")).toThrow(AtomPubError);
    });

    it("a root that is not an entry", () => {
      expect(() => parseEntry('<?xml version="1.0"?><feed/>')).toThrow(
        "Expected <entry> root element for entry",
      );
    });

    it("no edit link", () => {
      expect(() => parseEntry(entryXml({ edit: "" }))).toThrow(
        "Entry is missing edit link — cannot determine id",
      );
    });

    it("an edit link that is not an entry or page URL", () => {
      const xml = entryXml({ edit: '<link rel="edit" href="https://example/other/42"/>' });
      expect(() => parseEntry(xml)).toThrow("Entry is missing edit link");
    });

    it("no id", () => {
      expect(() => parseEntry(entryXml({ id: "" }))).toThrow(
        "AtomPub response is missing required id",
      );
    });

    it("an empty id", () => {
      expect(() => parseEntry(entryXml({ id: "<id></id>" }))).toThrow(
        "AtomPub response has invalid required id",
      );
    });

    it("no title", () => {
      expect(() => parseEntry(entryXml({ title: "" }))).toThrow(
        "AtomPub response is missing required title",
      );
    });

    it("a title that contains no text value", () => {
      expect(() =>
        parseEntry(entryXml({ title: "<title><span>nested only</span></title>" })),
      ).toThrow("AtomPub response has invalid required title");
    });

    it("no content", () => {
      expect(() => parseEntry(entryXml({ content: "" }))).toThrow(
        "AtomPub response is missing required content",
      );
    });

    it("no updated", () => {
      expect(() => parseEntry(entryXml({ updated: "" }))).toThrow(
        "AtomPub response is missing required updated",
      );
    });

    it("no control block", () => {
      expect(() => parseEntry(entryXml({ control: "" }))).toThrow(
        "AtomPub response is missing required app:control",
      );
    });

    it("a control block without draft", () => {
      expect(() =>
        parseEntry(
          entryXml({ control: "<app:control><app:preview>no</app:preview></app:control>" }),
        ),
      ).toThrow("AtomPub response is missing required app:draft");
    });

    it("an invalid draft value", () => {
      const xml = readFixture("entry-single.xml").replace(
        "<app:draft>no</app:draft>",
        "<app:draft>maybe</app:draft>",
      );
      expect(() => parseEntry(xml)).toThrow("AtomPub response has invalid app:draft");
    });

    it("an invalid scheduled value", () => {
      const xml = readFixture("entry-single.xml").replace(
        "<hatenablog:scheduled>no</hatenablog:scheduled>",
        "<hatenablog:scheduled>soon</hatenablog:scheduled>",
      );
      expect(() => parseEntry(xml)).toThrow("AtomPub response has invalid hatenablog:scheduled");
    });
  });

  describe("control values", () => {
    it("yes and no are case-insensitive", () => {
      const control =
        "<app:control><app:draft>YES</app:draft><app:preview>No</app:preview></app:control>";
      expect(parseEntry(entryXml({ control })).control).toEqual({ draft: true, preview: false });
    });

    it("preview defaults to false", () => {
      expect(parseEntry(entryXml()).control.preview).toEqual(false);
    });
  });
});

describe("parseCategories", () => {
  it("the terms in document order", () => {
    expect(parseCategories(readFixture("category-document.xml")).categories).toEqual([
      "技術",
      "MCP",
      "Cloudflare",
      "雑記",
      "旅行",
    ]);
  });

  it("fixed=no", () => {
    expect(parseCategories(readFixture("category-document.xml")).fixed).toEqual(false);
  });

  it("fixed=yes", () => {
    const xml = `<?xml version="1.0"?>
<app:categories xmlns:app="http://www.w3.org/2007/app" fixed="yes">
  <category term="a"/>
</app:categories>`;
    expect(parseCategories(xml).fixed).toEqual(true);
  });

  it("no fixed attribute", () => {
    const xml =
      '<app:categories xmlns:app="http://www.w3.org/2007/app"><category term="a"/></app:categories>';
    expect(parseCategories(xml)).toEqual({ categories: ["a"], fixed: false });
  });

  it("an empty list with fixed=no", () => {
    const xml = '<app:categories xmlns:app="http://www.w3.org/2007/app" fixed="no"/>';
    expect(parseCategories(xml)).toEqual({ categories: [], fixed: false });
  });

  it("a category without a term is skipped", () => {
    const xml =
      '<app:categories xmlns:app="http://www.w3.org/2007/app"><category label="x"/><category term="a"/></app:categories>';
    expect(parseCategories(xml).categories).toEqual(["a"]);
  });

  it("an invalid fixed value", () => {
    const xml = '<app:categories xmlns:app="http://www.w3.org/2007/app" fixed="maybe"/>';
    expect(() => parseCategories(xml)).toThrow(
      "AtomPub response has invalid app:categories fixed attribute",
    );
  });

  it("a root that is not categories", () => {
    expect(() => parseCategories("<feed/>")).toThrow(
      "AtomPub response is missing required app:categories root element",
    );
  });
});

describe("parsePage", () => {
  const page = parsePage(readFixture("page-single.xml"));

  it("the id", () => {
    expect(page.id).toEqual("8000000000000000001");
  });

  it("the title", () => {
    expect(page.title).toEqual("About");
  });

  it("the custom URL", () => {
    expect(page.customUrl).toEqual("about");
  });

  it("the control block carries no scheduled field", () => {
    expect(page.control).toEqual({ draft: false, preview: false });
  });

  it("a scheduled element in the XML is dropped from the control block", () => {
    const xml = entryXml({
      control:
        "<app:control><app:draft>yes</app:draft><hatenablog:scheduled>yes</hatenablog:scheduled></app:control>",
    });
    expect(parsePage(xml).control).toEqual({ draft: true, preview: false });
  });

  it("optional fields are carried over", () => {
    expect(page).toEqual({
      id: "8000000000000000001",
      atomId: "tag:blog.hatena.ne.jp,2013:blog-example_user-20000000000000001-8000000000000000001",
      title: "About",
      authorName: "example_user",
      content: "# About\n\nこのブログについて。",
      contentType: "text/x-markdown",
      control: { draft: false, preview: false },
      updated: "2026-02-01T09:00:00+09:00",
      published: "2026-02-01T09:00:00+09:00",
      edited: "2026-02-01T09:00:00+09:00",
      url: "https://example_user.hatenablog.com/about",
      editUrl:
        "https://blog.hatena.ne.jp/example_user/example_user.hatenablog.com/atom/page/8000000000000000001",
      customUrl: "about",
    });
  });

  it("formatted content is carried over", () => {
    const xml = entryXml({}, "<formatted-content>&lt;p&gt;x&lt;/p&gt;</formatted-content>");
    expect(parsePage(xml).formattedContent).toEqual("<p>x</p>");
  });

  it("only the required fields", () => {
    expect(parsePage(entryXml())).toEqual({
      id: "42",
      atomId: "tag:example,2026:42",
      title: "t",
      authorName: "",
      content: "body",
      contentType: undefined,
      control: { draft: false, preview: false },
      updated: "2026-01-01T00:00:00+09:00",
      editUrl: "https://example/atom/entry/42",
    });
  });

  it("a root that is not an entry reports the page context", () => {
    expect(() => parsePage('<?xml version="1.0"?><feed/>')).toThrow(
      "Expected <entry> root element for page",
    );
  });
});

describe("parsePageFeed", () => {
  const feed = parsePageFeed(readFixture("page-list.xml"));

  it("all pages", () => {
    expect(feed.pages.map((p) => p.title)).toEqual(["About", "Contact"]);
  });

  it("no next link", () => {
    expect(feed.nextPage).toBeNull();
  });

  it("the draft flag of each page", () => {
    expect(feed.pages.map((p) => p.control.draft)).toEqual([false, true]);
  });

  it("a next page token", () => {
    const xml = feedXml('<link rel="next" href="https://example/atom/page?page=123"/>');
    expect(parsePageFeed(xml)).toEqual({ pages: [], nextPage: "123" });
  });

  it("a root that is not a feed", () => {
    expect(() => parsePageFeed("<entry/>")).toThrow(
      "AtomPub response is missing required feed root element",
    );
  });
});

describe("buildEntryXml", () => {
  it("a creating payload with only a title", () => {
    expect(buildEntryXml({ title: "t" }, { creating: true })).toEqual(
      [
        '<?xml version="1.0" encoding="utf-8"?>',
        ENTRY_OPEN,
        "  <title>t</title>",
        "  <app:control>",
        "    <app:draft>no</app:draft>",
        "    <app:preview>no</app:preview>",
        "    <hatenablog:scheduled>no</hatenablog:scheduled>",
        "  </app:control>",
        "</entry>",
      ].join("\n"),
    );
  });

  it("an empty update payload", () => {
    expect(buildEntryXml({})).toEqual(
      ['<?xml version="1.0" encoding="utf-8"?>', ENTRY_OPEN, "</entry>"].join("\n"),
    );
  });

  it("every field in element order", () => {
    expect(
      buildEntryXml({
        title: "t",
        authorName: "me",
        content: "c",
        contentType: "text/html",
        updated: "2026-01-01T00:00:00+09:00",
        categories: ["a", "b"],
        control: { draft: true, preview: true, scheduled: true },
        customUrl: "slug",
      }),
    ).toEqual(
      [
        '<?xml version="1.0" encoding="utf-8"?>',
        ENTRY_OPEN,
        "  <title>t</title>",
        "  <author><name>me</name></author>",
        '  <content type="text/html">c</content>',
        "  <updated>2026-01-01T00:00:00+09:00</updated>",
        '  <category term="a" />',
        '  <category term="b" />',
        "  <app:control>",
        "    <app:draft>yes</app:draft>",
        "    <app:preview>yes</app:preview>",
        "    <hatenablog:scheduled>yes</hatenablog:scheduled>",
        "  </app:control>",
        "  <hatenablog:custom-url>slug</hatenablog:custom-url>",
        "</entry>",
      ].join("\n"),
    );
  });

  describe("partial update", () => {
    it("only the supplied categories", () => {
      const xml = buildEntryXml({ categories: ["foo", "bar"] });
      expect(xml).toEqual(
        [
          '<?xml version="1.0" encoding="utf-8"?>',
          ENTRY_OPEN,
          '  <category term="foo" />',
          '  <category term="bar" />',
          "</entry>",
        ].join("\n"),
      );
    });

    it("an empty category list emits no category", () => {
      expect(buildEntryXml({ categories: [] })).not.toContain("<category");
    });

    it("never emits <updated> unless supplied (preserves the publish date)", () => {
      const xml = buildEntryXml({
        title: "keep date",
        content: "body",
        contentType: "text/x-markdown",
        categories: ["技術"],
      });
      expect(xml).not.toContain("<updated>");
    });

    it("never emits <hatenablog:custom-url> unless supplied (preserves the slug)", () => {
      expect(buildEntryXml({ categories: ["技術"] })).not.toContain("custom-url");
    });

    it("only the control fields the caller supplied", () => {
      const xml = buildEntryXml({ control: { draft: true } });
      expect(xml).toContain("  <app:control>\n    <app:draft>yes</app:draft>\n  </app:control>");
    });

    it("an explicit false is written as no", () => {
      const xml = buildEntryXml({ control: { preview: false } });
      expect(xml).toContain("  <app:control>\n    <app:preview>no</app:preview>\n  </app:control>");
    });

    it("an explicit scheduled value", () => {
      const xml = buildEntryXml({ control: { scheduled: true } });
      expect(xml).toContain(
        "  <app:control>\n    <hatenablog:scheduled>yes</hatenablog:scheduled>\n  </app:control>",
      );
    });

    it("an empty control object emits no control block", () => {
      expect(buildEntryXml({ control: {} })).not.toContain("<app:control>");
    });
  });

  describe("creating", () => {
    it("the full control block with every flag defaulting to no", () => {
      const xml = buildEntryXml(
        { title: "t", content: "c", contentType: "text/x-markdown" },
        { creating: true },
      );
      expect(xml).toContain(
        "  <app:control>\n    <app:draft>no</app:draft>\n    <app:preview>no</app:preview>\n    <hatenablog:scheduled>no</hatenablog:scheduled>\n  </app:control>",
      );
    });

    it("supplied control values override the defaults", () => {
      const xml = buildEntryXml({ control: { draft: true } }, { creating: true });
      expect(xml).toContain(
        "    <app:draft>yes</app:draft>\n    <app:preview>no</app:preview>\n    <hatenablog:scheduled>no</hatenablog:scheduled>",
      );
    });

    it("scheduled is left out when includeScheduled is false", () => {
      const xml = buildEntryXml({ title: "t" }, { creating: true, includeScheduled: false });
      expect(xml).not.toContain("scheduled");
    });
  });

  describe("content", () => {
    it("the content type when supplied", () => {
      expect(buildEntryXml({ content: "hello", contentType: "text/x-markdown" })).toContain(
        '<content type="text/x-markdown">hello</content>',
      );
    });

    it("no type attribute when contentType is undefined (the blog picks its default)", () => {
      const xml = buildEntryXml({ content: "hello" });
      expect(xml).toContain("<content>hello</content>");
      expect(xml).not.toContain('type="');
    });

    it("an empty body is still written", () => {
      expect(buildEntryXml({ content: "" })).toContain("<content></content>");
    });
  });

  describe("escaping", () => {
    it("&, < and > in the title", () => {
      expect(buildEntryXml({ title: "a & b <c>" })).toContain("<title>a &amp; b &lt;c&gt;</title>");
    });

    it("&, < and > in the content", () => {
      expect(buildEntryXml({ content: "1 < 2 && 3 > 2" })).toContain(
        "<content>1 &lt; 2 &amp;&amp; 3 &gt; 2</content>",
      );
    });

    it("a double quote in a category term", () => {
      expect(buildEntryXml({ categories: ['weird"term'] })).toContain(
        '<category term="weird&quot;term" />',
      );
    });

    it("markup in a category term", () => {
      expect(buildEntryXml({ categories: ["a&b<c"] })).toContain(
        '<category term="a&amp;b&lt;c" />',
      );
    });

    it("a double quote in the content type", () => {
      expect(buildEntryXml({ content: "x", contentType: 'a"b' as never })).toContain(
        '<content type="a&quot;b">x</content>',
      );
    });

    it("markup in the author name, updated and custom URL", () => {
      const xml = buildEntryXml({ authorName: "a&b", updated: "x<y", customUrl: "s&t" });
      expect(xml).toContain("<author><name>a&amp;b</name></author>");
      expect(xml).toContain("<updated>x&lt;y</updated>");
      expect(xml).toContain("<hatenablog:custom-url>s&amp;t</hatenablog:custom-url>");
    });

    it.each([
      ["title", { title: "bad\u0000" }],
      ["author name", { authorName: "bad\u0001" }],
      ["content", { content: "bad\u0008" }],
      ["updated", { updated: "bad\u000B" }],
      ["category term", { categories: ["bad\u000C"] }],
      ["custom URL", { customUrl: "bad￾" }],
    ])("a character forbidden by XML 1.0 in the %s", (_field, payload) => {
      expect(() => buildEntryXml(payload)).toThrow(/XML 1\.0/);
    });
  });

  it("round-trips through parseEntry for the fields we supplied", () => {
    const xml = buildEntryXml(
      {
        title: "新しい記事",
        authorName: "example_user",
        content: "# 見出し\n\n本文",
        contentType: "text/x-markdown",
        categories: ["技術", "テスト"],
        control: { draft: true, preview: false, scheduled: false },
        updated: "2026-04-18T12:00:00+09:00",
        customUrl: "my-slug",
      },
      { creating: true },
    );
    // parseEntry requires an id and an edit link. Inject them so we can
    // round-trip purely at the XML layer.
    const responseXml = xml.replace(
      "  <title>",
      '  <id>tag:example,2026:99</id>\n  <link rel="edit" href="https://example/atom/entry/99" />\n  <title>',
    );
    const parsed = parseEntry(responseXml);
    expect({
      title: parsed.title,
      authorName: parsed.authorName,
      content: parsed.content,
      contentType: parsed.contentType,
      categories: parsed.categories,
      control: parsed.control,
      updated: parsed.updated,
      customUrl: parsed.customUrl,
    }).toEqual({
      title: "新しい記事",
      authorName: "example_user",
      content: "# 見出し\n\n本文",
      contentType: "text/x-markdown",
      categories: ["技術", "テスト"],
      control: { draft: true, preview: false, scheduled: false },
      updated: "2026-04-18T12:00:00+09:00",
      customUrl: "my-slug",
    });
  });
});

describe("buildPageXml", () => {
  it("a creating payload has no category and no scheduled element", () => {
    expect(
      buildPageXml(
        {
          title: "ページ",
          content: "本文",
          contentType: "text/x-markdown",
          customUrl: "about",
          control: { draft: false, preview: false },
        },
        { creating: true },
      ),
    ).toEqual(
      [
        '<?xml version="1.0" encoding="utf-8"?>',
        ENTRY_OPEN,
        "  <title>ページ</title>",
        '  <content type="text/x-markdown">本文</content>',
        "  <app:control>",
        "    <app:draft>no</app:draft>",
        "    <app:preview>no</app:preview>",
        "  </app:control>",
        "  <hatenablog:custom-url>about</hatenablog:custom-url>",
        "</entry>",
      ].join("\n"),
    );
  });

  it("an empty creating payload still gets the default control block", () => {
    expect(buildPageXml({}, { creating: true })).toContain(
      "  <app:control>\n    <app:draft>no</app:draft>\n    <app:preview>no</app:preview>\n  </app:control>",
    );
  });

  it("an empty update payload", () => {
    expect(buildPageXml({})).toEqual(
      ['<?xml version="1.0" encoding="utf-8"?>', ENTRY_OPEN, "</entry>"].join("\n"),
    );
  });

  it("a categories or scheduled value smuggled past the type system is dropped", () => {
    const smuggled = {
      title: "t",
      categories: ["x"],
      control: { draft: true, scheduled: true },
    } as never;
    const xml = buildPageXml(smuggled);
    expect(xml).not.toContain("<category ");
    expect(xml).not.toContain("<hatenablog:scheduled>");
    expect(xml).toContain("<app:draft>yes</app:draft>");
  });

  it("only the preview flag in an update", () => {
    expect(buildPageXml({ control: { preview: true } })).toContain(
      "  <app:control>\n    <app:preview>yes</app:preview>\n  </app:control>",
    );
  });

  it("the optional author and updated fields", () => {
    const xml = buildPageXml({
      authorName: "example_user",
      updated: "2026-08-24T22:00:00+09:00",
      control: { draft: true },
    });
    expect(xml).toContain("<author><name>example_user</name></author>");
    expect(xml).toContain("<updated>2026-08-24T22:00:00+09:00</updated>");
    expect(xml).toContain("<app:draft>yes</app:draft>");
  });

  it("a character forbidden by XML 1.0", () => {
    expect(() => buildPageXml({ title: "bad\u0000title" })).toThrow(/XML 1\.0/);
  });
});
