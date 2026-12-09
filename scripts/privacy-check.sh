#!/usr/bin/env bash
# Privacy checks for a public repository. Run from a git hook: scripts/privacy-check.sh --staged
# Blocks: secret-like files, images outside allowed folders, large files,
# absolute home paths, and words from an optional denylist kept OUTSIDE the repo.
set -euo pipefail

if [ "${1:-}" != "--staged" ]; then
  echo "usage: scripts/privacy-check.sh --staged" >&2
  exit 2
fi

fail=0
report() { echo "privacy-check: $1" >&2; fail=1; }

# nothing staged: nothing to check
git diff --cached --quiet && exit 0

# Folders where image files are allowed (generated screenshots and app icons only).
allowed_image_dirs_regex='^(docs/screenshots/|public/icons/)'
max_bytes=1048576

# Paths are read NUL-separated (-z) so git does not quote non-ASCII or unusual names.
# Names are matched in lower case because phone photos are often IMG_0001.HEIC or .JPG.
while IFS= read -r -d '' f; do
  lf="$(printf '%s' "$f" | LC_ALL=C tr 'A-Z' 'a-z')"

  # 1) secret-like or local-data files
  case "$lf" in
    .env.example|*/.env.example) ;;
    .env|.env.*|*/.env|*/.env.*) report "env file staged: $f" ;;
  esac
  case "$lf" in
    *.sqlite|*.db|*.heic|*.heif) report "local data or phone photo format staged: $f" ;;
  esac

  # 2) images only in allowed folders
  case "$lf" in
    *.png|*.jpg|*.jpeg|*.gif|*.webp|*.svg)
      printf '%s\n' "$f" | grep -Eq "$allowed_image_dirs_regex" \
        || report "image outside allowed folders (docs/screenshots, public/icons): $f"
      ;;
  esac

  # 3) file size
  size="$(git cat-file -s ":$f" 2>/dev/null || echo 0)"
  if [ "$size" -gt "$max_bytes" ]; then
    report "file larger than 1MB: $f ($size bytes)"
  fi
done < <(git diff --cached --name-only -z --diff-filter=ACMR)

# 4) absolute home paths in added lines (pattern is built in pieces so this script does not match itself)
home_a="/Use"; home_b="rs/"
if git diff --cached -U0 | grep -E '^\+' | grep -v '^+++' | grep -q "${home_a}${home_b}"; then
  report "absolute home path found in staged text (remove it)"
fi

# 5) optional denylist outside the repo (names, addresses, etc.). One word or phrase per line.
denylist="$HOME/.config/where-did-i-put-it/denylist.txt"
if [ -f "$denylist" ]; then
  if git diff --cached -U0 | grep -E '^\+' | grep -v '^+++' | grep -qiF -f <(grep -v '^[[:space:]]*$' "$denylist" || true); then
    report "a word from your denylist appears in staged text"
  fi
else
  echo "privacy-check: note: no denylist at ~/.config/where-did-i-put-it/denylist.txt (optional)" >&2
fi

exit "$fail"
