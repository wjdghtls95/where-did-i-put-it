import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { isStandalone } from "../../../src/client/app/installHint";
import { isNativeApp } from "../../../src/client/app/nativeApp";
import { appLink } from "../../../src/client/app/shareApp";
import { clientConfig } from "../../../src/client/config";
import {
  appPersistenceMessage,
  appStorageMessage,
  backupHintText,
  backupReminderTexts,
  persistenceMessage,
  storageMessage,
} from "../../../src/client/ui/messages";

const inApp = { Capacitor: { isNativePlatform: () => true } };

describe("knowing that this is the installed app", () => {
  test("only the native shell says yes", () => {
    expect(isNativeApp(inApp)).toBe(true);
    expect(isNativeApp({})).toBe(false);
    expect(isNativeApp({ Capacitor: { isNativePlatform: () => false } })).toBe(
      false,
    );
  });

  test("the installed app counts as already on the home screen, so no install hint", () => {
    const display = { navigator: {}, matchMedia: () => ({ matches: false }) };

    expect(isStandalone({ ...display, native: true })).toBe(true);
    expect(isStandalone(display)).toBe(false);
  });
});

describe("the link passed on to a friend", () => {
  const inside = {
    origin: "capacitor://localhost",
    pathname: "/",
    search: "",
    hash: "",
  };

  test("from the app it is the public web address", () => {
    expect(appLink(inside, true)).toBe(clientConfig.share.publicUrl);
    expect(clientConfig.share.publicUrl).toMatch(/^https:\/\//);
  });

  test("from the web it stays the address the page was opened at", () => {
    const web = { ...inside, origin: "https://app.example.com" };

    expect(appLink(web, false)).toBe("https://app.example.com/");
    expect(appLink(inside, false)).toBeUndefined();
  });
});

describe("what the installed app says about keeping records", () => {
  const BROWSER_WORDS = /브라우저|홈 화면|비공개/;

  test("never talks about a browser or the home screen", () => {
    const said = [
      backupHintText(true),
      appStorageMessage("UNAVAILABLE"),
      appPersistenceMessage(),
      backupReminderTexts({ kind: "never" }, true).body,
    ];

    for (const text of said) {
      expect(text).not.toMatch(BROWSER_WORDS);
    }
  });

  test("says that removing the app removes the records", () => {
    expect(appPersistenceMessage()).toContain("앱을 지우면");
    expect(backupHintText(true)).toContain("앱을 지우면");
  });

  test("the web keeps its own words", () => {
    expect(backupHintText(false)).toContain("브라우저");
    expect(persistenceMessage("denied")).toContain("홈 화면");
  });

  test("the page starts with the web wording of the backup hint", () => {
    const page = readFileSync("index.html", "utf8");

    expect(page).toContain('id="backup-hint"');
    expect(page.replace(/\s+/g, " ")).toContain(backupHintText(false));
  });
});
