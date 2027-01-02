# where-did-i-put-it (제자리)

[![ci](https://github.com/wjdghtls95/where-did-i-put-it/actions/workflows/ci.yml/badge.svg)](https://github.com/wjdghtls95/where-did-i-put-it/actions/workflows/ci.yml)

Remember where you stored things you rarely touch: a photo and a name for the item, a photo and a name for the place. Search later and see where it is. (오래 안 건드릴 물건을 사진과 이름으로, 보관한 위치를 사진과 이름으로 기록해 두고, 나중에 검색하면 위치를 보여주는 웹앱.)

![First screen, places with photos, and one thing with where it is](docs/screenshots/app.png)

(예시 그림으로 찍은 화면입니다. Screens taken with drawn sample pictures.)

## Use it now (beta)

Open **https://where-did-i-put-it.pages.dev/** on your phone or computer. There is nothing to install or sign up for. The app is a **beta**: it works, but expect rough edges, and keep a backup file of anything you care about (Settings → Backup).

To keep it like an app, add it to your home screen:

- **iPhone (Safari):** Share → "Add to Home Screen". Since iOS 16.4 other browsers such as Chrome can offer it in their own menu too (not confirmed in Apple's own documentation, which only describes Safari); if you do not see it, open the link in Safari.
- **Android (Chrome):** menu → "Install app" (or "Add to Home screen").
- **Windows or Linux (Chrome, Edge):** the install icon at the right of the address bar.
- **Mac:** Chrome or Edge as above; in Safari 17 or later, File → "Add to Dock".

Your items and photos stay in the browser on that device; the app does not send them anywhere unless you pair it with your own computer (see below). If you move to another address or clear the site's data, they do not follow you: use the backup file. What was and was not tried on real devices is listed under Status. Found a problem? Open an issue on this repository and say the version shown at the end of Settings (see [CHANGELOG.md](CHANGELOG.md)).

### 바로 써 보기 (베타)

폰이나 컴퓨터에서 **https://where-did-i-put-it.pages.dev/** 를 열면 됩니다. 설치도 가입도 필요 없어요. 아직 **베타**라서 거친 부분이 있을 수 있어요. 소중한 기록은 꼭 백업 파일로 보관하세요(설정 → 백업).

앱처럼 쓰려면 홈 화면에 추가하세요.

- **아이폰:** Safari에서 공유 버튼 → "홈 화면에 추가". iOS 16.4 이상에서는 Chrome 같은 다른 브라우저의 메뉴에도 있을 수 있어요(Apple 문서로는 확인하지 못했어요). 안 보이면 Safari로 여세요.
- **안드로이드(Chrome):** 메뉴 → "앱 설치" 또는 "홈 화면에 추가".
- **윈도우·리눅스(Chrome, Edge):** 주소창 오른쪽의 설치 아이콘.
- **맥:** Chrome이나 Edge는 위와 같고, Safari 17 이상은 파일 메뉴 → "Dock에 추가".

기록과 사진은 그 기기의 브라우저에만 저장되고, 내 컴퓨터와 연결하지 않으면 어디로도 보내지 않아요. 다른 기기로 옮기거나 사이트 데이터를 지우면 따라가지 않으니 백업 파일을 쓰세요. 문제가 있으면 이 저장소에 이슈를 남기고, 설정 맨 아래의 버전을 함께 적어 주세요.

## What it does

- **Save:** an item name, an optional item photo, and where you put it (a place name and an optional place photo). A place that is already saved is reused without a new photo.
- **Find:** the first screen shows your places and the things put away lately. One search box finds things by their name or by the name of their place. Tapping a thing shows where it is, with the place photo large.
- **Everything stays on the device by default.** The data lives in the browser's IndexedDB. There is no account and no tracking.
- **Backup file:** one JSON file with your items (and, if you choose, photos) that you hand to the share sheet or download, and load again later.
- **Optional copy on your own computer:** pair the phone with a small server you run yourself, and the phone sends new items and photos there.

## Status

Beta. It is published at the address above (Cloudflare Pages). Most of it has been confirmed only in desktop Chrome and by automated tests, not on a real iPhone, Android phone, Windows PC or Mac Safari.

| Feature                       | State                                        | How it was checked                                                                                                                                     |
| ----------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Save and search by item name  | works                                        | automated tests; an earlier version was used by hand on an iPhone; the current look is not confirmed on one                                            |
| Photos from the photo library | works                                        | automated tests and scripted runs in desktop Chrome; not yet confirmed on an iPhone                                                                    |
| Photos from the camera        | works with a fake camera in headless Chrome  | needs https; a real iPhone camera is not verified                                                                                                      |
| Search by place               | works                                        | automated tests and a scripted run in desktop Chrome; not yet confirmed on an iPhone                                                                   |
| Install to the home screen    | manifest and icons exist                     | the page and its headers were opened over the real https address in a browser window; installing on a real phone or computer has not been tried        |
| Start without internet        | built (a service worker keeps the app files) | scripted offline run in desktop Chrome; not verified on an iPhone or over https                                                                        |
| Backup file (make and load)   | built                                        | automated tests and a scripted round trip in desktop Chrome (save, back up, erase, load); the share sheet needs https and is not verified on an iPhone |
| Copy to your own computer     | built: pairing by link, sending, server      | automated tests, and a scripted run in desktop Chrome against a really running server; never run on an iPhone or over a real https address             |
| Delete or move an item        | built                                        | automated tests and scripted runs in desktop Chrome at phone size (delete with a question first; move to a saved or new place); not on a real phone    |
| Edit an item's name           | not built                                    |                                                                                                                                                        |
| Delete a place                | not built                                    |                                                                                                                                                        |
| Restore from the server       | not built                                    |                                                                                                                                                        |

Browsers can clear a site's stored data. Make a backup file now and then, and do not keep anything here that you cannot replace until the backup has been confirmed on your own phone.

## Try it

Requires Node.js 22 or newer (`.nvmrc` names the version used in CI).

```
npm install
npm run dev
```

Open the address it prints. The camera needs https or `localhost`; a phone opening a plain `http` address on your network can only use the photo picker.

### Your own server (optional)

The server keeps a copy of what the phone sends: SQLite for the data, photos as files. It listens on this computer only, so a phone has to reach it through an https address you set up yourself (the spike used Tailscale Serve; the whole app has not been run through it yet). Three settings tell it where it lives:

```
WDIP_DATA_DIR         a folder for the database and the photos
WDIP_ALLOWED_ORIGIN   the address the app is opened from, such as https://your-app-host
WDIP_PUBLIC_URL       the https address the phone reaches the server at
```

```
npm run server           # start the server
npm run server:pair      # print a one-time link (valid for a few minutes) that pairs one phone
npm run server:devices   # list paired phones
npm run server:revoke -- <device id>   # stop one phone from sending
```

Open the printed link on the phone, or paste it into Settings in the app. The app then shows which computer the link names and asks before connecting: only connect with a link you made yourself.

## How it is organized

```
src/shared/   rules both sides can rely on (domain, backup file format, the phone-server contract); uses no packages and no browser APIs
src/client/   the app: app (actions), storage (IndexedDB behind an interface), sync (sending, pairing), ui
src/server/   an optional copy of the data on your own computer (Node, SQLite, photos as files)
test/         mirrors src, plus test/architecture/ for the boundary rules
public/       web app manifest and icons
```

- `src/client/` may use `src/shared/`, never the other way around. `src/server/` may use `src/shared/` but not `src/client/`, and only `src/server/db.ts` uses the experimental `node:sqlite`.
- The boundary is checked: `test/architecture/` fails when a file uses code it should not, and `tsconfig.shared.json` compiles the shared code without browser types.
- Browser features (camera, random ids, storage settings, the network) are passed in, so the logic runs in tests without a browser.

## Design choices

| Choice                                                                               | Why                                                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Plain TypeScript, no UI framework                                                    | a handful of screens; the point is to learn the browser itself                                          |
| Vite                                                                                 | little setup, static output that any static host can serve                                              |
| IndexedDB behind a `Repository` interface                                            | tested against an in-memory copy; the server is a second destination while the phone stays the original |
| Photos are drawn again as JPEG, at most 1280 px on the long side                     | smaller to store, and the location data inside a photo file is dropped                                  |
| Item names may repeat; place names that differ only in case or spacing are one place | people name things "wallet"; places get reused                                                          |
| A service worker keeps the app files                                                 | the app opens without internet; the page is fetched fresh when online, so an update is picked up        |
| The backup is one JSON file, photos written as text                                  | no packages, and it can be read by eye; photos make it about a third bigger, so they can be left out    |
| The phone sends to a server you run, never to a service of ours                      | the data stays yours; the cost is that you have to run it                                               |

## Privacy and security

- Until you pair the phone with your own computer, no server is contacted and no data is sent out. A backup file leaves the app only when you share or download it.
- If you pair the phone with your own computer, the app sends your items and photos to that computer's address, and only after you tap "connect" and confirm the computer's name. The page's policy lets it connect to its own address and to `https://*.ts.net` addresses, which means a link from someone else's tailnet would also be accepted if you confirmed it. Only connect with a link you made.
- A backup file holds your items, and your photos unless you leave them out. It is not encrypted: whoever receives the file can read it.
- A Content-Security-Policy allows only scripts from the same origin and no inline code. Names you type are shown as text, never as HTML.
- The server accepts only requests with the token it gave out when pairing (a phone can be revoked with the command above), and refuses an address other than the app's own. The token is stored on the phone unencrypted.
- Limits: stored data is not encrypted, the browser may clear it, and a static host such as GitHub Pages cannot set response headers, so protection against embedding the page in another page is weak.
- Commit hooks block secrets, personal data and non-noreply author emails before they reach the repository.

## Development

```
npm run dev          # local dev server
npm test             # unit tests (Vitest)
npm run lint         # Biome
npm run typecheck    # TypeScript, including the shared-code and server configurations
npm run build        # production build (the app and its service worker)
npm run test:hooks   # tests for the git hooks
```

Enable the commit and push hooks once with `git config core.hooksPath .githooks`.

Tests are written before the code. Core rules were also checked by deliberately breaking them to see that a test fails (done by hand, not part of CI). CI (`.github/workflows/ci.yml`) runs lint, type check, tests and build on every pull request, with read-only permissions and pinned actions.

## License

MIT
