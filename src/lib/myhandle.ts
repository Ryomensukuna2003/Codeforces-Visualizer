/**
 * Pure parts of the "my handle" store, so Node can test them. No imports.
 */

export const HANDLE_STORE_VERSION = 1;

export const sameHandle = (a: string, b: string) =>
  !!a && a.toLowerCase() === b.toLowerCase();

/**
 * Version 0 stored `{ username }`. That handle may be one the visitor only
 * looked at, so it is not trusted as their own: it is kept as `unconfirmed`,
 * opens on each visit, and becomes `myHandle` only when the visitor says so.
 */
export function migrateStoredHandle(
  persisted: unknown,
  version: number,
  isHandle: (value: string) => boolean
): { myHandle: string; unconfirmed: string } {
  const p = (persisted ?? {}) as Record<string, unknown>;
  if (version >= HANDLE_STORE_VERSION) {
    return {
      myHandle: typeof p.myHandle === "string" ? p.myHandle : "",
      unconfirmed: typeof p.unconfirmed === "string" ? p.unconfirmed : "",
    };
  }
  const trimmed = typeof p.username === "string" ? p.username.trim() : "";
  return { myHandle: "", unconfirmed: isHandle(trimmed) ? trimmed : "" };
}
