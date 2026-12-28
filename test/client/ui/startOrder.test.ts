import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const main = readFileSync(
  new URL("../../../src/client/ui/main.ts", import.meta.url),
  "utf8",
);

/** The text of `start()`, which opens the storage and builds the parts of the page. */
const startBody = (() => {
  const at = main.indexOf("async function start()");

  return main.slice(at);
})();

describe("what start() does first", () => {
  test("listens for Chrome's install offer before the first await", () => {
    // Chrome can send the offer while the storage is still opening. An offer that nobody was
    // listening for is lost, and the person would then see menu steps instead of the button.
    const listening = startBody.indexOf("createInstallOffer(");
    const firstWait = startBody.indexOf("await ");

    expect(listening).toBeGreaterThan(-1);
    expect(firstWait).toBeGreaterThan(-1);
    expect(listening).toBeLessThan(firstWait);
  });

  test("takes a pairing link out of the address before the first await", () => {
    // The one-time code must leave the address bar and the history at once.
    const taking = startBody.indexOf("takeLinkFromAddress(");
    const firstWait = startBody.indexOf("await ");

    expect(taking).toBeGreaterThan(-1);
    expect(taking).toBeLessThan(firstWait);
  });

  test("hands the same offer to the screen that shows the install hint", () => {
    expect(startBody).toMatch(/setupInstallHint\([\s\S]*installOffer/);
  });

  test("cleans items an older version deleted whole, before sending starts, and a failure there does not stop the start", () => {
    const cleaning = startBody.indexOf("forgetDeleted()");
    const sending = startBody.indexOf("auto.start()");

    expect(cleaning).toBeGreaterThan(-1);
    expect(cleaning).toBeLessThan(sending);
    // Inside runIndependently, so a store that refuses never keeps the app from opening.
    expect(startBody.slice(cleaning - 120, cleaning)).toContain(
      "runIndependently",
    );
  });

  test("cleans them before anything can send: before the connection is restored and before listening for the phone coming online", () => {
    // Coming online or back to the screen sends the queue, and a deleted item's old name and photo
    // must not go out first.
    const cleaning = startBody.indexOf("forgetDeleted()");

    expect(cleaning).toBeLessThan(
      startBody.indexOf("restoreConnectionSafely("),
    );
    expect(cleaning).toBeLessThan(startBody.indexOf("auto.listen()"));
  });
});
