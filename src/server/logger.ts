/** The step of handling a request a log line is about, so a problem can be placed at once. */
export const STAGES = {
  route: "route",
  auth: "auth",
  body: "body",
  validate: "validate",
  store: "store",
  photoFile: "photo-file",
  db: "db",
} as const;

export type Stage = (typeof STAGES)[keyof typeof STAGES];

/**
 * The only fields a log line may carry. Everything else (names, tokens, bodies) is dropped, because
 * the log is a file anyone who reads the computer could read.
 */
export type LogFields = {
  requestId?: string;
  stage?: Stage;
  status?: number;
  code?: string;
  kind?: string;
  id?: string;
  bytes?: number;
  ms?: number;
  /** Names of fields, never their values. */
  fields?: string[];
  cause?: string;
};

const ALLOWED_KEYS: readonly string[] = [
  "requestId",
  "stage",
  "status",
  "code",
  "kind",
  "id",
  "bytes",
  "ms",
  "fields",
  "cause",
];

export type Logger = {
  info: (event: string, fields?: LogFields) => void;
  error: (event: string, fields?: LogFields) => void;
};

/** Writes one JSON object per line to `write`. A sink that fails never breaks the request. */
export function createLogger(
  write: (line: string) => void,
  now: () => number,
): Logger {
  const emit = (level: string, event: string, fields: LogFields = {}) => {
    const kept: Record<string, unknown> = {};
    const dropped: string[] = [];
    for (const [key, value] of Object.entries(fields)) {
      if (ALLOWED_KEYS.includes(key)) {
        kept[key] = value;
      } else {
        dropped.push(key);
      }
    }
    const line: Record<string, unknown> = { t: now(), level, event, ...kept };
    if (dropped.length > 0) {
      line.dropped = dropped;
    }
    try {
      write(JSON.stringify(line));
    } catch {
      // A log that cannot be written must not turn into a failed request.
    }
  };
  return {
    info: (event, fields) => emit("info", event, fields),
    error: (event, fields) => emit("error", event, fields),
  };
}
