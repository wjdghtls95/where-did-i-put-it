# Changelog

Versions follow [Semantic Versioning](https://semver.org/). While the app is a beta the version carries `-beta.N`. The number is written once, in `package.json`, and the app shows it at the end of Settings.

To make a release: update the version in `package.json` and `package-lock.json`, add a section here, merge, then tag the merge commit (`v0.1.0-beta.1`).

## Unreleased — new first screen

- The first screen shows places and recently saved things as pictures. One search box finds by item name or place name.
- A screen for one thing (where it is, when it was saved, what else is there; move and delete are here now) and a screen for one place, with a button to put something there.
- The bar at the bottom is gone: a button puts something away, the gear opens settings, and the phone's back button returns. The first-open card is replaced by the empty first screen.
- Putting something away asks where first (a saved place from its picture, or a new one), then what. "저장하고 하나 더" keeps the place.
- Moving shows the places to choose from.
- Known limits: not confirmed on real phones; no edit of a name.

## 0.1.0-beta.2 — delete and move an item

- Each item card has "지우기" (with a question first) and "옮기기" (to a saved place, or a new one by typing its name). The place stays; its photo can be added from its card.
- Known limits: a deleted item's name and photo may stay on the device and in a backup file (being checked, then decided); no edit of an item's name; no delete of a place; not confirmed on real phones or other computers; no restore from the server.

## 0.1.0-beta.1 — first public beta

- Save an item (name, optional photo) at a place (name, optional photo); find it by item or by place.
- Everything stays on the device (IndexedDB). Works offline after the first visit.
- Backup file: make it, share it, load it back.
- Install guidance for iPhone, Android, computers and Mac Safari; a three-line introduction on first open; a card to pass the app on to a friend.
- Optional copy on your own computer (pair with a link; self-hosted server).
- Published as plain files on Cloudflare Pages with security headers.
- Known limits: not confirmed on real phones or other computers; no edit, move or delete of a saved item; no restore from the server.
