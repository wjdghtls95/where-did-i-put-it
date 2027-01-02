# Changelog

Versions follow [Semantic Versioning](https://semver.org/). While the app is a beta the version carries `-beta.N`. The number is written once, in `package.json`, and the app shows it at the end of Settings.

To make a release: update the version in `package.json` and `package-lock.json`, add a section here, merge, then tag the merge commit (`v0.1.0-beta.1`).

## Unreleased

## 0.1.0-beta.8 — a new look, ready to be shown

- The iPhone advice and the settings now say plainly that a browser can remove the records when the app is not opened for a while.
- A pasted link shows a title, a sentence about the app and its icon.
- The first screen says what the app is for, and the back button can be seen over a bright photo.
- The first-run guide can go back a step and no longer offers the same space twice; a screen of something without a photo no longer leaves a large empty space.
- Taking a picture and saving it now flow from one screen to the next: the camera rises and sinks, the shutter blinks, the picture settles into place, and the first screen is ready before it shows.
- Fixed: a button that waits for a name now says so, a photo just taken shows in the chosen place, the camera screen closes even when taking fails, and its close button can be seen.
- Fixed: on the camera screen the live video lay over the "take" and "close" buttons, so they could not be seen.
- A new look: a dark screen with glass panels over your photos, with one of them blurred behind. Photos are evened out for showing only (the saved photo is not changed), a bar at the bottom holds places, adding and search, and the icons are from Phosphor.
- It moves like a phone app: screens slide in, a picture grows out of its card, a small title stays while scrolling, and the app answers a press with a light tap. Names can be tapped instead of typed.
- The first time, the app asks where to start and offers to photograph the spaces there. It can be skipped, and it is not shown when something is already saved.
- Your own computer: when the server refuses a request without reading all of it, it now closes in stages (reads and drops what still arrives for up to 1 second), so the refusal is no longer lost to a connection reset. The app on the phone is unchanged.

## 0.1.0-beta.7 — the backup button is named right

- The advice about moving records names the backup button as it is now written ("지금 백업하기").

## 0.1.0-beta.6 — the approved design

- The app is now called "제자리", with a new mark and icon.
- Putting something away: a new place starts with the camera; the thing's photo is one dashed line; the save button stays at the bottom.
- The screens of a thing and a place follow the design (place name over its picture, dates, small drawings on the buttons), with a screen of all places and a cross that clears the search.
- Settings: a backup card first, then a short list and how much is saved. The install card takes less room.
- A photo left open across a reload no longer makes "back" need two presses.
- Known limits: not confirmed on real phones; no edit of a name; an installed app may keep the old name and icon until it is added again (make a backup first: on an iPhone, removing the app may remove its records; not confirmed).

## 0.1.0-beta.5 — fixes to the new screen

- A refused move says why inside the sheet, where it can be seen.
- The phone's back button closes a large photo first.
- Putting into a place starts with empty fields; the picked place is the one used, even when two share a name; a saved place typed with other spacing shows its photo.
- A place an old thing was moved into comes first on the first screen.

## 0.1.0-beta.4 — new first screen

- The first screen shows places and recently saved things as pictures. One search box finds by item name or place name.
- A screen for one thing (where it is, when it was saved, what else is there; move and delete are here now) and a screen for one place, with a button to put something there.
- The bar at the bottom is gone: a button puts something away, the gear opens settings, and the phone's back button returns. The first-open card is replaced by the empty first screen.
- Putting something away asks where first (a saved place from its picture, or a new one), then what. "저장하고 하나 더" keeps the place.
- Moving shows the places to choose from.
- Loading a backup file no longer stores photos that nothing points at, so a file made before a deletion does not put the deleted item's photo back on the device (the beta.3 limit below about "the old photo" is fixed).
- Known limits: not confirmed on real phones; no edit of a name.

## 0.1.0-beta.3 — a deleted item is really forgotten

- Deleting an item now forgets what it was: its name is replaced by "(지운 물건)" and its own photo is removed from the device, so neither stays on the phone nor goes into a backup file. The place and the place's photo are left alone. The question says a deleted item cannot be brought back.
- Items deleted with beta.2 are cleaned the next time the app opens.
- Known limits: a copy already sent to your own computer keeps the old photo file there (the name is replaced when the deletion arrives); a backup file made before the deletion still has the item (loading it on the same device does not bring the item back, but it stores the old photo again, unattached; loading it on another or an emptied device brings the item back); no edit of an item's name; no delete of a place; not confirmed on real phones or other computers; no restore from the server.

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
