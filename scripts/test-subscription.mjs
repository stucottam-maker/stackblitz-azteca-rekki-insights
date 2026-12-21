import test from 'node:test';
import assert from 'node:assert/strict';
import { accessExpiry } from '../app/lib/subscription.ts';

const prices = new Set(['price_ok']);
const item = { current_period_end: 300, price: { id: 'price_ok', recurring: {} } };
const expiry = (changes = {}) => accessExpiry({ status: 'active', items: { data: [item] }, ...changes }, prices);

test('only active or unexpired trial periods qualify', () => {
  assert.equal(expiry(), 300);
  assert.equal(expiry({ status: 'trialing', trial_end: 200 }), 200);
  assert.equal(expiry({ status: 'trialing' }), 0);
  assert.equal(expiry({ cancel_at: 100 }), 100);
  for (const status of ['canceled', 'past_due', 'unpaid', 'paused', 'incomplete', 'incomplete_expired']) {
    assert.equal(expiry({ status }), 0);
  }
  assert.equal(expiry({ pause_collection: {} }), 0);
});
test('other prices and nonrecurring items grant no access', () => {
  for (const price of [{id:'price_unknown',recurring:{}}, {id:'price_ok'}]) {
    assert.equal(expiry({ items: { data: [{...item, price}] } }), 0);
  }
});
