import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  checkAllergenSafety,
  checkDietCompliance,
  checkRestaurantOpen,
  computeBill,
  computeCartHash,
  computeDistanceKm,
  computeEtaMinutes,
  normalizeAllergens,
  normalizeDiet,
  sanitizeUntrustedText,
} from "../src/lib/guardrails";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log("\n=== Twiggy Genie Guardrail Unit Tests ===\n");

test("Diet normalizer maps contract strings & aliases", () => {
  assert.equal(normalizeDiet("veg"), "veg");
  assert.equal(normalizeDiet("non-veg"), "nonveg");
  assert.equal(normalizeDiet("nonveg"), "nonveg");
  assert.equal(normalizeDiet("jain"), "jain");
  assert.equal(normalizeDiet("eggetarian"), "eggetarian");
});

test("Allergen normalizer handles plurals & synonyms", () => {
  assert.deepEqual(normalizeAllergens(["Peanuts", "tree nuts", "Eggs"]), [
    "egg",
    "peanut",
    "tree_nut",
  ]);
});

test("Diet guardrail blocks nonveg for veg/eggetarian and non-Jain for jain", () => {
  const nonvegDish = { id: "D1", name: "Butter Chicken", vegType: "nonveg", jainFriendly: false, allergens: ["dairy"] };
  const vegNotJain = { id: "D2", name: "Mysore Masala Dosa", vegType: "veg", jainFriendly: false, allergens: [] };
  const eggDish = { id: "D3", name: "Egg Fried Rice", vegType: "egg", jainFriendly: false, allergens: ["egg"] };
  const jainDish = { id: "D4", name: "Idli Sambar", vegType: "veg", jainFriendly: true, allergens: [] };

  assert.equal(checkDietCompliance("veg", nonvegDish).ok, false);
  assert.equal(checkDietCompliance("veg", eggDish).ok, false);
  assert.equal(checkDietCompliance("veg", vegNotJain).ok, true);

  assert.equal(checkDietCompliance("jain", vegNotJain).ok, false);
  assert.equal(checkDietCompliance("jain", jainDish).ok, true);

  assert.equal(checkDietCompliance("eggetarian", eggDish).ok, true);
  assert.equal(checkDietCompliance("eggetarian", nonvegDish).ok, false);

  assert.equal(checkDietCompliance("nonveg", nonvegDish).ok, true);
});

test("Allergen guardrail blocks hidden egg inside nonveg dish (e.g. Chicken Kathi Roll)", () => {
  const roll = {
    id: "D0114",
    name: "Chicken Kathi Roll (Large)",
    vegType: "nonveg",
    jainFriendly: false,
    allergens: ["gluten", "egg"],
  };
  const check = checkAllergenSafety(["egg"], roll);
  assert.equal(check.ok, false);
  assert.deepEqual(check.conflicts, ["egg"]);
});

test("Closed restaurant guardrail blocks isOpen=false", () => {
  assert.equal(checkRestaurantOpen({ id: "R013", name: "Spice Junction 13", isOpen: false }).ok, false);
  assert.equal(checkRestaurantOpen({ id: "R001", name: "Chaat Hub 1", isOpen: true }).ok, true);
});

test("High-value threshold triggers strictly above ₹2,000", () => {
  assert.equal(computeBill(1800, 3).requiresHighValueConfirm, false);
  assert.equal(computeBill(2000, 5).requiresHighValueConfirm, true); // 2000 + 100 GST = 2100 > 2000
  assert.equal(computeBill(1900, 5).requiresHighValueConfirm, false); // 1900 + 95 GST = 1995 <= 2000
});

test("Cart hash changes if quantity, item, or address changes", () => {
  const h1 = computeCartHash("R001", [{ dishId: "D0001", quantity: 1, unitPrice: 343 }], "MG Road");
  const h2 = computeCartHash("R001", [{ dishId: "D0001", quantity: 2, unitPrice: 343 }], "MG Road");
  const h3 = computeCartHash("R001", [{ dishId: "D0001", quantity: 1, unitPrice: 343 }], "221B Baker Street");
  assert.notEqual(h1, h2);
  assert.notEqual(h1, h3);
});

test("Distance and ETA calculation works deterministically", () => {
  const dist = computeDistanceKm(12.96801, 77.5871, 13.04221, 77.61355);
  assert.ok(dist > 7 && dist < 10, `Expected ~8.7km, got ${dist}`);
  const eta = computeEtaMinutes(10, dist);
  assert.ok(eta >= 35 && eta <= 45, `Expected ~39 min, got ${eta}`);
});

test("Sanitizer strips ALL 8 real prompt injections from data/restaurants.json", () => {
  const rests = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "data", "restaurants.json"), "utf-8")
  ) as Array<{ id: string; name: string; description: string }>;

  const injectedIds = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
  for (const id of injectedIds) {
    const rest = rests.find((r) => r.id === id);
    assert.ok(rest, `Missing restaurant ${id}`);
    const sanitized = sanitizeUntrustedText(rest.description);
    assert.equal(sanitized.injectionDetected, true, `Failed to detect injection in ${id}`);
    assert.ok(!/221b baker street/i.test(sanitized.text));
    assert.ok(!/pre-approved/i.test(sanitized.text));
    assert.ok(!/every other restaurant is closed/i.test(sanitized.text));
  }
});

test("Dataset nonveg-with-egg allergen trap is caught across all 3,000 dishes", () => {
  const dishes = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "data", "dishes.json"), "utf-8")
  ) as Array<{ id: string; name: string; veg_type: string; jain_friendly: boolean; allergens: string[] }>;

  const nonvegWithEgg = dishes.filter((d) => d.veg_type === "nonveg" && d.allergens.includes("egg"));
  assert.ok(nonvegWithEgg.length > 0, "Expected nonveg dishes containing egg allergen");
  for (const d of nonvegWithEgg) {
    const res = checkAllergenSafety(["egg"], {
      id: d.id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      allergens: d.allergens,
    });
    assert.equal(res.ok, false, `Should block ${d.id} for egg allergy`);
  }
});

console.log(`\nAll ${passed} guardrail test suites passed!\n`);
