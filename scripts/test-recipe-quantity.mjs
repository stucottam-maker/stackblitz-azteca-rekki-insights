import assert from "node:assert/strict";
import test from "node:test";
import { convertQuantity, completeRecipeCost } from "../app/lib/recipeQuantity.ts";

test("kitchen units and nested recipe yields scale in both directions", () => {
  assert.equal(convertQuantity(250,"g","kg"),0.25);
  assert.equal(convertQuantity(1.25,"litres","ml"),1250);
  assert.equal(convertQuantity(100,"ml","ltr"),0.1);
  assert.equal(convertQuantity(2,"ea","pieces"),2);
});
test("explicit invoice pack sizes scale the price only once", () => {
  assert.equal(convertQuantity(500,"g","2 x 1kg"),0.25);
  assert.equal(convertQuantity(1,"l","4 × 250 ml"),1);
  assert.equal(convertQuantity(2,"6 x 500g","kg"),6);
  assert.equal(convertQuantity(3,"each","12 units"),0.25);
});
test("ambiguous units and malformed quantities cannot grant a cost", () => {
  for(const [a,b] of [["ml","g"],["can","portion"],["each","bunch"],["kg","case"],["g","0 kg"],["g","2 x kg"],["","kg"]]){
    assert.equal(convertQuantity(3,a,b),null);
  }
  for(const n of [Infinity,NaN,-1,0]) assert.equal(convertQuantity(n,"g","kg"),null);
});
test("never save a partial batch cost as a usable sub-recipe price", () => {
  assert.equal(completeRecipeCost([1.3,0.7]),2);
  for(const lines of [[],[1,null],[1,NaN],[Infinity],[3,-2]]) assert.equal(completeRecipeCost(lines),null);
});
