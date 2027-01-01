import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { createHaptics } from "../app/haptics";
import { isNativeApp } from "../app/nativeApp";

export const haptics = createHaptics(isNativeApp(window), {
  tap: () => Haptics.impact({ style: ImpactStyle.Light }),
  success: () => Haptics.notification({ type: NotificationType.Success }),
});

/** Every press of a button or a tile is felt. */
export function feelPresses(): void {
  document.addEventListener("click", (event) => {
    const pressed = (event.target as Element).closest("button, label.space");
    if (pressed) {
      haptics.tap();
    }
  });
}
