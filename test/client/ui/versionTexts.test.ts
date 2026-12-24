import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { versionTexts } from "../../../src/client/ui/messages";

const html = readFileSync(
  new URL("../../../index.html", import.meta.url),
  "utf8",
);

describe("versionTexts", () => {
  test("a beta says it is a beta and asks for a backup, with the version in it", () => {
    const { badge, note } = versionTexts({ label: "0.1.0-beta.1", beta: true });

    expect(badge).toBe("베타");
    expect(note).toContain("0.1.0-beta.1");
    expect(note).toContain("베타");
    expect(note).toContain("백업");
  });

  test("a finished version has no badge and only names the version", () => {
    const { badge, note } = versionTexts({ label: "1.0.0", beta: false });

    expect(badge).toBe("");
    expect(note).toContain("1.0.0");
    expect(note).not.toContain("베타");
  });

  test("a build that did not say its version shows no line at all", () => {
    expect(versionTexts({ label: "", beta: false })).toEqual({
      badge: "",
      note: "",
    });
  });

  test("uses plain words: no technical terms", () => {
    const all = JSON.stringify(
      versionTexts({ label: "0.1.0-beta.1", beta: true }),
    );

    expect(all).not.toMatch(/서버|토큰|IndexedDB|PWA|캐시|빌드/);
  });
});

describe("the places the version is shown", () => {
  test("the badge is in the title line and starts hidden", () => {
    const top = html.slice(html.indexOf("<h1>"), html.indexOf("</h1>"));

    expect(top).toMatch(/id="beta-badge"[^>]*\bhidden\b/);
  });

  test("the version line is the last thing in settings", () => {
    const settings = html.slice(
      html.indexOf('id="view-settings"'),
      html.indexOf("</main>"),
    );

    expect(settings.lastIndexOf('id="app-version"')).toBeGreaterThan(
      settings.lastIndexOf("</details>"),
    );
  });

  test("the badge is really not drawn when hidden (a display rule would otherwise win)", () => {
    const css = readFileSync(
      new URL("../../../src/client/ui/style.css", import.meta.url),
      "utf8",
    );

    expect(css).toMatch(/\.badge\[hidden\]\s*\{\s*display:\s*none/);
  });
});
