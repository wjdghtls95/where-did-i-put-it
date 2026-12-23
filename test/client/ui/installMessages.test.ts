import { describe, expect, test } from "vitest";
import { installHintTexts } from "../../../src/client/ui/messages";

const SHOWN = [
  "ios-steps",
  "install-button",
  "android-menu",
  "open-in-browser",
] as const;

describe("installHintTexts", () => {
  test("every hint that is shown has a title and a body of its own", () => {
    const all = SHOWN.map(installHintTexts);

    expect(new Set(all.map((t) => t.title)).size).toBe(SHOWN.length);
    expect(new Set(all.map((t) => t.body)).size).toBe(SHOWN.length);
    for (const { title, body } of all) {
      expect(title.length).toBeGreaterThan(0);
      expect(body.length).toBeGreaterThan(0);
    }
  });

  test("the iPhone steps name the share button and the 'add to home screen' entry", () => {
    const { body } = installHintTexts("ios-steps");

    expect(body).toContain("공유");
    expect(body).toContain("홈 화면에 추가");
  });

  test("the Android menu hint names the menu entry", () => {
    expect(installHintTexts("android-menu").body).toMatch(
      /앱 설치|홈 화면에 추가/,
    );
  });

  test("the chat-app hint says to open the link in another browser", () => {
    expect(installHintTexts("open-in-browser").body).toContain("브라우저");
  });

  test("the install button has its own label", () => {
    expect(installHintTexts("install-button").action).toBeDefined();
    expect(installHintTexts("ios-steps").action).toBeUndefined();
  });
});
