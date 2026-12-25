import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ui = require('../renderer/cloudapi-core.js');
const engineDir = path.dirname(fileURLToPath(import.meta.url));
const engine = fs.readdirSync(engineDir).filter(name => /^cloudapi.*\.js$/.test(name) && !name.includes('.test.'))
  .map(name => fs.readFileSync(path.join(engineDir, name), 'utf8')).join('\n');
const codes = new Set();
for (const match of engine.matchAll(/safeResult\(\s*['"]([a-z0-9_]+)['"]/g)) codes.add(match[1]);
for (const match of engine.matchAll(/\bcode\s*:\s*['"]([a-z0-9_]+)['"]/g)) codes.add(match[1]);
for (const match of engine.matchAll(/fail\(\s*['"]([a-z0-9_]+)['"]/g)) codes.add(match[1]);

test('every literal engine result code has readable text', () => {
  assert.ok(codes.size > 20);
  for (const code of codes) assert.ok(ui.codeText(code).length > 8, `missing sentence for ${code}`);
  assert.match(ui.codeText('future_code'), /future_code/);
});
test('CSV cells neutralize spreadsheet formulas', () => {
  for (const value of ['=1+1', '+SUM(A1)', '-2', '@cmd', '  =1']) assert.equal(ui.csvCell(value)[0], "'");
  assert.equal(ui.csvCell('Asha'), 'Asha');
});
test('numbers keep their own country code', () => {
  assert.equal(ui.plus('9000000001'), '9000000001');
  assert.equal(ui.plus('+91 90000 00001'), '+919000000001');
  assert.deepEqual(ui.parsePasted('+971 50 123 4567\n9000000001, 9000000002;'), [{ number: '+971501234567' }, { number: '9000000001' }, { number: '9000000002' }]);
});
test('every audience choice gives phone numbers only', () => {
  const audiences = [{ id: 7, items: [{ jid: '919000000001@c.us', name: 'A' }, { jid: '1203@g.us' }, { jid: '555@lid' }] }];
  assert.deepEqual(ui.audienceFrom('saved', { audiences, audienceId: '7' }), [{ number: '+919000000001', name: 'A' }]);
  const leads = [{ number: '919000000002', type: 'hot', status: 'new' }, { number: '919000000003', type: 'cold', status: 'new' }];
  assert.deepEqual(ui.audienceFrom('leads', { leads, type: 'hot' }), [{ number: '+919000000002' }]);
  assert.deepEqual(ui.audienceFrom('all', { people: [{ number: '919000000004', name: 'B' }] }), [{ number: '+919000000004', name: 'B' }]);
});
test('only people without a record get a new permission record', () => {
  const people = [{ number: '919000000001' }];
  assert.deepEqual(ui.withoutPermission([{ number: '9000000001' }, { number: '+919000000001' }, { number: '+919000000002' }], people), [{ number: '+919000000002' }]);
});
test('START matches the same person with or without a country code', () => {
  assert.equal(ui.samePerson('919000000001', '9000000001'), true);
  assert.equal(ui.samePerson('919000000001', '919000000002'), false);
});
test('the send check accepts the previewed request and refuses a changed one', () => {
  const asked = { templateName: 'a', params: { 1: '{name}' }, audience: [{ number: '+919000000001' }] };
  assert.equal(ui.sameRequest(asked, structuredClone(asked)), true);
  assert.equal(ui.sameRequest(asked, { ...asked, audience: [] }), false);
  assert.equal(ui.sameRequest(null, asked), false);
});
test('health lines explain what to do only when something is wrong', () => {
  assert.equal(ui.healthLine({ id: 'webhook', state: 'ok', code: 'verified' }).advice, '');
  const quality = value => ui.healthLine({ id: 'quality', state: 'ok', code: 'quality_rating', value });
  assert.equal(quality('GREEN').good, true);
  assert.equal(quality('RED').good, false); assert.equal(quality('RED').bad, true); assert.match(quality('RED').advice, /Send less/);
  assert.equal(quality().good, false); assert.equal(quality().bad, false);
  const bad = ui.healthLine({ id: 'webhook', state: 'bad', code: 'unverified' });
  assert.equal(bad.good, false); assert.match(bad.advice, /callback URL/);
});
test('time remaining is written in hours and minutes', () => {
  assert.equal(ui.duration(200 * 60000), '3 h 20 min');
  assert.equal(ui.duration(5 * 60000), '5 min');
});
test('time left follows the engine windowUntil value', () => {
  assert.deepEqual(ui.timeLeft(61000, 1000), { open: true, ms: 60000, minutes: 1 });
  assert.equal(ui.timeLeft(999, 1000).open, false);
});

test('a pasted line can carry the name after the number', () => {
  assert.deepEqual(ui.parsePasted('919811110003, Kiran\nabc\n9811110001; 9811110002'),
    [{ number: '+919811110003', name: 'Kiran' }, { number: 'abc' }, { number: '9811110001' }, { number: '9811110002' }]);
});
test('a Meta error says what it means and keeps its code', () => {
  assert.match(ui.metaText(131026), /not be on WhatsApp.*131026/);
  assert.equal(ui.metaText(999), 'Meta error code 999.');
  assert.equal(ui.metaText(0), '');
});
test('sent includes delivered and read, delivered includes read', () => {
  const counts = { sent: 1, delivered: 4, read: 2, failed: 3 };
  assert.deepEqual(['sent', 'delivered', 'read', 'failed', 'replied'].map(s => ui.shownCount(counts, s)), [7, 6, 2, 3, 0]);
});
