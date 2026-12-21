import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { safeHttps, deadlineTime } from '../assets/catalog.js';

const read = async name => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const [schema, categories, verification] = await Promise.all(['schema', 'categories', 'verification-methods'].map(read));
const currencies = new Set(Intl.supportedValuesOf('currency'));
const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const reservedRegions = new Set(['ALL', 'ZZ', 'UN', 'QO', 'XA', 'XB', 'EZ']);

function isoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

function isoDateTime(value) {
  const parts = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  return Boolean(parts && isoDate(parts[1]) && Number.isFinite(Date.parse(value)));
}

const formats = { date: isoDate, 'date-time': isoDateTime, uri: value => Boolean(safeHttps(value)) };

function matchesType(value, type) {
  if (type === 'array') return Array.isArray(value);
  if (type === 'null') return value === null;
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return Number.isFinite(value);
  if (type === 'object') return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  return typeof value === type;
}

// Validate the JSON Schema keywords used in data/schema.json without dependencies.
function validateShape(value, rule, path, errors) {
  const fail = message => errors.push(`${path}: ${message}`);
  if (rule.$ref) return validateShape(value, schema.$defs[rule.$ref.split('/').at(-1)], path, errors);
  if (rule.type && ![rule.type].flat().some(type => matchesType(value, type))) {
    return fail(`expected ${[rule.type].flat().join(' or ')}`);
  }
  if (rule.anyOf && !rule.anyOf.some(option => {
    const problems = [];
    validateShape(value, option, path, problems);
    return problems.length === 0;
  })) fail('invalid format');
  if (rule.enum && !rule.enum.includes(value)) fail('unknown value');
  if (typeof value === 'string') {
    if (rule.minLength && value.trim().length < rule.minLength) fail('missing text');
    if (rule.maxLength && value.length > rule.maxLength) fail('string too long');
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) fail('invalid pattern');
    if (rule.format && !formats[rule.format](value)) fail(`invalid ${rule.format}`);
  }
  if (typeof value === 'number') {
    if (value < rule.minimum || value <= rule.exclusiveMinimum || value >= rule.exclusiveMaximum) fail('number out of range');
  }
  if (Array.isArray(value)) {
    if (value.length < rule.minItems) fail('missing entries');
    if (rule.uniqueItems && new Set(value.map(item => JSON.stringify(item))).size !== value.length) fail('duplicate entries');
    if (rule.items) value.forEach((item, i) => validateShape(item, rule.items, `${path}[${i}]`, errors));
  } else if (value && typeof value === 'object' && rule.properties) {
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) fail(`missing ${key}`);
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(rule.properties, key)) validateShape(item, rule.properties[key], `${path}.${key}`, errors);
      else if (rule.additionalProperties === false) fail(`unknown field ${key}`);
    }
  }
}

export function validateCatalog(offers, now = Date.now()) {
  const errors = [];
  const warnings = [];
  validateShape(offers, schema, 'offers', errors);
  if (errors.length) return { errors, warnings };
  const ids = new Set();
  const variants = new Set();
  const today = new Date(now).toISOString().slice(0, 10);
  for (const offer of offers) {
    const { id, pricing, eligibility, offerTypes, redemption, sources } = offer;
    const emit = (target, message) => target.push(`${id}: ${message}`);
    const fail = message => emit(errors, message);
    if (ids.has(id)) fail('duplicate ID');
    ids.add(id);
    const signature = [offer.providerId, offer.plan.toLowerCase(), ...[...eligibility.regions].sort()].join('|');
    if (variants.has(signature)) fail('duplicate provider, plan, and region');
    variants.add(signature);
    for (const category of [offer.category, ...offer.secondaryCategories]) {
      if (!Object.hasOwn(categories, category)) fail(`unknown category ${category}`);
    }
    if (offer.secondaryCategories.includes(offer.category)) fail('primary category repeated as secondary');
    const { provider, methods, paths, emailRequired } = offer.verification;
    if (!Object.hasOwn(verification.providers, provider)) fail('unknown verification provider');
    if (methods.some(method => !Object.hasOwn(verification.methods, method))) fail('unknown verification method');
    if (paths.flat().some(method => !methods.includes(method))) fail('verification path contains an unlisted method');
    if (emailRequired && !methods.includes('email')) fail('school email marked required but not listed as a verification method');
    if (eligibility.regions.some(region => !['WORLD', 'UNKNOWN'].includes(region)
      && (reservedRegions.has(region) || !regionNames.of(region)))) fail('unknown region code');
    if (eligibility.regions.includes('UNKNOWN') && eligibility.regions.length > 1) fail('unconfirmed region cannot be combined with confirmed regions');
    if (pricing.currency && !currencies.has(pricing.currency)) fail('invalid ISO currency');
    if (!pricing.currency && (pricing.rates.length || pricing.credit != null)) fail('currency required for amounts');
    if (new Set(pricing.rates.map(rate => rate.period)).size !== pricing.rates.length) fail('duplicate billing period');
    if (pricing.rates.some(rate => rate.regular != null && rate.regular <= rate.amount)) fail('comparison must be above the student price');
    if (offerTypes.includes('free') && (pricing.rates.length || offerTypes.includes('trial'))) fail('free-while-eligible conflicts with paid or limited free access');
    if (offerTypes.includes('trial') && !pricing.initial?.free) fail('limited free access requires a free introductory term');
    if (offerTypes.includes('credit') && (pricing.rates.length || offerTypes.includes('free'))) fail('credits cannot be treated as ordinary recurring prices');
    if (offerTypes.includes('bundle') !== Boolean(offer.bundle.length)) fail('bundle type and components must agree');
    if (pricing.percentOff != null && !offerTypes.includes('discount')) fail('percentage savings requires a discount');
    if (pricing.initial?.free && !offerTypes.includes('trial')) fail('free introductory term requires the limited free access type');
    if (!safeHttps(redemption.url)) fail('redemption URL must use HTTPS without credentials');
    if (sources.some(source => !safeHttps(source.url) || source.checkedAt > today)) fail('invalid source URL or check date');
    if (offer.lastVerifiedAt && offer.lastVerifiedAt > today) fail('last check is in the future');
    if (offer.nextReviewAt && offer.nextReviewAt < offer.lastVerifiedAt) fail('review is scheduled before last check');
    if (offer.status === 'active') {
      const support = new Set(sources.flatMap(source => source.supports));
      if (!offer.lastVerifiedAt || !offer.nextReviewAt) fail('active offer requires check and review dates');
      if (!['benefits', 'eligibility', 'redemption'].every(field => support.has(field))) fail('active offer missing official evidence for core fields');
      if ((pricing.rates.length || pricing.percentOff != null || pricing.initial || pricing.credit != null) && !support.has('pricing')) fail('missing pricing evidence');
      if (offer.redeemBy && !support.has('deadline')) fail('missing evidence for redemption deadline');
      if (offer.redeemBy && deadlineTime(offer.redeemBy) <= now) fail('redemption deadline passed for an active record');
    }
    if (offer.nextReviewAt && offer.nextReviewAt < today && !['withdrawn', 'expired'].includes(offer.status)) {
      emit(warnings, `review overdue since ${offer.nextReviewAt}`);
    }
  }
  return { errors, warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const offers = await read('offers');
  const { errors, warnings } = validateCatalog(offers);
  warnings.forEach(warning => console.warn(warning));
  errors.forEach(error => console.error(error));
  if (errors.length) process.exitCode = 1;
  else console.log(`Validated ${offers.length} catalog records (${warnings.length} warnings).`);
}
