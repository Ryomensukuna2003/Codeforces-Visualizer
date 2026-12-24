/**
 * Codeforces requests always ask for English.
 * Run: `node src/lib/api-cache.test.mjs`
 */
import assert from "node:assert/strict";
import { inEnglish } from "./api-cache.ts";

const api = "https://codeforces.com/api/";

assert.equal(inEnglish(`${api}user.info?handles=tourist`), `${api}user.info?handles=tourist&lang=en`);
assert.equal(inEnglish(`${api}problemset.problems`), `${api}problemset.problems?lang=en`);
assert.equal(inEnglish(`${api}contest.list?gym=false`), `${api}contest.list?gym=false&lang=en`);
assert.equal(inEnglish(`${api}user.info?handles=a&lang=ru`), `${api}user.info?handles=a&lang=ru`);
assert.equal(inEnglish(`${api}user.info?lang=en&handles=a`), `${api}user.info?lang=en&handles=a`);
assert.equal(inEnglish("https://example.com/x?y=1"), "https://example.com/x?y=1");
assert.equal(inEnglish(`${api}user.info?handles=flang=x`), `${api}user.info?handles=flang=x&lang=en`);

console.log("api-cache: ok");
