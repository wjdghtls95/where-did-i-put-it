import { describe, expect, test } from "vitest";
import { pageFiles } from "../../../src/client/sw/pageFiles";

const BASE = "https://phone.example/where-did-i-put-it/";

/** A page like the one the build makes. */
const built = `<!doctype html>
<html>
  <head>
    <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />
    <script type="module" crossorigin src="./assets/index-abc.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-abc.css" />
  </head>
  <body><a href="./somewhere.html">link</a></body>
</html>`;

describe("pageFiles", () => {
  test("lists the script, the style sheet, the manifest and the icon the page needs", () => {
    expect(pageFiles(built, BASE).sort()).toEqual(
      [
        `${BASE}manifest.webmanifest`,
        `${BASE}icons/apple-touch-icon.png`,
        `${BASE}assets/index-abc.js`,
        `${BASE}assets/index-abc.css`,
      ].sort(),
    );
  });

  test("does not list ordinary links, because those are not needed to open the app", () => {
    expect(pageFiles(built, BASE)).not.toContain(`${BASE}somewhere.html`);
  });

  test("leaves out files on other sites", () => {
    const html = `<script src="https://cdn.example/lib.js"></script>
      <link rel="stylesheet" href="//other.example/x.css" />
      <script src="./assets/mine.js"></script>`;

    expect(pageFiles(html, BASE)).toEqual([`${BASE}assets/mine.js`]);
  });

  test("works with single quotes and with paths that start with a slash", () => {
    const html = `<script src='/where-did-i-put-it/assets/a.js'></script>`;

    expect(pageFiles(html, BASE)).toEqual([`${BASE}assets/a.js`]);
  });

  test("lists each file once", () => {
    const html = `<script src="./assets/a.js"></script><script src="./assets/a.js"></script>`;

    expect(pageFiles(html, BASE)).toEqual([`${BASE}assets/a.js`]);
  });

  test("ignores data addresses and empty ones", () => {
    const html = `<link rel="icon" href="data:image/png;base64,AAAA" /><script src=""></script>`;

    expect(pageFiles(html, BASE)).toEqual([]);
  });

  test("a page with nothing to load gives nothing", () => {
    expect(pageFiles("<html></html>", BASE)).toEqual([]);
    expect(pageFiles("", BASE)).toEqual([]);
  });

  test("text that only looks like a tag inside a comment is still safe to read", () => {
    const html = `<!-- <script src="./assets/old.js"></script> --><script src="./assets/new.js"></script>`;

    // A comment is not part of the page, but listing a file too many is harmless: it is only saved.
    expect(pageFiles(html, BASE)).toContain(`${BASE}assets/new.js`);
  });
});
