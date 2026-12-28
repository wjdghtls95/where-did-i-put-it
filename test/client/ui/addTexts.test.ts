import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { addTexts, toward } from "../../../src/client/ui/messages";

const html = readFileSync(
  new URL("../../../index.html", import.meta.url),
  "utf8",
);

describe("toward", () => {
  test.each([
    ["선반", "선반으로"],
    ["옷장", "옷장으로"],
    ["서랍", "서랍으로"],
    ["바구니", "바구니로"],
    ["거실", "거실로"],
    ["box", "box(으)로"],
    ["서랍 2", "서랍 2(으)로"],
  ])("%s -> %s", (name, expected) => {
    expect(toward(name)).toBe(expected);
  });
});

describe("addTexts", () => {
  test("names the question of each step", () => {
    expect(addTexts.title.where).toBe("어디에 뒀나요");
    expect(addTexts.title.new).toBe("새 장소");
    expect(addTexts.title.what).toBe("무엇을 뒀나요");
  });
});

describe("the page for putting something away", () => {
  const add = html.slice(
    html.indexOf('id="view-add"'),
    html.indexOf('id="view-settings"'),
  );

  test.each(["step-where", "step-new", "step-what"])("has %s", (id) => {
    expect(add).toContain(`id="${id}"`);
  });

  test("asks for the place before the thing", () => {
    expect(add.indexOf('id="step-where"')).toBeLessThan(
      add.indexOf('id="item-name"'),
    );
  });

  test("can save and go on with the same place", () => {
    expect(add).toContain('id="save-more"');
  });

  test("says that something was saved on the first screen", () => {
    expect(html).toMatch(/<p[^>]*id="toast"[^>]*role="status"/);
  });
});
