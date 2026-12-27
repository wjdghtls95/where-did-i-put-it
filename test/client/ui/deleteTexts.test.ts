import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { deleteTexts } from "../../../src/client/ui/messages";

describe("deleteTexts", () => {
  test("names the item in the question, so a person knows which one goes", () => {
    expect(deleteTexts("아끼는 볼펜").ask).toContain("아끼는 볼펜");
  });

  test("the question says what happens to the place and the photos", () => {
    expect(deleteTexts("볼펜").ask).toContain("장소");
  });

  test("has a button to delete, one to stay, and a line for when it fails", () => {
    const { label, confirm, cancel, failed } = deleteTexts("볼펜");

    for (const text of [label, confirm, cancel, failed]) {
      expect(text.length).toBeGreaterThan(0);
    }
    expect(cancel).not.toBe(confirm);
  });

  test("the name is shown as text, never read as markup", () => {
    // The name goes through textContent; the message itself must not add any markup.
    expect(deleteTexts("<b>x</b>").ask).toContain("<b>x</b>");
    expect(JSON.stringify(deleteTexts("볼펜"))).not.toMatch(/<[a-z]/i);
  });

  test("uses plain words: no technical terms", () => {
    expect(JSON.stringify(deleteTexts("볼펜"))).not.toMatch(
      /서버|토큰|IndexedDB|PWA|캐시|삭제 표시|deletedAt/,
    );
  });
});

describe("the delete button's look", () => {
  const css = readFileSync(
    new URL("../../../src/client/ui/style.css", import.meta.url),
    "utf8",
  );

  test("the question row is really not drawn when hidden", () => {
    expect(css).toMatch(/\.delete-ask\[hidden\]\s*\{\s*display:\s*none/);
  });

  test("the button that deletes is marked as dangerous, not drawn like the others", () => {
    expect(css).toMatch(/\.danger\s*\{[^}]*color:/);
  });
});
