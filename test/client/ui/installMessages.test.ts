import { describe, expect, test } from "vitest";
import { installHintTexts } from "../../../src/client/ui/messages";

const SHOWN = [
  "ios-steps",
  "install-button",
  "android-menu",
  "open-in-browser",
  "safari-dock",
] as const;

describe("installHintTexts", () => {
  test("every hint that is shown has a title and a body of its own", () => {
    const all = SHOWN.map((hint) => installHintTexts(hint));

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

  test("the Safari hint names the menu and the Dock entry", () => {
    const { body } = installHintTexts("safari-dock");

    expect(body).toContain("Dock");
    expect(body).toContain("파일");
  });

  test("the install button speaks of an app, not only of a phone's home screen, because it is also shown on computers", () => {
    const { title, body } = installHintTexts("install-button");

    expect(`${title}${body}`).not.toContain("홈 화면");
  });

  test("a computer's hints never warn about moving records: the tab and the app share one store there", () => {
    for (const hint of ["install-button", "safari-dock"] as const) {
      expect(installHintTexts(hint, true)).toEqual(
        installHintTexts(hint, false),
      );
    }
  });

  test("the chat-app hint says to open the link in another browser", () => {
    expect(installHintTexts("open-in-browser").body).toContain("브라우저");
  });

  test.each(["ios-steps", "open-in-browser"] as const)(
    "%s warns a person who already saved things: back up first, then load it in the new place",
    (hint) => {
      const { body } = installHintTexts(hint, true);

      expect(body).toContain("백업");
      expect(body).toContain("불러오");
    },
  );

  test.each(["ios-steps", "open-in-browser"] as const)(
    "%s says nothing about a backup to a person who has saved nothing yet",
    (hint) => {
      expect(installHintTexts(hint, false).body).not.toContain("백업");
      expect(installHintTexts(hint).body).not.toContain("백업");
    },
  );

  test("the warning says the records are kept apart, not that they are lost", () => {
    const { body } = installHintTexts("ios-steps", true);

    expect(body).toContain("따로");
    expect(body).not.toMatch(/사라|지워져요\.? *$/);
  });

  test.each(["install-button", "android-menu"] as const)(
    "%s is the same with or without saved records, because Chrome keeps one store for the tab and the app",
    (hint) => {
      expect(installHintTexts(hint, true)).toEqual(
        installHintTexts(hint, false),
      );
    },
  );

  test("the install button has its own label", () => {
    expect(installHintTexts("install-button").action).toBeDefined();
    expect(installHintTexts("ios-steps").action).toBeUndefined();
  });
});
