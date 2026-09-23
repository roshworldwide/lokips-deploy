// Run: node --experimental-strip-types --test src/logos.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { companyLogoCandidates } from "./lib/logos.ts";
import { knownOrgDomain } from "./lib/companyData.ts";

// A name that is definitely not in the curated table. This is the case that
// was rendering someone else's logo.
const UNKNOWN = "For Tech Private Limited";

test("an unconfirmed company gets no logo source at all", () => {
  assert.equal(knownOrgDomain(UNKNOWN), null, "fixture must be absent from the curated table");
  assert.deepEqual(companyLogoCandidates(UNKNOWN, 44), []);
});

test("no candidate is ever a fuzzy name search or a guessed domain", () => {
  const names = [UNKNOWN, "Acme Consulting LLP", "Zzyzx Holdings", "Google", "Microsoft", ""];
  for (const name of names) {
    for (const url of companyLogoCandidates(name, 44)) {
      // Name-search CDNs answer an unknown company with a generic monogram at
      // 200 OK, so an onError fallback never fires — that is what made wrong
      // logos look confirmed.
      assert.doesNotMatch(url, /logo\.dev|clearbit|\/name\//, `${name} -> ${url}`);
      // Every candidate must be keyed on a domain we actually curated.
      const domain = knownOrgDomain(name);
      assert.ok(domain, `${name} produced a candidate without a curated domain`);
      assert.ok(url.includes(`domain=${domain}`), `${name} -> ${url}`);
    }
  }
});

test("a curated company still resolves to its real logo", () => {
  // Whichever entries the table actually carries — the fix must not have
  // turned every logo off.
  const curated = ["Google", "Microsoft", "Amazon", "Meta", "Apple"].filter(n => knownOrgDomain(n));
  assert.ok(curated.length > 0, "expected the curated table to carry some well-known companies");
  for (const name of curated) {
    const [url, ...rest] = companyLogoCandidates(name, 64);
    assert.ok(url?.startsWith("https://www.google.com/s2/favicons?domain="), `${name} -> ${url}`);
    assert.deepEqual(rest, [], "one trustworthy source is enough");
  }
});

test("blank and punctuation-only names yield nothing", () => {
  for (const name of ["", "   ", "—", "???"]) {
    assert.deepEqual(companyLogoCandidates(name, 44), []);
  }
});

test("the requested pixel size is clamped into the service's range", () => {
  const name = ["Google", "Microsoft", "Apple"].find(n => knownOrgDomain(n));
  assert.ok(name, "need one curated company for this check");
  assert.match(companyLogoCandidates(name, 5000)[0], /sz=256$/);
  assert.match(companyLogoCandidates(name, 1)[0], /sz=16$/);
});
