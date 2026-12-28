import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { moveErrorMessage, moveTexts } from "../../../src/client/ui/messages";
import { sharedConfig } from "../../../src/shared/config";

describe("moveTexts", () => {
  test("names the item in the question, so a person knows which one is moving", () => {
    expect(moveTexts("아끼는 볼펜").ask).toContain("아끼는 볼펜");
  });

  test("has a button to move, one to stay, a field label and lines for failure and a stale list", () => {
    const { label, confirm, cancel, placeholder, failed, changedNotRedrawn } =
      moveTexts("볼펜");

    for (const text of [
      label,
      confirm,
      cancel,
      placeholder,
      failed,
      changedNotRedrawn,
    ]) {
      expect(text.length).toBeGreaterThan(0);
    }
    expect(cancel).not.toBe(confirm);
  });

  test("the line for a stale list says it was moved, and does not say it failed", () => {
    const { changedNotRedrawn, failed } = moveTexts("볼펜");

    expect(changedNotRedrawn).toContain("옮겼어요");
    expect(changedNotRedrawn).not.toBe(failed);
    expect(changedNotRedrawn).not.toContain("못");
  });

  test("the name is shown as text, and the message adds no markup", () => {
    expect(moveTexts("<b>x</b>").ask).toContain("<b>x</b>");
    expect(JSON.stringify(moveTexts("볼펜"))).not.toMatch(/<[a-z]/i);
  });

  test("uses plain words: no technical terms", () => {
    expect(JSON.stringify(moveTexts("볼펜"))).not.toMatch(
      /서버|토큰|IndexedDB|PWA|캐시|id/,
    );
  });
});

describe("moveErrorMessage", () => {
  test("has a different, non-empty message for every reason a move is refused", () => {
    const reasons = [
      "RECORD_NOT_FOUND",
      "PLACE_REQUIRED",
      "PLACE_NAME_TOO_LONG",
      "SAME_PLACE",
    ] as const;
    const messages = reasons.map((r) => moveErrorMessage(r));

    for (const message of messages) {
      expect(message.length).toBeGreaterThan(0);
    }
    expect(new Set(messages).size).toBe(reasons.length);
  });

  test("the too-long message states the limit from the settings, so it cannot go out of date", () => {
    expect(moveErrorMessage("PLACE_NAME_TOO_LONG")).toContain(
      String(sharedConfig.limits.nameMaxLength),
    );
    expect(
      moveErrorMessage("PLACE_NAME_TOO_LONG", {
        ...sharedConfig.limits,
        nameMaxLength: 7,
      }),
    ).toContain("7자");
  });

  test("tells a person who tries the same place that it is already there", () => {
    expect(moveErrorMessage("SAME_PLACE")).toContain("이미");
  });
});

describe("the move form's look", () => {
  const css = readFileSync(
    new URL("../../../src/client/ui/style.css", import.meta.url),
    "utf8",
  );

  test("the question row is really not drawn when hidden", () => {
    expect(css).toMatch(/\.move-ask\[hidden\]/);
  });

  test("the two card buttons sit on one row", () => {
    expect(css).toMatch(/\.item-actions\s*\{[^}]*display:\s*flex/);
  });
});
