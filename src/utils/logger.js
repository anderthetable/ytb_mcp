import { sanitizeErrorMessage } from "./errors.js";

const LEVEL_PRIORITY = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100
});

const SENSITIVE_KEY_REGEX = /apiKey|token|authorization|secret|password|key/i;

function sanitizeLogValue(value, keyName = "") {
  if (value === undefined) {
    return undefined;
  }
  if (keyName && SENSITIVE_KEY_REGEX.test(keyName) && !/cache|quota|limit/i.test(keyName)) {
    return "[REDACTED]";
  }
  if (typeof value === "string") {
    return sanitizeErrorMessage(value);
  }
  if (Array.isArray(value)) {
    return value.map(item => sanitizeLogValue(item));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const sanitized = sanitizeLogValue(v, k);
      if (sanitized !== undefined) {
        out[k] = sanitized;
      }
    }
    return out;
  }
  return value;
}

/**
 * Creates a structured JSON logger that never emits API keys or auth tokens.
 *
 * @param {{ level?: "debug" | "info" | "warn" | "error" | "silent", sink?: (line: string, level: string) => void }} [options={}]
 */
export function createLogger(options = {}) {
  const { level = "info", sink } = options;
  const threshold = LEVEL_PRIORITY[level] ?? LEVEL_PRIORITY.info;

  function emit(msgLevel, event, fields = {}) {
    if ((LEVEL_PRIORITY[msgLevel] ?? 100) < threshold) {
      return;
    }

    const entry = {
      timestamp: new Date().toISOString(),
      level: msgLevel,
      event,
      ...sanitizeLogValue(fields)
    };

    const line = JSON.stringify(entry);
    if (sink) {
      sink(line, msgLevel);
      return;
    }

    if (msgLevel === "error") {
      console.error(line);
    } else if (msgLevel === "warn") {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  return {
    debug: (event, fields) => emit("debug", event, fields),
    info: (event, fields) => emit("info", event, fields),
    warn: (event, fields) => emit("warn", event, fields),
    error: (event, fields) => emit("error", event, fields)
  };
}
