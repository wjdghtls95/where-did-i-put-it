import { describe, expect, test } from "vitest";
import {
  installHintParts,
  installHintTexts,
} from "../../../src/client/ui/messages";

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

  test("the install button does not warn about moving records: Chrome keeps one store for the tab and the app", () => {
    expect(installHintTexts("install-button", true)).toEqual(
      installHintTexts("install-button", false),
    );
  });

  test("the Dock steps warn a person who already saved things: Safari keeps the Dock app's records apart", () => {
    const { body } = installHintTexts("safari-dock", true);

    expect(body).toContain("백업");
    expect(body).toContain("불러오");
    expect(body).toContain("Dock");
    expect(body).toContain("따로");
  });

  test("the Dock steps say what to do if the menu entry is not there: this Mac cannot do it", () => {
    const { body } = installHintTexts("safari-dock");

    expect(body).toContain("Sonoma");
    expect(body).toContain("없으면");
  });

  test("the Dock note states that the two keep their records apart, which Apple's page says, not that they may", () => {
    const { body } = installHintTexts("safari-dock", true);

    expect(body).toContain("따로 저장해요");
    expect(body).not.toContain("저장할 수 있어요");
  });

  test("the Dock steps say nothing about a backup to a person who has saved nothing yet", () => {
    expect(installHintTexts("safari-dock", false).body).not.toContain("백업");
  });

  test("the note names the place the person goes to, so each hint says its own thing", () => {
    const dock = installHintTexts("safari-dock", true).body;
    const phone = installHintTexts("ios-steps", true).body;

    expect(dock).not.toContain("홈 화면 앱");
    expect(phone).not.toContain("Dock");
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

describe("installHintParts", () => {
  test.each(["ios-steps", "open-in-browser", "safari-dock"] as const)(
    "%s keeps the backup note apart from the steps, for a person who has saved things",
    (hint) => {
      const { body, note } = installHintParts(hint, true);

      expect(note).toContain("백업");
      expect(body).not.toContain("백업");
    },
  );

  test.each(SHOWN)(
    "%s has no note for a person who has saved nothing",
    (hint) => {
      expect(installHintParts(hint, false).note).toBeUndefined();
      expect(installHintParts(hint).note).toBeUndefined();
    },
  );

  test.each(["install-button", "android-menu"] as const)(
    "%s never has a note: nothing moves the person somewhere new",
    (hint) => {
      expect(installHintParts(hint, true).note).toBeUndefined();
    },
  );

  test.each(SHOWN)(
    "%s: the one text is the steps and the note joined, so nothing is lost by splitting",
    (hint) => {
      for (const saved of [false, true]) {
        const { body, note } = installHintParts(hint, saved);

        expect(installHintTexts(hint, saved).body).toBe(
          note === undefined ? body : `${body} ${note}`,
        );
      }
    },
  );
});
