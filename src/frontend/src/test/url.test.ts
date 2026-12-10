import { describe, expect, it } from "vitest";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHostConfig } from "../routing/subdomains";
import { isSafeReturnPath, isSafeReturnTarget } from "../utils/url";

describe("isSafeReturnPath", () => {
  it("accepts a same-origin absolute path", () => {
    expect(isSafeReturnPath("/x/group/1/term/2")).toBe(true);
    expect(isSafeReturnPath("/kowalscy/group/12/term/34")).toBe(true);
  });

  it.each<[string, string | null | undefined]>([
    ["missing (null)", null],
    ["missing (undefined)", undefined],
    ["empty", ""],
    ["protocol-relative", "//evil.com/x"],
    ["absolute URL", "https://evil.com"],
    ["backslash after slash", "/\\evil.com"],
    ["leading backslashes", "\\\\evil"],
    ["relative path", "evil"],
    ["tab-smuggled protocol-relative", "/\t/evil.com"],
    ["newline-smuggled protocol-relative", "/\n/evil.com"],
    ["carriage-return-smuggled protocol-relative", "/\r/evil.com"],
    ["whitespace", "/ /evil.com"],
  ])("rejects %s", (_label, value) => {
    expect(isSafeReturnPath(value)).toBe(false);
  });
});

describe("isSafeReturnTarget", () => {
  const gooo = parsePublicHost("https://gooo.pl");
  const lvh = parsePublicHost("http://lvh.me:5174");

  it.each<[string, string, PublicHostConfig]>([
    ["a relative safe path", "/acme/groups?x=1", gooo],
    ["the apex", "https://gooo.pl/search?q=a", gooo],
    ["an own-Organization subdomain", "https://acme.gooo.pl/groups#h", gooo],
    ["upper-case host", "https://ACME.gooo.pl/", gooo],
    ["the configured dev port", "http://acme.lvh.me:5174/items", lvh],
  ])("accepts %s", (_label, value, config) => {
    expect(isSafeReturnTarget(value, config)).toBe(true);
  });

  it.each<[string, string | null, PublicHostConfig]>([
    ["missing", null, gooo],
    ["an absolute URL with the feature off", "https://gooo.pl/x", DISABLED_PUBLIC_HOST],
    ["another site", "https://evil.test/x", gooo],
    ["a look-alike host", "https://gooo.pl.evil.test/x", gooo],
    ["a reserved label", "https://mail.gooo.pl/x", gooo],
    ["a multi-level label", "https://a.b.gooo.pl/x", gooo],
    ["the wrong scheme", "http://acme.gooo.pl/x", gooo],
    ["a javascript URL", "javascript:alert(1)", gooo],
    ["the wrong port", "https://acme.gooo.pl:8443/x", gooo],
    ["a missing dev port", "http://acme.lvh.me/x", lvh],
    ["userinfo", "https://user@acme.gooo.pl/x", gooo],
    ["empty userinfo", "https://@acme.gooo.pl/x", gooo],
    ["a control character", "https://acme.gooo.pl/\tx", gooo],
    ["a tab-smuggled host", "https://ev\til.gooo.pl/x", gooo],
    ["a backslash", "https://acme.gooo.pl\\@evil.test/x", gooo],
  ])("rejects %s", (_label, value, config) => {
    expect(isSafeReturnTarget(value, config)).toBe(false);
  });
});
