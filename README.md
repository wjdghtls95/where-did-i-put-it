# where-did-i-put-it (어디뒀지)

Remember where you stored things you rarely touch: a photo and a name for the item, a photo and a name for the place. Search the item later and see where it is. (오래 안 건드릴 물건을 사진과 이름으로, 보관한 위치를 사진과 이름으로 기록해 두고, 나중에 검색하면 위치를 보여주는 웹앱.)

## Status

Work in progress. **Nothing works yet.** This repository currently contains only the project setup (license, ignore rules, commit and push safety hooks).

## Planned

- Runs in the browser, installed to the iPhone home screen. No server: data stays on the phone.
- Planned to be tested on iPhone only. Android and desktop browsers are unverified.

## Development

Requires Node.js 22 or newer. The commands below were run on Node 23.7.0 only.

```
npm install
git config core.hooksPath .githooks   # enable the commit and push safety hooks
npm test                              # unit tests (Vitest)
npm run lint                          # Biome
npm run typecheck                     # TypeScript
npm run test:hooks                    # tests for the git hooks
```

## License

MIT
