import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const core = require('./cloudapi-core.js');

test('phone input uses the renderer rule and STOP matching is whole normalized text', () => {
  assert.equal(core.phone('98765 43210'), '919876543210');
  assert.equal(core.phone('+1 415 555 1234'), '14155551234');
  assert.equal(core.phone('12345'), '');
  assert.equal(core.stopMatch('STOP!!!', ['stop']), 'stop');
  assert.equal(core.stopMatch('please stop', ['stop']), '');
});

test('rates use the longest prefix and do not price an unknown country', () => {
  const rates = { currency: 'INR', gst: 18, byPrefix: { '91': { marketing: 0.8631 }, '9198': { marketing: 0.2 } } };
  assert.deepEqual(core.rateEstimate(['919876543210', '14155551234'], 'marketing', rates), {
    count: 2, unpriced: 1, amountUnits: 2000, gstUnits: 360, totalUnits: 2360, currency: 'INR',
  });
});

test('template creation validates fields and builds supported components', () => {
  const bad = core.templatePayload({ name: 'Bad Name', category: 'AUTHENTICATION', language: 'en', body: '{{1}} hello' });
  assert.ok(bad.errors.some(x => x.field === 'name'));
  assert.ok(bad.errors.some(x => x.field === 'body'));
  const good = core.templatePayload({ name: 'order_update', category: 'UTILITY', language: 'en', body: 'Hello {{1}} today', examples: ['Sam'],
     quickReplies: ['Yes'] });
  assert.equal(good.payload.components[0].type, 'BODY');
  assert.equal(good.payload.components[1].buttons[0].type, 'QUICK_REPLY');
});

test('sendable templates allow supported components and reject unsupported ones', () => {
  const base = { status: 'APPROVED', category: 'UTILITY', parameter_format: 'POSITIONAL', components: [{ type: 'BODY', text: 'Hi {{1}}' }] };
  assert.equal(core.templateSendability(base).sendable, true);
  assert.deepEqual(core.templateSendability({ ...base, components: [...base.components, { type: 'CAROUSEL' }] }), { sendable: false, why: 'component' });
});

test('24 hour window closes exactly at the boundary and future timestamps count as now', () => {
  const now = 100000000;
  assert.equal(core.inWindow(now - 86399000, now), true);
  assert.equal(core.inWindow(now - 86400000, now), false);
  assert.equal(core.inWindow(now + 60000, now), true);
});
