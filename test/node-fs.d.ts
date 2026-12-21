// The tests read project files. This declares only the few `node:fs` functions they use,
// so no extra type package is needed.
declare module "node:fs" {
  export function readFileSync(path: URL | string): Uint8Array;
  export function readFileSync(path: URL | string, encoding: "utf8"): string;
  export function existsSync(path: URL | string): boolean;
  /** Paths of everything below the folder, relative to it. */
  export function readdirSync(
    path: URL | string,
    options: { recursive: true },
  ): string[];
}
