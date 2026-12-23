/**
 * The browser's `fetch`, in a form that can be held as a property of another object.
 *
 * A browser's own `fetch` throws "Illegal invocation" when it is called as `deps.fetch(...)`,
 * because it must be called on the window. Calling it from inside this function keeps it right.
 */
export const browserFetch: typeof globalThis.fetch = (input, init) =>
  globalThis.fetch(input, init);
