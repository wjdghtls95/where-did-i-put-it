import { describe, expect, test } from "vitest";
import { clientConfig } from "../../../src/client/config";
import {
  shareResultMessage,
  shareTexts,
} from "../../../src/client/ui/messages";

describe("shareTexts", () => {
  test("gives a title, and words that say what the app is and that nothing has to be installed first", () => {
    const { title, text } = shareTexts();

    expect(title).toBe("어디뒀지");
    expect(text).toContain("물건");
    expect(text).toContain("링크");
  });

  test("never names the sender or anything that belongs to a person", () => {
    const { title, text } = shareTexts();

    expect(`${title}${text}`).not.toMatch(/@|https?:|\d{3,}/);
  });

  test("is short enough to read in a chat bubble", () => {
    expect(shareTexts().text.length).toBeLessThanOrEqual(
      clientConfig.share.maxTextLength,
    );
  });
});

describe("shareResultMessage", () => {
  test("each outcome has its own message", () => {
    const messages = (["shared", "copied", "cancelled", "failed"] as const).map(
      (r) => shareResultMessage(r),
    );

    expect(new Set(messages).size).toBe(4);
  });

  test("a failure tells the person how to go on by hand", () => {
    expect(shareResultMessage("failed")).toContain("복사");
  });

  test("a failure points at the link field where it really is: above the message, not below", () => {
    const message = shareResultMessage("failed");

    expect(message).toContain("위");
    expect(message).not.toContain("아래");
  });

  test("a copy says that the link was copied, so the person knows to paste it", () => {
    expect(shareResultMessage("copied")).toContain("붙여");
  });

  test("a closed share sheet says nothing alarming", () => {
    expect(shareResultMessage("cancelled")).not.toMatch(/실패|오류|못/);
  });
});
