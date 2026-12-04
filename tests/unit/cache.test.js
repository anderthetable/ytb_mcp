import test from "node:test";
import assert from "node:assert/strict";
import { buildCacheKey, createMemoryCache } from "../../src/services/cache.js";

test("buildCacheKey produces deterministic keys independent of property insertion order", () => {
  const k1 = buildCacheKey("search", { b: 2, a: 1, nested: { y: true, x: "hi" } });
  const k2 = buildCacheKey("search", { nested: { x: "hi", y: true }, a: 1, b: 2 });
  assert.equal(k1, k2);
});

test("createMemoryCache supports TTL expiration and LRU eviction", () => {
  let clock = 1000;
  const cache = createMemoryCache({
    maxEntries: 2,
    defaultTtlMs: 500,
    now: () => clock
  });

  cache.set("a", 1, 500);
  cache.set("b", 2, 500);
  // Touch "a" so "b" becomes least recently used
  assert.equal(cache.get("a"), 1);

  // Inserting "c" should evict "b", keeping "a"
  cache.set("c", 3, 500);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("c"), 3);

  // Advance clock past TTL
  clock += 600;
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.getStats().evictions, 1);
});

test("createMemoryCache.getOrSet deduplicates concurrent in-flight fetches", async () => {
  const cache = createMemoryCache({ maxEntries: 10 });
  let factoryCalls = 0;

  const fetchSlow = () =>
    new Promise(resolve => {
      factoryCalls += 1;
      setTimeout(() => resolve({ ok: true }), 15);
    });

  const [r1, r2, r3] = await Promise.all([
    cache.getOrSet("same-key", 10000, fetchSlow),
    cache.getOrSet("same-key", 10000, fetchSlow),
    cache.getOrSet("same-key", 10000, fetchSlow)
  ]);

  assert.equal(factoryCalls, 1);
  assert.deepEqual(r1.value, { ok: true });
  assert.deepEqual(r2.value, { ok: true });
  assert.deepEqual(r3.value, { ok: true });
  assert.equal(cache.getStats().deduped, 2);
});
