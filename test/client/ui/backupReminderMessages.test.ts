import { describe, expect, test } from "vitest";
import {
  backupReminderTexts,
  lastBackupLine,
} from "../../../src/client/ui/messages";

const DAY = 24 * 60 * 60 * 1000;
const now = 100 * DAY;

describe("lastBackupLine", () => {
  test("says there has been no backup yet", () => {
    expect(lastBackupLine(undefined, now)).toContain("아직 백업한 적 없어요");
  });

  test("says today for a backup made less than a day ago", () => {
    expect(lastBackupLine(now - DAY + 1, now)).toContain("오늘");
  });

  test("gives the number of days for an older backup", () => {
    expect(lastBackupLine(now - 3 * DAY, now)).toContain("3일 전");
    expect(lastBackupLine(now - 12 * DAY - 5000, now)).toContain("12일 전");
  });

  test("a time in the future is not shown as a date: it reads as no backup", () => {
    expect(lastBackupLine(now + DAY, now)).toContain("아직 백업한 적 없어요");
  });
});

describe("backupReminderTexts", () => {
  test("the two kinds have their own title", () => {
    const never = backupReminderTexts({ kind: "never" });
    const old = backupReminderTexts({ kind: "old", days: 9 });

    expect(never.title).not.toBe(old.title);
  });

  test("an old backup names how long ago it was", () => {
    expect(backupReminderTexts({ kind: "old", days: 9 }).title).toContain(
      "9일",
    );
  });

  test("neither says the records are only on this phone, because a phone paired with a computer also has them there", () => {
    for (const state of [
      { kind: "never" } as const,
      { kind: "old", days: 9 } as const,
    ]) {
      expect(backupReminderTexts(state).body).not.toContain("이 폰에만");
    }
  });

  test("both say that a backup file is what the app can restore from", () => {
    for (const state of [
      { kind: "never" } as const,
      { kind: "old", days: 9 } as const,
    ]) {
      const { body } = backupReminderTexts(state);

      expect(body).toContain("백업 파일");
      expect(body).toContain("되살");
    }
  });

  test("both explain why, and both offer the same way to go and do it", () => {
    for (const state of [
      { kind: "never" } as const,
      { kind: "old", days: 9 } as const,
    ]) {
      const texts = backupReminderTexts(state);

      expect(texts.body).toContain("백업");
      expect(texts.action).toBe(backupReminderTexts({ kind: "never" }).action);
      expect(texts.action.length).toBeGreaterThan(0);
    }
  });
});
