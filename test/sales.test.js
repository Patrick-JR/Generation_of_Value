import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { csv, orderFilter, summarizeSales, validFlutterwaveSignature } from '../server/sales.js';

test('CSV quotes commas and neutralizes spreadsheet formulas', () => {
  const result = csv([['Name', 'Phone'], ['=1+1', '+260'], ['A, "B"', 20]]);
  assert.match(result, /"'=1\+1","'\+260"/);
  assert.match(result, /"A, ""B""","20"/);
});

test('report dates are bounded in Zambia time and invalid dates are rejected', () => {
  const range = orderFilter({ from: '2026-12-15', to: '2026-12-15' }).OR[0].paidAt;
  assert.equal(range.gte.toISOString(), '2026-12-14T22:00:00.000Z');
  assert.equal(range.lt.toISOString(), '2026-12-15T22:00:00.000Z');
  assert.throws(() => orderFilter({ from: '2026-02-30' }), /Invalid date/);
});

test('paid revenue excludes pending orders and reports refunds separately', () => {
  assert.deepEqual(summarizeSales([
    { status: 'pending', totalMinor: 30000 },
    { status: 'paid', paidAt: new Date(), totalMinor: 12599, refundedMinor: 599 },
    { status: 'refunded', paidAt: new Date(), totalMinor: 4000, refundedMinor: 4000 },
  ]), { grossMinor: 16599, refundedMinor: 4599, paidOrders: 2, pendingOrders: 1 });
});

test('webhook verification binds the signature to the raw body', () => {
  const body = '{"event":"charge.completed"}';
  const key = 'test-signing-key';
  const sig = createHmac('sha256', key).update(body).digest('base64');
  assert.ok(validFlutterwaveSignature(body, sig, key));
  assert.equal(validFlutterwaveSignature(body + ' ', sig, key), false);
  assert.equal(validFlutterwaveSignature(body, sig, ''), false);
});
