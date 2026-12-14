/**
 * Read a required environment variable at request time.
 * Throws a clear error when it is missing, so a misconfigured deploy fails loudly
 * instead of silently using a hardcoded fallback. Call it inside handlers/functions,
 * never at module top level (that would break `next build`).
 */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value.trim();
}
