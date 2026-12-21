import { describe, expect, test } from "vitest";
import {
  errorMessage,
  fileErrorMessage,
  imageErrorMessage,
} from "../../../src/client/ui/viewModel";
import type { PhotoRules } from "../../../src/shared/config";
import { BYTES_PER_MEGABYTE } from "../../../src/shared/domain/photos";

describe("messages follow the limits they are given", () => {
  test("a too-long name message names the limit", () => {
    expect(errorMessage("TOO_LONG", { nameMaxLength: 7 })).toContain("7");
    expect(errorMessage("PLACE_NAME_TOO_LONG", { nameMaxLength: 7 })).toContain(
      "7",
    );
    expect(errorMessage("TOO_LONG", { nameMaxLength: 7 })).not.toContain("100");
  });

  test("a too-big file message names the limit in megabytes", () => {
    const rules: PhotoRules = {
      maxSide: 100,
      maxFileBytes: 5 * BYTES_PER_MEGABYTE,
    };
    expect(fileErrorMessage("TOO_BIG", rules)).toContain("5MB");
    expect(imageErrorMessage("TOO_BIG", rules)).toContain("5MB");
    expect(fileErrorMessage("TOO_BIG", rules)).not.toContain("30MB");
  });
});
