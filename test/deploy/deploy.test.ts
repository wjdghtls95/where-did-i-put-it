import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { clientConfig } from "../../src/client/config";

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const text = (path: string) => readFileSync(root(path), "utf8");

/** wrangler.jsonc is JSON with comments; this drops whole-line comments, which is all it has. */
const wrangler = (): Record<string, unknown> =>
  JSON.parse(
    text("wrangler.jsonc")
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n"),
  );

type Rule = { path: string; headers: Record<string, string> };

/** Reads the `_headers` file: a path on its own line, then indented `Name: value` lines. */
function rules(file: string): Rule[] {
  const found: Rule[] = [];

  for (const raw of file.split("\n")) {
    if (raw.trim() === "" || raw.trim().startsWith("#")) {
      continue;
    }

    if (!raw.startsWith(" ") && !raw.startsWith("\t")) {
      found.push({ path: raw.trim(), headers: {} });
      continue;
    }

    const [name, ...value] = raw.trim().split(":");
    const current = found.at(-1);

    if (current) {
      current.headers[(name ?? "").trim()] = value.join(":").trim();
    }
  }

  return found;
}

const headers = () => rules(text("public/_headers"));
const rule = (path: string) => headers().find((r) => r.path === path);

describe("the Cloudflare settings", () => {
  test("publish only the built app folder, with no program of its own", () => {
    const config = wrangler();

    // No `main`: nothing runs on Cloudflare's side, the files are only handed out.
    expect(config.main).toBeUndefined();
    expect(config.pages_build_output_dir).toBe("./dist");
  });

  test("are written for Pages, not for a Worker (a Worker would put an account name in the address)", () => {
    // `assets` belongs to the Worker form of this file; Pages does not read it.
    expect(wrangler().assets).toBeUndefined();
  });

  test("the folder published is the folder the build writes", () => {
    expect(text("vite.config.ts")).toMatch(/outDir:\s*"dist"/);
  });

  test("have a name that is a safe web address part", () => {
    expect(wrangler().name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  test("hold nothing that belongs to a person: no account, no route, no variable", () => {
    // Only these keys are allowed; a new one must be argued, because most of the others
    // (account_id, routes, vars, kv_namespaces) would put a personal value in a public file.
    expect(Object.keys(wrangler()).sort()).toEqual([
      "compatibility_date",
      "name",
      "pages_build_output_dir",
    ]);
  });

  test("have a compatibility date that is a real date and not in the future", () => {
    const date = String(wrangler().compatibility_date);

    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${date}T00:00:00Z`).getTime()).toBeLessThanOrEqual(
      Date.now(),
    );
  });

  test("the local working folder of the tool is not committed", () => {
    expect(text(".gitignore")).toMatch(/^\.wrangler\/?$/m);
  });
});

describe("the headers every page gets", () => {
  const everything = () => rule("/*")?.headers ?? {};

  test("exist, and apply to every path", () => {
    expect(existsSync(root("public/_headers"))).toBe(true);
    expect(rule("/*")).toBeDefined();
  });

  test("forbid the page being shown inside another page", () => {
    expect(everything()["X-Frame-Options"]).toBe("DENY");
    expect(everything()["Content-Security-Policy"]).toContain(
      "frame-ancestors 'none'",
    );
  });

  test("forbid a browser from guessing what kind of file something is", () => {
    expect(everything()["X-Content-Type-Options"]).toBe("nosniff");
  });

  test("send no address of this page to any other site", () => {
    expect(everything()["Referrer-Policy"]).toBe("no-referrer");
  });

  test("let only this page use the camera, and nothing else of the device", () => {
    const policy = everything()["Permissions-Policy"] ?? "";

    expect(policy).toContain("camera=(self)");
    for (const feature of ["microphone", "geolocation", "payment", "usb"]) {
      expect(policy, feature).toContain(`${feature}=()`);
    }
  });

  test("keep the page apart from other windows and other sites' requests", () => {
    expect(everything()["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(everything()["Cross-Origin-Resource-Policy"]).toBe("same-origin");
  });

  test("tell browsers to stay on https", () => {
    expect(everything()["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
  });

  test("never open the files to other sites", () => {
    for (const { headers: h } of headers()) {
      expect(Object.keys(h).map((k) => k.toLowerCase())).not.toContain(
        "access-control-allow-origin",
      );
    }
  });

  test("take away the 'any site may read this' header Cloudflare adds by itself", () => {
    // The first real deploy answered with `access-control-allow-origin: *` although no rule asked
    // for it. A line starting with "!" removes a header that is added before the rules run.
    expect(Object.keys(everything())).toContain(
      "! Access-Control-Allow-Origin",
    );
  });

  test("the policy in the header does not loosen the one in the page", () => {
    // Both apply and a page must pass both, so the header may only add; it must not name sources.
    const policy = everything()["Content-Security-Policy"] ?? "";

    expect(policy).not.toMatch(/script-src|default-src|connect-src|unsafe/);
  });
});

describe("what browsers may keep", () => {
  test.each(["/", "/index.html", "/sw.js", "/manifest.webmanifest"])(
    "%s is asked for again each time, so a new version or a fix reaches people at once",
    (path) => {
      expect(rule(path)?.headers["Cache-Control"]).toBe("no-cache");
    },
  );

  test("built files, whose names change with their content, are kept for a year", () => {
    const control = rule(`/${clientConfig.serviceWorker.assetsFolder}*`)
      ?.headers["Cache-Control"];

    expect(control).toContain("immutable");
    expect(control).toMatch(/max-age=31536000/);
  });

  test("the worker file is never in the folder that is kept for a year", () => {
    expect(clientConfig.serviceWorker.scriptFile.includes("/")).toBe(false);
    expect(rule("/sw.js")).toBeDefined();
  });

  test("the file that names the worker matches the one that is not kept", () => {
    expect(`/${clientConfig.serviceWorker.scriptFile}`).toBe("/sw.js");
  });
});
