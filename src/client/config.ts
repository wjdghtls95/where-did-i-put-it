/** Values that only the app on the phone needs. Change a value here, nowhere else. */
export type ClientConfig = {
  camera: {
    facingMode: "environment" | "user";
    /** The size asked from the camera. Without it the camera gives only 640x480. */
    idealWidth: number;
    idealHeight: number;
  };
  image: {
    /** JPEG quality when a photo is saved again, above 0 and at most 1. */
    jpegQuality: number;
  };
  storage: {
    /** The name of the browser database. Changing it hides the saved data. */
    dbName: string;
  };
  sync: {
    /** How long one send may take before it counts as "no connection", in milliseconds. */
    sendTimeoutMs: number;
  };
  ui: {
    /** How many recently used places are offered as quick choices when putting an item. */
    recentPlaceCount: number;
  };
};

export const clientConfig = {
  camera: { facingMode: "environment", idealWidth: 1920, idealHeight: 1080 },
  image: { jpegQuality: 0.8 },
  storage: { dbName: "where-did-i-put-it" },
  sync: { sendTimeoutMs: 30_000 },
  ui: { recentPlaceCount: 6 },
} as const satisfies ClientConfig;

export type CameraConfig = ClientConfig["camera"];
export type ImageConfig = ClientConfig["image"];
