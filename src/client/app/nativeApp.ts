/** What the native shell (Capacitor) puts on the window. A web page has nothing of the kind. */
export type NativeWindow = {
  Capacitor?: { isNativePlatform?: () => boolean };
};

/** True inside the installed app, false on a web page. */
export function isNativeApp(win: object): boolean {
  return (win as NativeWindow).Capacitor?.isNativePlatform?.() === true;
}
