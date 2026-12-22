# where-did-i-put-it (어디뒀지)

[![ci](https://github.com/wjdghtls95/where-did-i-put-it/actions/workflows/ci.yml/badge.svg)](https://github.com/wjdghtls95/where-did-i-put-it/actions/workflows/ci.yml)

Remember where you stored things you rarely touch: a photo and a name for the item, a photo and a name for the place. Search later and see where it is. (오래 안 건드릴 물건을 사진과 이름으로, 보관한 위치를 사진과 이름으로 기록해 두고, 나중에 검색하면 위치를 보여주는 웹앱.)

## What it does

- **Save:** an item name, an optional item photo, and where you put it (a place name and a place photo). A place that is already saved is reused without a new photo.
- **Find:** search by the item name, or by the place name when you remember where but not what. Results show the place photo.
- **Everything stays on the device.** The data lives in the browser's IndexedDB. The app sends nothing anywhere yet: no account, no tracking.

## Status

Early. It runs locally; it is **not deployed** yet.

| Feature                       | State                                               | How it was checked                                                                   |
| ----------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Save and search by item name  | works                                               | automated tests; used by hand on an iPhone (Safari tab)                              |
| Photos from the photo library | works                                               | automated tests and scripted runs in desktop Chrome; not yet confirmed on an iPhone  |
| Photos from the camera        | works with a fake camera in headless Chrome         | needs https; a real iPhone camera is not verified                                    |
| Search by place               | works                                               | automated tests and a scripted run in desktop Chrome; not yet confirmed on an iPhone |
| Install to the home screen    | manifest and icons exist                            | no deployed address yet, so installing has not been tried                            |
| Start without internet        | not built                                           |                                                                                      |
| Export and import (backup)    | not built                                           |                                                                                      |
| Sync to a server              | server part exists, the app does not send to it yet | automated tests of the server over real HTTP; never connected to a phone             |

Browsers can clear a site's stored data. Until export and import exist, do not keep anything here that you cannot replace.

## Try it

Requires Node.js 22 or newer (`.nvmrc` names the version used in CI).

```
npm install
npm run dev
```

Open the address it prints. The camera needs https or `localhost`; a phone opening a plain `http` address on your network can only use the photo picker.

## How it is organized

```
src/shared/   rules both sides can rely on (domain); uses no packages and no browser APIs
src/client/   the app: app (actions), storage (IndexedDB behind an interface), ui
src/server/   an optional copy of the data on your own computer (Node, SQLite, photos as files); nothing in the app uses it yet
test/         mirrors src, plus test/architecture/ for the boundary rules
public/       web app manifest and icons
```

- `src/client/` may use `src/shared/`, never the other way around. `src/server/` may use `src/shared/` but not `src/client/`, and only `src/server/db.ts` uses the experimental `node:sqlite`.
- The boundary is checked: `test/architecture/` fails when a file uses code it should not, and `tsconfig.shared.json` compiles the shared code without browser types.
- Browser features (camera, random ids, storage settings) are passed in, so the logic runs in tests without a browser.

## Design choices

| Choice                                                                               | Why                                                                                                                      |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Plain TypeScript, no UI framework                                                    | four or five screens; the point is to learn the browser itself                                                           |
| Vite                                                                                 | little setup, static output that any static host can serve                                                               |
| IndexedDB behind a `Repository` interface                                            | tested against an in-memory copy; a server can later be added as a second destination while the phone stays the original |
| Photos are drawn again as JPEG, at most 1280 px on the long side                     | smaller to store, and the location data inside a photo file is dropped                                                   |
| Item names may repeat; place names that differ only in case or spacing are one place | people name things "wallet"; places get reused                                                                           |
| No service worker yet                                                                | install first, offline start later                                                                                       |

## Privacy and security

- The data never leaves the device; the app makes no network calls of its own.
- A Content-Security-Policy allows only scripts from the same origin and no inline code. Names you type are shown as text, never as HTML.
- Limits: stored data is not encrypted, the browser may clear it, and a static host such as GitHub Pages cannot set response headers, so protection against embedding the page in another page is weak.
- Commit hooks block secrets, personal data and non-noreply author emails before they reach the repository.

## Development

```
npm run dev          # local dev server
npm test             # unit tests (Vitest)
npm run lint         # Biome
npm run typecheck    # TypeScript, including the shared-code configuration
npm run build        # production build
npm run test:hooks   # tests for the git hooks
```

Enable the commit and push hooks once with `git config core.hooksPath .githooks`.

Tests are written before the code. Core rules were also checked by deliberately breaking them to see that a test fails (done by hand, not part of CI). CI (`.github/workflows/ci.yml`) runs lint, type check, tests and build on every pull request, with read-only permissions and pinned actions.

## License

MIT
