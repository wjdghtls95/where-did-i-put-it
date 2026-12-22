/** A tag attribute that names a file: `src` on a script, `href` on a link. */
const FILE_REFERENCE =
  /<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*(["'])(.*?)\1/gi;

/**
 * The files a page needs to open: its scripts, style sheets, manifest and icons, as full addresses.
 * Ordinary links (`<a>`) are not listed. Files on other sites are left out, since they cannot be
 * saved for later and are not ours to keep.
 *
 * Each file is listed once. The text is read with a pattern, not as a page, because a worker has
 * no page parser; an odd page can at worst list one file too many, which is only saved.
 */
export function pageFiles(html: string, base: string): string[] {
  const baseUrl = new URL(base);
  const found = new Set<string>();

  for (const match of html.matchAll(FILE_REFERENCE)) {
    const reference = (match[2] ?? "").trim();

    if (reference === "") {
      continue;
    }

    let address: URL;

    try {
      address = new URL(reference, baseUrl);
    } catch {
      continue;
    }

    // `data:` addresses and files on other sites are not saved.
    if (address.origin !== baseUrl.origin) {
      continue;
    }

    found.add(address.href);
  }

  return [...found];
}
