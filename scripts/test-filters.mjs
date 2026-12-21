import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { deadlineTime, monthlyPrice, offerStatus, priceLabel, safeHttps, savingsPercent } from '../assets/catalog.js';
import { defaultState, filterGroups, getResults, indexCatalog, normalize, parseState, serializeState, sortOffers } from '../assets/filters.js';
import { readSaved, readTheme, writeSaved, writeTheme } from '../assets/storage.js';
import { validateCatalog } from './validate-catalog.mjs';

const read = async name => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url)));
const [offers, categories, verification] = await Promise.all(['offers', 'categories', 'verification-methods'].map(read));
const fixture = { offers, categories, verification };
const groups = filterGroups(fixture);
const index = indexCatalog(fixture);
const checkTime = Date.parse('2026-12-21T12:00:00Z');
const byId = id => offers.find(offer => offer.id === id);
const saved = new Set(['spotify-premium-student-us', 'notion-education-plus']);
const find = (overrides = {}, timestamp = checkTime) =>
  getResults(index, { ...defaultState(), ...overrides }, groups, saved, timestamp).map(offer => offer.id);

test('normalized search finds names, synonyms, categories and school-email methods', () => {
  for (const [q, id] of [
    ['  sPoTiFy ', 'spotify-premium-student-us'], ['office', 'microsoft-office-365-a1'],
    ['Gemini', 'google-ai-pro-student-us'], ['coding', 'jetbrains-student-pack'],
    ['.edu', 'notion-education-plus'], ['music', 'apple-music-student-us'],
    ['figjam', 'figma-education'], ['CODÉDEX', 'codedex-github-education'],
    ['Notion accredited', 'notion-education-plus'],
  ]) assert.ok(find({ q }).includes(id), q);
  assert.ok(!find({ q: '.edu' }).includes('canva-campus'));
  assert.ok(!find({ q: 'AI' }).includes('apple-music-student-us'));
  assert.deepEqual(find({ q: 'uoirldnxff' }), []);
  assert.equal(normalize('  Crème — .EDU '), 'creme edu');
});

test('options OR within categories and types and AND with verification', () => {
  const ids = find({ category: ['music', 'streaming'], type: ['trial', 'bundle'], verify: ['sheerid'] });
  assert.ok(ids.includes('spotify-premium-student-us'));
  assert.ok(ids.includes('hulu-disney-student-us'));
  assert.ok(!ids.includes('paramount-plus-student-us'));
  assert.ok(!ids.includes('apple-music-student-us'));
  assert.deepEqual(find({ category: ['music'], verify: ['school'] }), []);
});

test('price, offer and payment categories do not confuse trials with ongoing free access', () => {
  assert.ok(find({ price: ['free'] }).includes('notion-education-plus'));
  assert.ok(!find({ price: ['free'] }).includes('google-ai-pro-student-us'));
  assert.ok(find({ price: ['trial'], payment: ['required'] }).includes('google-ai-pro-student-us'));
  assert.ok(find({ type: ['credit'], payment: ['not_required'] }).includes('azure-for-students-us'));
  assert.match(priceLabel(byId('microsoft-office-365-a1')), /participating schools/i);
  assert.match(priceLabel(byId('azure-for-students-us')), /\$100 credit/);
});

test('monthly price filters use comparable USD paid rates and annual equivalents', () => {
  assert.ok(find({ max: 1, annual: true }).includes('headspace-student-us'));
  assert.ok(!find({ max: 1, annual: true }).includes('notion-education-plus'));
  assert.ok(!find({ max: 20 }).includes('azure-for-students-us'));
  assert.ok(!find({ min: 5, max: 6 }).includes('spotify-premium-student-us'));
  assert.ok(!find({ region: ['GB'], max: 10 }).includes('spotify-premium-student-gb'));
  assert.equal(monthlyPrice(byId('walmart-plus-student-us'), true), 49 / 12);
  assert.equal(monthlyPrice(byId('microsoft-office-365-a1')), null);
});

test('region filters preserve separate local plans and keep unknown regions explicit', () => {
  assert.deepEqual(find({ q: 'Spotify' }), ['spotify-premium-student-us']);
  assert.deepEqual(find({ q: 'Spotify', region: ['GB'] }), ['spotify-premium-student-gb']);
  assert.equal(find({ q: 'Spotify', region: [] }).length, 3);
  assert.deepEqual(find({ q: 'The Economist', region: ['UNKNOWN'] }), ['economist-student']);
  assert.deepEqual(find({ q: 'The Economist', region: ['WORLD'] }), []);
});

