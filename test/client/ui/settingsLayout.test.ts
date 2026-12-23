import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const html = readFileSync(
  new URL("../../../index.html", import.meta.url),
  "utf8",
);

/** The text between `<details ...>` and its closing tag that holds the element with this id. */
function detailsHolding(id: string): string | undefined {
  const blocks = [...html.matchAll(/<details[\s\S]*?<\/details>/g)].map(
    (m) => m[0],
  );

  return blocks.find((block) => block.includes(`id="${id}"`));
}

describe("the settings screen", () => {
  test("the settings for sending to your own computer are folded away under an advanced heading", () => {
    for (const id of [
      "pair-link",
      "pair-connect",
      "connection-status",
      "sync-status",
      "sync-now",
    ]) {
      expect(detailsHolding(id), id).toBeDefined();
    }
    expect(detailsHolding("pair-link")).toMatch(/<summary[^>]*>[\s\S]*고급/);
  });

  test("it is closed when the page is first built", () => {
    expect(detailsHolding("pair-link")).not.toMatch(/<details[^>]*\bopen\b/);
  });

  test("the backup card is not folded away: it is the thing most people need", () => {
    for (const id of ["backup-export", "backup-import", "backup-last"]) {
      expect(html, id).toContain(`id="${id}"`);
      expect(detailsHolding(id), id).toBeUndefined();
    }
  });

  test("the card that passes the app on to a friend is in settings, open to everyone, with its link field", () => {
    for (const id of [
      "share-app-card",
      "share-app-link",
      "share-app-button",
      "share-app-status",
    ]) {
      expect(html, id).toContain(`id="${id}"`);
      expect(detailsHolding(id), id).toBeUndefined();
    }
    expect(html).toMatch(/<input[^>]*id="share-app-link"[^>]*\breadonly\b/);
  });

  test("the card that asks for a backup is on the find screen, and starts hidden", () => {
    expect(html).toMatch(/<aside[^>]*id="backup-reminder"[^>]*\bhidden\b/);
    const find = html.slice(
      html.indexOf('id="view-find"'),
      html.indexOf('id="view-add"'),
    );
    const bar = html.slice(0, html.indexOf('id="view-find"'));

    // Above the screens, next to the install hint, so one place holds every notice.
    expect(bar).toContain('id="backup-reminder"');
    expect(find).not.toContain('id="backup-reminder"');
  });
});
