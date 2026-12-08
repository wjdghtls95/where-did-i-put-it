#!/usr/bin/env bash
# Behavior tests for the git hooks. Runs inside a throwaway repository under a temp directory.
# Uses fake secrets only (generated at run time). Run from the repository: bash test/hooks/hooks.test.sh
set -u
SRC="${HOOKS_SRC:-$(git rev-parse --show-toplevel)}"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
mkdir -p "$T/home"
cd "$T"
git init -q -b main work
cd work
git config user.name tester
git config user.email "1+tester@users.noreply.github.com"
git config core.hooksPath .githooks
cp -R "$SRC/.githooks" . ; cp -R "$SRC/scripts" . ; cp "$SRC/.gitignore" .
chmod +x .githooks/* scripts/*.sh
ok=0; bad=0
block() { d="$1"; shift; if "$@" >/dev/null 2>"$T/err.txt"; then echo "FAIL  should be BLOCKED: $d"; bad=$((bad+1)); else echo "ok    blocked : $d  <- $(grep -m1 -E '^(pre-commit|pre-push|privacy-check):' "$T/err.txt" | cut -c1-110)"; ok=$((ok+1)); fi; }
allow() { d="$1"; shift; if "$@" >/dev/null 2>"$T/err.txt"; then echo "ok    allowed : $d"; ok=$((ok+1)); else echo "FAIL  should be ALLOWED: $d  <- $(head -3 "$T/err.txt" | tr '\n' ' ' | cut -c1-200)"; bad=$((bad+1)); fi; }
faketoken() { echo "ghp_$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 36)"; }

echo "=== pre-commit ==="
allow "empty root commit (no files)" git commit -q --allow-empty -m "chore: init"
echo "const token = \"$(faketoken)\";" > config.ts; git add config.ts
block "fake GitHub token staged" git commit -q -m "feat: x"
git reset -q; rm -f config.ts
echo "A=1" > .env; git add -f .env
block ".env staged" git commit -q -m "feat: x"
git reset -q; rm -f .env
echo "A=1" > .env.example; git add .env.example
allow ".env.example staged" git commit -q -m "chore: example env"
printf 'x' > photo.png; git add photo.png
block "image outside allowed folders" git commit -q -m "feat: x"
git reset -q; rm -f photo.png
mkdir -p docs/screenshots; printf 'x' > docs/screenshots/a.png; git add docs/screenshots/a.png
allow "image in docs/screenshots" git commit -q -m "docs: screenshot"
printf 'x' > a.heic; git add -f a.heic
block ".heic phone photo staged" git commit -q -m "feat: x"
git reset -q; rm -f a.heic
echo "see /Use""rs/someone/project" > notes.md; git add notes.md
block "absolute home path in text" git commit -q -m "docs: x"
git reset -q; rm -f notes.md
head -c 1100000 /dev/zero > big.bin; git add big.bin
block "file larger than 1MB" git commit -q -m "feat: x"
git reset -q; rm -f big.bin
echo "hello" > ok.md; git add ok.md
block "non-noreply author email" git -c user.email=real@example.com commit -q -m "docs: x"
allow "clean commit with noreply email" git commit -q -m "docs: add ok note"
mkdir -p "$T/home/.config/where-did-i-put-it"; echo "secretword" > "$T/home/.config/where-did-i-put-it/denylist.txt"
echo "this has SecretWord inside" > d.md; git add d.md
block "denylist word (case-insensitive)" env HOME="$T/home" git commit -q -m "docs: x"
git reset -q; rm -f d.md

echo "=== pre-push ==="
git init -q --bare "$T/remote.git"
git remote add origin "$T/remote.git"
allow "first push creates main on empty remote" git push -q origin main
echo "x" > a.md; git add a.md; git commit -q -m "docs: a"
block "direct update of existing main" git push -q origin main
git checkout -q -b feat/x
allow "feature branch push (noreply commits)" git push -q origin feat/x
echo y > b.md; git add b.md; git -c user.email=real@example.com commit -q --no-verify -m "feat: b"
block "branch containing a non-noreply commit" git push -q origin feat/x
git reset -q --hard HEAD~1
echo "const token = \"$(faketoken)\";" > c.ts; git add c.ts; git commit -q --no-verify -m "feat: c"
block "branch containing a secret in a pushed commit" git push -q origin feat/x
echo "=== result: $ok ok, $bad failed ==="
[ "$bad" -eq 0 ]