test('URL state round trips with canonical order and safe invalid-value handling', () => {
  const state = parseState('?region=GB&region=CA&type=trial&type=discount&verify=sheerid&min=20&max=6&annual=1&sort=price&view=saved&offer=spotify-premium-student-gb&q=%20Spotify%20', groups);
  const url = serializeState(state, groups);
  assert.deepEqual(parseState(url, groups), state);
  assert.equal(url, 'q=Spotify&verify=sheerid&region=CA&region=GB&type=trial&type=discount&min=6&max=20&annual=1&sort=price&view=saved&offer=spotify-premium-student-gb');
  assert.deepEqual(parseState('?region=bad&sort=constructor&price=unknown&offer=%3Cscript%3E&min=NaN', groups), defaultState());
  assert.deepEqual(parseState('?region=ALL', groups).region, []);
});

test('saved view applies ordinary filters to bookmarks', () => {
  assert.deepEqual(new Set(find({ saved: true })), saved);
  assert.deepEqual(find({ saved: true, q: 'notes' }), ['notion-education-plus']);
});

test('sort orders leave incomparable offers at the end and round verified comparisons', () => {
  const set = ['notion-education-plus', 'hulu-disney-student-us', 'spotify-premium-student-us', 'headspace-student-us'].map(byId);
  assert.equal(sortOffers(set, 'free')[0].id, 'notion-education-plus');
  assert.equal(sortOffers(set, 'recommended')[0].id, 'spotify-premium-student-us');
  assert.equal(sortOffers(set, 'name')[0].id, 'headspace-student-us');
  assert.equal(sortOffers(set, 'price')[0].id, 'headspace-student-us');
  assert.equal(sortOffers(set, 'price').at(-1).id, 'notion-education-plus');
  assert.equal(sortOffers(set, 'savings')[0].id, 'hulu-disney-student-us');
  assert.equal(savingsPercent(byId('hulu-disney-student-us')), 50);
  assert.equal(savingsPercent(byId('spotify-premium-student-us')), null);
});

test('deadlines and review times are based on fixed test dates', () => {
  const gemini = byId('google-ai-pro-student-us');
  assert.equal(offerStatus(gemini, checkTime), 'expiring');
  assert.equal(offerStatus(gemini, Date.parse('2027-01-01T11:59:59Z')), 'expiring');
  assert.equal(offerStatus(gemini, Date.parse('2027-01-01T12:00:00Z')), 'archived');
  assert.equal(offerStatus(byId('spotify-premium-student-us'), Date.parse('2027-02-01T00:00:00Z')), 'review');
  assert.equal(deadlineTime('2026-12-31T23:59:59-05:00'), Date.parse('2027-01-01T04:59:59Z'));
  assert.ok(!find({ q: 'Gemini' }, Date.parse('2027-01-02')).includes(gemini.id));
  assert.ok(find({ q: 'Gemini', status: ['archived'] }, Date.parse('2027-01-02')).includes(gemini.id));
  assert.equal(sortOffers(offers, 'expiry')[0].id, gemini.id);
});

test('schema rejects duplicate IDs, invalid currencies, unsupported prices and expired active records', () => {
  assert.deepEqual(validateCatalog(offers).errors, []);
  assert.match(validateCatalog([...offers, offers[0]], checkTime).errors.join('\n'), /duplicate ID/);
  const record = structuredClone(byId('spotify-premium-student-us'));
  record.pricing.currency = 'ZZZ';
  record.pricing.rates[0].regular = 4;
  const errors = validateCatalog([record], checkTime).errors.join('\n');
  assert.match(errors, /invalid ISO currency/);
  assert.match(errors, /comparison must be above/);
  assert.match(validateCatalog([byId('google-ai-pro-student-us')], Date.parse('2027-01-02')).errors.join('\n'), /deadline passed/);
});

test('outbound links reject unsafe protocols and credentials', () => {
  assert.equal(safeHttps('javascript:alert(1)'), null);
  assert.equal(safeHttps('https://student@example.org/'), null);
  assert.equal(safeHttps('http://example.org/'), null);
  assert.equal(safeHttps('https://www.spotify.com/us/student/'), 'https://www.spotify.com/us/student/');
});

test('favorites and theme tolerate corrupt and unavailable storage', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map([['student-perks:saved', '{']]);
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    } });
    assert.deepEqual(readSaved(), new Set());
    writeSaved(saved);
    assert.deepEqual(readSaved(), saved);
    writeTheme('dark');
    assert.equal(readTheme(), 'dark');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Disabled'); } });
    assert.deepEqual(readSaved(), new Set());
    assert.equal(readTheme(), null);
    assert.doesNotThrow(() => writeSaved(saved));
    assert.doesNotThrow(() => writeTheme('dark'));
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});
