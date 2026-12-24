/**
 * Pure parts of the "my handle" store, so Node can test them. No imports.
 */

export const HANDLE_STORE_VERSION = 1;

export const sameHandle = (a: string, b: string) =>
  !!a && a.toLowerCase() === b.toLowerCase();

/**
 * Version 0 stored `{ username }`. That handle may be one the visitor only
 * looked at; it becomes `myHandle` anyway, and the dialog can change it.
 */
export function migrateStoredHandle(
  persisted: unknown,
  version: number,
  isHandle: (value: string) => boolean
): { myHandle: string } {
  if (version >= HANDLE_STORE_VERSION) {
    const mine = (persisted as { myHandle?: unknown } | null)?.myHandle;
    return { myHandle: typeof mine === "string" ? mine : "" };
  }
  const old = (persisted as { username?: unknown } | null)?.username;
  const trimmed = typeof old === "string" ? old.trim() : "";
  return { myHandle: isHandle(trimmed) ? trimmed : "" };
}
