import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { clientConfig } from "../../src/client/config";

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const text = (path: string) => readFileSync(root(path), "utf8");

type Manifest = {
  name?: string;
  short_name?: string;
  display?: string;
  start_url?: string;
  scope?: string;
  theme_color?: string;
  background_color?: string;
  icons?: { src: string; sizes: string; type: string; purpose?: string }[];
};
const manifest = (): Manifest =>
  JSON.parse(text("public/manifest.webmanifest"));

/** Width and height written in a PNG file's header, or undefined when it is not a PNG. */
function pngSize(path: string): { width: number; height: number } | undefined {
  const bytes = readFileSync(root(path));
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((b, i) => bytes[i] === b)) {
    return undefined;
  }
  const at = (i: number) => bytes[i] ?? 0;
  const word = (i: number) =>
    at(i) * 2 ** 24 + at(i + 1) * 2 ** 16 + at(i + 2) * 2 ** 8 + at(i + 3);
  return { width: word(16), height: word(20) };
}

describe("web app manifest", () => {
  test("has a name, a standalone display mode and colors", () => {
    const m = manifest();
    expect(m.name).toBe("제자리");
    expect(m.short_name?.length).toBeGreaterThan(0);
    expect(m.display).toBe("standalone");
    expect(m.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(m.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  test("start_url and scope are relative, so it works under a GitHub Pages sub-path", () => {
    const m = manifest();
    for (const value of [m.start_url, m.scope]) {
      expect(value).toBeDefined();
      expect(value).not.toMatch(/^([a-z]+:)?\/\//i);
      expect(value?.startsWith("/")).toBe(false);
    }
  });

  test("lists 192 and 512 icons whose files exist and have exactly those sizes", () => {
    const icons = manifest().icons ?? [];
    for (const size of [192, 512]) {
      const icon = icons.find((i) => i.sizes === `${size}x${size}`);
      expect(icon, `icon ${size}`).toBeDefined();
      expect(icon?.type).toBe("image/png");
      const path = `public/${icon?.src}`;
      expect(existsSync(root(path)), path).toBe(true);
      expect(pngSize(path)).toEqual({ width: size, height: size });
    }
  });

  test("has a 512 icon declared for Android's round and rounded shapes, on its own entry", () => {
    // Android cuts an icon to a shape of the phone's choice. An icon declared "maskable" fills the
    // whole square and keeps its picture inside the middle 80%, so nothing important is cut off.
    // (The pin in icon.svg stays within that middle circle.)
    const icons = manifest().icons ?? [];
    const maskable = icons.filter((i) => i.purpose === "maskable");

    expect(maskable).toHaveLength(1);
    expect(maskable[0]?.sizes).toBe("512x512");
    expect(maskable[0]?.type).toBe("image/png");
    expect(existsSync(root(`public/${maskable[0]?.src}`))).toBe(true);
    expect(pngSize(`public/${maskable[0]?.src}`)).toEqual({
      width: 512,
      height: 512,
    });
  });

  test("the ordinary icons are not also marked maskable, because a combined entry is cropped when it should not be", () => {
    const ordinary = (manifest().icons ?? []).filter(
      (i) => i.purpose !== "maskable",
    );

    expect(ordinary.length).toBeGreaterThanOrEqual(2);
    for (const icon of ordinary) {
      expect(icon.purpose ?? "any").toBe("any");
    }
  });
});

describe("index.html for the home screen", () => {
  const html = () => text("index.html");

  test("links the manifest and a 180x180 apple-touch-icon that exists", () => {
    expect(html()).toMatch(
      /<link[^>]+rel="manifest"[^>]+manifest\.webmanifest/,
    );
    const match = html().match(
      /<link[^>]+rel="apple-touch-icon"[^>]+href="([^"]+)"/,
    );
    expect(match).not.toBeNull();
    const path = `public/${(match?.[1] ?? "").replace(/^\.?\//, "")}`;
    expect(existsSync(root(path)), path).toBe(true);
    expect(pngSize(path)).toEqual({ width: 180, height: 180 });
  });

  test("asks iOS to open it as a full-screen home screen app", () => {
    expect(html()).toMatch(
      /<meta[^>]+name="apple-mobile-web-app-capable"[^>]+content="yes"/,
    );
  });

  test("the color of the browser bar in the page is the manifest's theme color, so the app looks the same however it is opened", () => {
    const match = html().match(
      /<meta[^>]+name="theme-color"[^>]+content="([^"]+)"/,
    );

    expect(match?.[1]?.toLowerCase()).toBe(
      manifest().theme_color?.toLowerCase(),
    );
  });

  test("the start screen color is the page's light background, not plain white, so there is no flash", () => {
    // The page background is --bg in the light theme (see style.css).
    const bg = text("src/client/ui/style.css").match(/--bg:\s*(#[0-9a-f]{6})/i);

    expect(bg).not.toBeNull();
    expect(manifest().background_color?.toLowerCase()).toBe(
      bg?.[1]?.toLowerCase(),
    );
  });

  test("the status bar of the home screen app keeps its normal look, since the page handles the safe area itself", () => {
    expect(html()).toMatch(
      /<meta[^>]+name="apple-mobile-web-app-status-bar-style"[^>]+content="default"/,
    );
  });
});

describe("security of the install files", () => {
  const csp = () => {
    const match = text("index.html").match(
      /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/,
    );
    return match?.[1] ?? "";
  };

  test("a Content-Security-Policy is present and does not allow inline or eval code", () => {
    expect(csp()).not.toBe("");
    expect(csp()).not.toContain("unsafe-inline");
    expect(csp()).not.toContain("unsafe-eval");
    expect(csp()).toContain("script-src 'self'");
  });

  test("the only outside address the policy allows is the user's own computer on the tailnet, for sending only", () => {
    const directives = csp()
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean);
    const withAddress = directives.filter((d) => /https?:\/\//.test(d));

    expect(withAddress).toEqual([
      "connect-src 'self' https://*.ts.net:* ws://localhost:*",
    ]);
  });

  test("the tailnet address names any port, because a source without a port means port 443 only", () => {
    // Port 443 of the computer is often taken by another service, so the server answers on another one.
    expect(csp()).toMatch(/https:\/\/\*\.ts\.net:\*/);
    expect(csp()).not.toMatch(/https:\/\/\*\.ts\.net(?!:)/);
  });

  test("the port wildcard is only for the tailnet, never for another address", () => {
    const withPortWildcard = csp().match(/\S+:\*/g) ?? [];

    expect(withPortWildcard.sort()).toEqual([
      "https://*.ts.net:*",
      "ws://localhost:*",
    ]);
  });

  test("no external web address appears in the page or the manifest", () => {
    // The link preview has to name this app's own published address in full. Only those two tags
    // may, and only with that address; nothing on the page loads from them.
    const own = clientConfig.share.publicUrl.replaceAll(".", "\\.");
    const preview = new RegExp(
      `<meta\\s+property="og:(url|image)"\\s+content="${own}[^"]*"\\s*/>`,
      "g",
    );
    const page = text("index.html").replace(csp(), "").replace(preview, "");
    expect(page).not.toMatch(/https?:\/\//);
    expect(text("public/manifest.webmanifest")).not.toMatch(/https?:\/\//);
  });
});
