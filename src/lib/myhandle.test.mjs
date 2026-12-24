/**
 * The "my handle" storage migration, run through the installed zustand `persist`.
 * Run: `node src/lib/myhandle.test.mjs`
 *
 * The store options below mirror contextProvider.tsx (`version`, `partialize`,
 * `migrate`, `merge`); the pure helpers are the real module.
 */
import assert from "node:assert/strict";
import { createStore } from "zustand/vanilla";
import { persist } from "zustand/middleware";
import { HANDLE_STORE_VERSION, migrateStoredHandle, sameHandle } from "./myhandle.ts";

const HANDLE_RE = /^[A-Za-z0-9_.-]{1,24}$/;
const isHandle = (h) => HANDLE_RE.test(h);

assert.equal(sameHandle("Benq", "benq"), true);
assert.equal(sameHandle("", ""), false);
assert.equal(sameHandle("a", "b"), false);

assert.deepEqual(migrateStoredHandle({ username: " Benq " }, 0, isHandle), { myHandle: "Benq" });
assert.deepEqual(migrateStoredHandle({ username: "a&b" }, 0, isHandle), { myHandle: "" });
assert.deepEqual(migrateStoredHandle({ username: 5 }, 0, isHandle), { myHandle: "" });
assert.deepEqual(migrateStoredHandle(null, 0, isHandle), { myHandle: "" });
assert.deepEqual(migrateStoredHandle({ myHandle: "x" }, 1, isHandle), { myHandle: "x" });

function makeStorage(initial) {
  const data = new Map(initial ? [["cfstats.handle", initial]] : []);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

function makeStore(storage, fromUrl = "") {
  return createStore(
    persist(
      (set) => ({
        username: "",
        myHandle: "",
        setMyHandle: (h) => set({ myHandle: h, username: h }),
        setUsername: (h) => set({ username: h }),
      }),
      {
        name: "cfstats.handle",
        storage: {
          getItem: (n) => {
            const s = storage.getItem(n);
            return s === null ? null : JSON.parse(s);
          },
          setItem: (n, v) => storage.setItem(n, JSON.stringify(v)),
          removeItem: (n) => storage.removeItem(n),
        },
        version: HANDLE_STORE_VERSION,
        partialize: (s) => ({ myHandle: s.myHandle }),
        migrate: (p, v) => migrateStoredHandle(p, v, isHandle),
        merge: (persisted, current) => {
          const stored = persisted?.myHandle;
          const myHandle = typeof stored === "string" && isHandle(stored) ? stored : "";
          return { ...current, myHandle, username: fromUrl || myHandle };
        },
      }
    )
  );
}

// Old shape is migrated and rewritten on load.
{
  const storage = makeStorage(JSON.stringify({ state: { username: "Benq" }, version: 0 }));
  const store = makeStore(storage);
  assert.equal(store.getState().myHandle, "Benq");
  assert.equal(store.getState().username, "Benq");
  assert.deepEqual(JSON.parse(storage.getItem("cfstats.handle")), {
    state: { myHandle: "Benq" },
    version: 1,
  });
}

// An unversioned legacy record has no `version` number: it is not migrated, and is ignored safely.
{
  const storage = makeStorage(JSON.stringify({ state: { username: "Benq" } }));
  const store = makeStore(storage);
  assert.equal(store.getState().myHandle, "");
}

// A current record loads as is, and the URL handle wins for what is on screen only.
{
  const storage = makeStorage(JSON.stringify({ state: { myHandle: "me" }, version: 1 }));
  const store = makeStore(storage, "tourist");
  assert.equal(store.getState().myHandle, "me");
  assert.equal(store.getState().username, "tourist");
  store.getState().setUsername("Benq");
  assert.equal(JSON.parse(storage.getItem("cfstats.handle")).state.myHandle, "me");
  store.getState().setMyHandle("you");
  assert.deepEqual(JSON.parse(storage.getItem("cfstats.handle")).state, { myHandle: "you" });
}

// Empty storage: the URL handle is shown, nothing is stored as mine.
{
  const storage = makeStorage(null);
  const store = makeStore(storage, "tourist");
  assert.equal(store.getState().username, "tourist");
  assert.equal(store.getState().myHandle, "");
}

// A stored handle that is not well formed is dropped.
{
  const storage = makeStorage(JSON.stringify({ state: { myHandle: "a&b" }, version: 1 }));
  assert.equal(makeStore(storage).getState().myHandle, "");
}

console.log("myhandle.test.mjs: ok");
