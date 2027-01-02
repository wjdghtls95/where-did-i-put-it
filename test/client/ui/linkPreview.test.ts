import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { clientConfig } from "../../../src/client/config";

const root = new URL("../../../", import.meta.url);
const page = readFileSync(new URL("index.html", root), "utf8");

function meta(key: string): string {
  const tag = page.match(
    new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]*)"`),
  );

  return tag?.[1] ?? "";
}

// What a chat or a community board shows under a pasted link.
describe("the preview of a shared link", () => {
  test.each(["description", "og:title", "og:description"])("has %s", (key) => {
    expect(meta(key)).not.toBe("");
  });

  test("points at the published address and at a picture that is there", () => {
    const { publicUrl } = clientConfig.share;
    expect(meta("og:url")).toBe(publicUrl);
    expect(meta("og:image").startsWith(publicUrl)).toBe(true);
    const file = meta("og:image").slice(publicUrl.length);
    expect(existsSync(new URL(`public/${file}`, root))).toBe(true);
  });
});
