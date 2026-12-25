'use strict';
const commentflow = require('../renderer/commentflow.js');

// A number a person typed. A bare 10-digit one is Indian; with + or 00 in front
// the country code is already there and must not be touched (+65 9123 4567).
function phone(value) {
  const text = String(value ?? '').trim();
  if (/^(\+|00)/.test(text)) return /^00/.test(text) ? waId(text.replace(/^00/, '')) : waId(text);
  return commentflow.phone(value);
}

// A number that came from Meta always carries its country code. Never add one.
function waId(value) {
  const number = String(value ?? '').replace(/[\s+()-]/g, '');
  return /^\d{7,15}$/.test(number) ? number : '';
}

const digits = (v) => String(v == null ? '' : v).replace(/\D/g, '');
const tail = (n) => digits(n).slice(-10);
const optoutNorm = (v) => String(v || '').toLowerCase().replace(/[\s.!?,;:'"*_~-]+/g, ' ').trim();
const clean = (v, n = 200) => typeof v === 'string' ? v.slice(0, n) : '';
const validId = (v) => /^[0-9]{5,30}$/.test(String(v || ''));
const count = (o, k) => { o[k] = (o[k] || 0) + 1; };

function templateSendability(t) {
  const fail = (why) => ({ sendable: false, why });
  if (t.status !== 'APPROVED') return fail('not_approved');
  if (!['MARKETING', 'UTILITY'].includes(t.category)) return fail('category');
  if (!['POSITIONAL', 'NAMED', undefined, null].includes(t.parameter_format)) return fail('parameter_format');
  const cs = Array.isArray(t.components) ? t.components : [];
  for (const c of cs) {
    if (c.type === 'HEADER' && !['TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT'].includes(c.format)) return fail('header');
    if (c.type === 'HEADER' && c.format === 'TEXT' && /{{\s*[^{}]+?\s*}}/.test(String(c.text || ''))) return fail('header_variable');
    if (['BODY', 'FOOTER'].includes(c.type)) continue;
    if (c.type === 'HEADER') continue;
    if (c.type === 'BUTTONS') {
      if (!Array.isArray(c.buttons) || c.buttons.some(b => !['QUICK_REPLY', 'PHONE_NUMBER', 'URL'].includes(b.type))) return fail('buttons');
      if (c.buttons.some(b => b.type === 'URL' && /{{\s*[^{}]+?\s*}}/.test(String(b.url || '')))) return fail('button_variable');
      continue;
    }
    return fail('component');
  }
  if (!cs.some(c => c.type === 'BODY')) return fail('body');
  return { sendable: true, why: '' };
}
function variableKeys(text, format = 'POSITIONAL') {
  const matches = [...String(text || '').matchAll(/{{\s*([^{}]+?)\s*}}/g)].map(m => m[1].trim());
  if (format === 'NAMED') return [...new Set(matches)];
  return [...new Set(matches.map(Number).filter(Number.isFinite))].sort((a, b) => a - b).map(String);
}
function parameterValue(params, key, person, fallback = 'there') {
  const raw = Array.isArray(params) ? params[Number(key) - 1] : params?.[key];
  const name = String(person?.name || '').trim().split(/\s+/)[0] || fallback;
  return raw == null ? '' : String(raw).replaceAll('{name}', name);
}
function renderText(text, params, person = {}, fallback = 'there', format = 'POSITIONAL') {
  return String(text || '').replace(/{{\s*([^{}]+?)\s*}}/g, (_m, rawKey) => {
    const key = String(rawKey).trim();
    return parameterValue(params, key, person, fallback);
  });
}
function validateParams(text, params, people = [], fallback = 'there', format = 'POSITIONAL') {
  const missing = [];
  const invalid = [];
  for (const key of variableKeys(text, format)) {
    const value = parameterValue(params, key, people[0] || {}, fallback);
    if (!value.trim()) missing.push(key);
    else if (/[\n\t]/.test(value) || / {5,}/.test(value)) invalid.push(key);
  }
  if (missing.length) return { code: 'params_missing', fields: missing };
  return invalid.length ? { code: 'params_invalid', fields: invalid } : null;
}
function rateEstimate(numbers, category, rates) {
  let units = 0, unpriced = 0;
  for (const n of numbers) {
    const prefixes = Object.keys(rates.byPrefix || {}).filter(p => n.startsWith(p)).sort((a, b) => b.length - a.length);
    const raw = prefixes.length ? rates.byPrefix[prefixes[0]]?.[category] : null;
    if (!Number.isFinite(raw)) { unpriced++; continue; }
    units += Math.round(raw * 10000);
  }
  const gst = Math.round(units * Number(rates.gst || 0) / 100);
  return { count: numbers.length, unpriced, amountUnits: units, gstUnits: gst, totalUnits: units + gst, currency: rates.currency || 'INR' };
}
function inWindow(lastInbound, now) { return Number(lastInbound) > 0 && now - Number(lastInbound) < 24 * 3600000; }
function stopMatch(text, words) { const v = optoutNorm(text); return v && (words || []).map(optoutNorm).includes(v) ? v : ''; }

function templatePayload(input) {
  const errors = [];
  const add = (field, code) => errors.push({ field, code });
  const name = String(input.name || '');
  if (!/^[a-z0-9_]{1,512}$/.test(name)) add('name', 'bad_format');
  if (!['MARKETING', 'UTILITY'].includes(input.category)) add('category', 'bad_format');
  if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(input.language || '')) add('language', 'bad_format');
  const header = String(input.header || ''), body = String(input.body || ''), footer = String(input.footer || '');
  if (header.length > 60 || /{{\s*[^{}]+?\s*}}/.test(header)) add('header', 'bad_format');
  if (/{{|}}/.test(body.replace(/{{\d+}}/g, ''))) add('body', 'bad_format');
  const vars = [...body.matchAll(/{{(\d+)}}/g)].map(m => Number(m[1]));
  const badOrder = vars.some((value, index) => value !== index + 1);
  const edgeVariable = /{{\d+}}$/.test(body) || /^{{\d+}}/.test(body);
  if (!body.length || body.length > 1024 || badOrder || edgeVariable) add('body', 'bad_format');
  if (footer.length > 60 || /{{\s*\d+\s*}}/.test(footer)) add('footer', 'bad_format');
  const examples = Array.isArray(input.examples) ? input.examples : [];
  for (let i = 0; i < vars.length; i++) if (!String(examples[i] || '').trim()) add(`examples.${i}`, 'required');
  const replies = Array.isArray(input.quickReplies) ? input.quickReplies : [];
  const badReplies = replies.length > 3 || replies.some(x => !String(x).trim() || String(x).length > 25)
    || new Set(replies.map(x => String(x).toLowerCase())).size !== replies.length;
  if (badReplies) add('quickReplies', 'bad_format');
  const url = input.urlButton;
  const urlVars = url ? (String(url.url || '').match(/{{\s*[^{}]+?\s*}}/g) || []).length : 0;
  let validUrl = false;
  try { const parsed = new URL(String(url?.url || '').replace(/{{\d+}}/g, 'sample')); validUrl = parsed.protocol === 'https:'; } catch {}
  if (url && (String(url.label || '').length > 25 || !validUrl
      || String(url.label || '').length < 1 || urlVars > 0)) add('urlButton', 'bad_format');
  if (errors.length) return { errors };
  const components = [];
  if (header) components.push({ type: 'HEADER', format: 'TEXT', text: header });
  components.push({ type: 'BODY', text: body, example: vars.length ? { body_text: [examples.slice(0, vars.length)] } : undefined });
  if (footer) components.push({ type: 'FOOTER', text: footer });
  if (replies.length || url) components.push({ type: 'BUTTONS', buttons: [...replies.map(text => ({ type: 'QUICK_REPLY', text })),
     ...(url ? [{ type: 'URL', text: url.label, url: url.url }] : [])] });
  return { payload: { name, category: input.category, language: input.language, components } };
}

module.exports = { digits, phone, waId, tail, optoutNorm, clean, validId, templateSendability, renderText, variableKeys, validateParams,
   parameterValue, rateEstimate, inWindow, stopMatch,
   templatePayload, count };
