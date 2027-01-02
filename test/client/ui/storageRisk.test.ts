import { describe, expect, test } from "vitest";
import {
  installHintTexts,
  persistenceMessage,
} from "../../../src/client/ui/messages";

// Safari can remove what a site stored when it is not used for a while. These records are about
// things that are looked up rarely, so the person has to be told, not just advised.
describe("telling that records in a browser can be removed", () => {
  test("the iPhone advice says they can be removed when it is not opened for a while", () => {
    expect(installHintTexts("ios-steps").body).toMatch(
      /열지 않으면.*지울 수 있어요/,
    );
  });

  test.each(["denied", "unsupported"] as const)(
    "the settings say so when keeping is %s",
    (result) => {
      expect(persistenceMessage(result)).toContain("지워질 수 있어요");
    },
  );
});
