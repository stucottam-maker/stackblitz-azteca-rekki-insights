import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from '../app/lib/packMeasure.ts';
const cases = [
  ['1.5 kg', { amount: 1.5, unit: 'kg' }],
  ['1,5 kg', { amount: 1.5, unit: 'kg' }],
  ['0.125 kg', { amount: 0.125, unit: 'kg' }],
  ['500g', { amount: 0.5, unit: 'kg' }],
  ['6 x 500g', { amount: 3, unit: 'kg' }],
  ['500g × 6', { amount: 3, unit: 'kg' }],
  ['4 × 750 ml', { amount: 3, unit: 'L' }],
  ['6x1.5L', { amount: 9, unit: 'L' }],
  ['2 litres', { amount: 2, unit: 'L' }],
  ['1,000g', null],
  ['2 x 3 x 500g', null],
  ['1 kg + 500g', null],
  ['0g', null],
  ['12 each', null],
  [null, null],
];
for (const [input, expected] of cases) {
  test('measure ' + String(input), () => assert.deepEqual(measure(input), expected));
}
