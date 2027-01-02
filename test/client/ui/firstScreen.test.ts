import { describe, expect, test } from "vitest";
import { onboardingTexts } from "../../../src/client/ui/messages";

// A stranger lands here first, from a link.
describe("the first screen of a new visitor", () => {
  test("says what the app is for", () => {
    expect(onboardingTexts.whereSub).toMatch(/어디 뒀는지.*사진.*앱/);
  });
});
