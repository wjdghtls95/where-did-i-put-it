import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { installHintTexts } from "../../../src/client/ui/messages";

const html = readFileSync(
  new URL("../../../index.html", import.meta.url),
  "utf8",
);

/** The words on the button with this id, without the drawing beside them. */
const label = (id: string) =>
  new RegExp(`id="${id}"[^>]*>\\s*([^<]+?)\\s*<`).exec(html)?.[1] ?? "";

describe("the advice about moving records names the buttons as they are written", () => {
  test.each(["ios-steps", "open-in-browser", "safari-dock"] as const)(
    "%s",
    (hint) => {
      const { body } = installHintTexts(hint, true);

      expect(label("backup-export")).not.toBe("");
      expect(body).toContain(`“${label("backup-export")}”`);
      expect(body).toContain(`“${label("backup-import")}”`);
    },
  );
});
