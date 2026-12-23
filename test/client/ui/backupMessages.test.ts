import { describe, expect, test } from "vitest";
import {
  backupErrorMessage,
  backupTooBigMessage,
  deliveredMessage,
  importSummaryMessage,
} from "../../../src/client/ui/messages";

describe("backupErrorMessage", () => {
  test("each kind of problem has its own plain message", () => {
    const codes = [
      "BACKUP_NOT_JSON",
      "BACKUP_NOT_OURS",
      "BACKUP_TOO_NEW",
      "BACKUP_INVALID",
      "FILE_TOO_BIG",
      "READ_FAILED",
    ] as const;

    const messages = codes.map((code) => backupErrorMessage({ code }));

    expect(new Set(messages).size).toBe(codes.length);
    for (const message of messages) {
      expect(message.length).toBeGreaterThan(0);
    }
  });

  test("a damaged file says which part is wrong", () => {
    const message = backupErrorMessage({
      code: "BACKUP_INVALID",
      where: "records[3]",
    });

    expect(message).toContain("records[3]");
  });

  test("a damaged file without a position still gives a message", () => {
    expect(backupErrorMessage({ code: "BACKUP_INVALID" })).not.toContain(
      "undefined",
    );
  });
});

describe("importSummaryMessage", () => {
  test("says there is nothing new when nothing was written", () => {
    const message = importSummaryMessage({
      places: 0,
      records: 0,
      photos: 0,
      skippedRecords: 0,
    });

    expect(message).toContain("새로 가져올 것이 없어요");
  });

  test("gives the number of each kind that was written", () => {
    const message = importSummaryMessage({
      places: 2,
      records: 5,
      photos: 3,
      skippedRecords: 0,
    });

    expect(message).toContain("장소 2");
    expect(message).toContain("물건 5");
    expect(message).toContain("사진 3");
  });

  test("mentions the records that were skipped", () => {
    const message = importSummaryMessage({
      places: 0,
      records: 1,
      photos: 0,
      skippedRecords: 4,
    });

    expect(message).toContain("4");
    expect(message).toContain("건너뛴");
  });

  test("a file whose only content was skipped is not called empty", () => {
    const message = importSummaryMessage({
      places: 0,
      records: 0,
      photos: 0,
      skippedRecords: 2,
    });

    expect(message).not.toContain("새로 가져올 것이 없어요");
    expect(message).toContain("2");
  });
});

describe("backupTooBigMessage", () => {
  test("with photos, it suggests leaving them out", () => {
    expect(backupTooBigMessage(true)).toContain("사진");
  });

  test("without photos, it does not suggest leaving them out again", () => {
    expect(backupTooBigMessage(false)).not.toBe(backupTooBigMessage(true));
    expect(backupTooBigMessage(false)).not.toContain("빼고");
  });
});

describe("deliveredMessage", () => {
  test("has a different message for sent, downloaded and cancelled", () => {
    const messages = (["shared", "downloaded", "cancelled"] as const).map(
      deliveredMessage,
    );

    expect(new Set(messages).size).toBe(3);
  });
});
