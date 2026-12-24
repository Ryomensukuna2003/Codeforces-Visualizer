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

assert.deepEqual(migrateStoredHandle({ username: "Benq" }, 0, isHandle), { myHandle: "", unconfirmed: "Benq" });
assert.deepEqual(migrateStoredHandle({ username: " Benq " }, 0, isHandle), { myHandle: "", unconfirmed: "Benq" });
assert.deepEqual(migrateStoredHandle({ username: "a&b" }, 0, isHandle), { myHandle: "", unconfirmed: "" });
assert.deepEqual(migrateStoredHandle({ username: 5 }, 0, isHandle), { myHandle: "", unconfirmed: "" });
assert.deepEqual(migrateStoredHandle(null, 0, isHandle), { myHandle: "", unconfirmed: "" });
assert.deepEqual(migrateStoredHandle({ myHandle: "x", unconfirmed: "y" }, 1, isHandle), { myHandle: "x", unconfirmed: "y" });
assert.deepEqual(migrateStoredHandle({ myHandle: "x" }, 1, isHandle), { myHandle: "x", unconfirmed: "" });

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
        unconfirmed: "",
        setMyHandle: (h) => set({ myHandle: h, unconfirmed: "", username: h }),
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
        partialize: (s) => ({ myHandle: s.myHandle, unconfirmed: s.unconfirmed }),
        migrate: (p, v) => migrateStoredHandle(p, v, isHandle),
        merge: (persisted, current) => {
          const ok = (v) => (typeof v === "string" && isHandle(v) ? v : "");
          const myHandle = ok(persisted?.myHandle);
          const unconfirmed = ok(persisted?.unconfirmed);
          return { ...current, myHandle, unconfirmed, username: fromUrl || myHandle || unconfirmed };
        },
      }
    )
  );
}

const stored = (storage) => JSON.parse(storage.getItem("cfstats.handle"));

// Old shape: not trusted as mine, opens every visit, rewritten on load.
{
  const storage = makeStorage(JSON.stringify({ state: { username: "Benq" }, version: 0 }));
  const store = makeStore(storage);
  assert.equal(store.getState().myHandle, "");
  assert.equal(store.getState().unconfirmed, "Benq");
  assert.equal(store.getState().username, "Benq");
  assert.deepEqual(stored(storage), { state: { myHandle: "", unconfirmed: "Benq" }, version: 1 });

  // A second visit reads the rewritten record and still opens Benq.
  const again = makeStore(storage);
  assert.equal(again.getState().username, "Benq");
  assert.equal(again.getState().myHandle, "");

  // Claiming it clears `unconfirmed`.
  again.getState().setMyHandle("Benq");
  assert.deepEqual(stored(storage).state, { myHandle: "Benq", unconfirmed: "" });
}

// A current record loads as is, and the URL handle wins for what is on screen only.
{
  const storage = makeStorage(JSON.stringify({ state: { myHandle: "me", unconfirmed: "" }, version: 1 }));
  const store = makeStore(storage, "tourist");
  assert.equal(store.getState().myHandle, "me");
  assert.equal(store.getState().username, "tourist");
  store.getState().setUsername("Benq");
  assert.equal(stored(storage).state.myHandle, "me");
  store.getState().setMyHandle("you");
  assert.deepEqual(stored(storage).state, { myHandle: "you", unconfirmed: "" });
}

// The URL handle wins over an unconfirmed one, and does not erase it.
{
  const storage = makeStorage(JSON.stringify({ state: { myHandle: "", unconfirmed: "Benq" }, version: 1 }));
  const store = makeStore(storage, "tourist");
  assert.equal(store.getState().username, "tourist");
  store.getState().setUsername("x");
  assert.equal(stored(storage).state.unconfirmed, "Benq");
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
  const storage = makeStorage(JSON.stringify({ state: { myHandle: "a&b", unconfirmed: "c d" }, version: 1 }));
  const s = makeStore(storage).getState();
  assert.equal(s.myHandle, "");
  assert.equal(s.unconfirmed, "");
}

console.log("myhandle.test.mjs: ok");
