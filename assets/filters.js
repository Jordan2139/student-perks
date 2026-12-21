import {
  eligibility, durations, renewals, restrictions, types, prices, payments, statuses,
  offerStatus, savingsPercent, monthlyPrice, deadlineTime, regionLabel, sortOptions,
} from './catalog.js';
import { site } from './config.js';

export function filterGroups(catalog) {
  const regions = new Set(['US', 'CA', 'GB', 'EU', 'WORLD', 'UNKNOWN']);
  catalog.offers.forEach(offer => offer.eligibility.regions.forEach(region => regions.add(region)));
  return {
    category: { label: 'Category', options: catalog.categories },
    price: { label: 'Price', options: prices },
    verify: { label: 'Verification provider', options: catalog.verification.providers },
    student: { label: 'Eligibility', options: eligibility },
    region: { label: 'Region', options: Object.fromEntries([...regions].map(region => [region, regionLabel(region)])) },
    type: { label: 'Offer type', options: types, advanced: true },
    method: { label: 'Verification requirements', options: catalog.verification.methods, advanced: true },
    duration: { label: 'Duration', options: durations, advanced: true },
    renewal: { label: 'Renewal', options: renewals, advanced: true },
    payment: { label: 'Payment method', options: payments, advanced: true },
    access: { label: 'Access restrictions', options: restrictions, advanced: true },
    status: { label: 'Status', options: statuses, advanced: true },
  };
}

export function defaultState() {
  return {
    q: '', category: [], price: [], verify: [], student: [], region: [site.defaultRegion],
    type: [], method: [], duration: [], renewal: [], payment: [], access: [], status: [],
    min: null, max: null, annual: false, sort: 'recommended', saved: false, offer: '',
  };
}

export function parseState(search, groups) {
  const params = new URLSearchParams(search);
  const state = defaultState();
  state.q = (params.get('q') ?? '').trim().slice(0, 200);
  for (const [key, { options }] of Object.entries(groups)) {
    const values = params.getAll(key);
    const valid = Object.keys(options).filter(value => values.includes(value));
    if (key !== 'region' || valid.length || values.includes('ALL')) {
      state[key] = key === 'region' && values.includes('ALL') ? [] : valid;
    }
  }
  for (const key of ['min', 'max']) {
    const value = params.get(key);
    if (value && /^\d{1,7}(?:\.\d{1,2})?$/.test(value)) state[key] = Number(value);
  }
  if (state.min != null && state.max != null && state.min > state.max) {
    [state.min, state.max] = [state.max, state.min];
  }
  state.annual = params.get('annual') === '1';
  state.saved = params.get('view') === 'saved';
  if (Object.hasOwn(sortOptions, params.get('sort'))) state.sort = params.get('sort');
  const id = params.get('offer');
  if (id && /^[a-z\d]+(?:-[a-z\d]+)*$/.test(id) && id.length <= 100) state.offer = id;
  return state;
}

export function serializeState(state, groups) {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set('q', state.q.trim());
  for (const [key, { options }] of Object.entries(groups)) {
    const values = Object.keys(options).filter(value => state[key].includes(value));
    if (key === 'region' && values.length === 1 && values[0] === site.defaultRegion) continue;
    if (key === 'region' && !values.length) params.set(key, 'ALL');
    values.forEach(value => params.append(key, value));
  }
  for (const key of ['min', 'max']) if (state[key] != null) params.set(key, state[key]);
  if (state.annual) params.set('annual', '1');
  if (state.sort !== 'recommended') params.set('sort', state.sort);
  if (state.saved) params.set('view', 'saved');
  if (state.offer) params.set('offer', state.offer);
  return params.toString();
}

export function normalize(value) {
  return value.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function indexCatalog(catalog) {
  return catalog.offers.map(offer => {
    const { verification, eligibility: criteria } = offer;
    const category = [offer.category, ...offer.secondaryCategories];
    return {
      offer,
      search: normalize([
        offer.provider, offer.plan, offer.summary, ...offer.aliases, ...offer.benefits,
        ...category.map(key => catalog.categories[key]), ...criteria.notes,
        ...criteria.studentTypes.map(key => eligibility[key]), catalog.verification.providers[verification.provider],
        ...verification.methods.map(key => catalog.verification.methods[key]), ...verification.notes,
      ].join(' ')),
      values: {
        category, region: criteria.regions, student: criteria.studentTypes, verify: [verification.provider],
        method: verification.methods, duration: [offer.duration.kind], payment: [offer.pricing.payment],
        type: offer.offerTypes, renewal: offer.renewal, access: criteria.restrictions,
        price: [
          ...offer.offerTypes.filter(type => type === 'free' || type === 'trial'),
          ...(offer.offerTypes.includes('discount') ? ['paid'] : []),
        ],
      },
    };
  });
}

function regionMatches(available, selected) {
  const eu = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU',
    'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];
  return selected.some(region => available.includes(region)
    || (available.includes('WORLD') && region !== 'UNKNOWN')
    || (region === 'EU' && available.some(country => eu.includes(country)))
    || (available.includes('EU') && eu.includes(region)));
}

export function getResults(index, state, groups, saved, now = Date.now(), omit = '') {
  const requiresEmail = /(?:^|\s)\.edu(?=\s|$)/i.test(state.q);
  const query = state.q.replace(/(^|\s)\.edu(?=\s|$)/gi, '$1');
  const tokens = normalize(query).split(' ').filter(Boolean);
  return index.filter(({ offer, search, values }) => {
    if (state.saved && !saved.has(offer.id)) return false;
    const status = offerStatus(offer, now, site.expiryWindowDays);
    if (status === 'archived' && !state.status.includes('archived')) return false;
    if (requiresEmail && !values.method.includes('email')) return false;
    if (!tokens.every(token => token.length <= 2 ? ` ${search} `.includes(` ${token} `) : search.includes(token))) return false;
    if (state.annual && !offer.pricing.rates.some(rate => rate.period === 'year')) return false;
    if (state.min != null || state.max != null) {
      const comparable = monthlyPrice(offer, state.annual);
      if (comparable == null || comparable < (state.min ?? 0) || comparable > (state.max ?? Infinity)) return false;
    }
    return Object.keys(groups).every(key => {
      if (key === omit || !state[key].length) return true;
      if (key === 'region') return regionMatches(values.region, state.region);
      const options = key === 'status' ? [status] : values[key];
      return state[key].some(value => options.includes(value));
    });
  }).map(item => item.offer);
}

const byName = new Intl.Collator('en-US', { sensitivity: 'base', numeric: true });

export function sortOffers(offers, sort, annual = false) {
  const name = (a, b) => byName.compare(a.provider, b.provider) || byName.compare(a.plan, b.plan);
  const currencies = [...new Set(offers.filter(offer => offer.pricing.rates.length).map(offer => offer.pricing.currency))];
  const currency = currencies.length === 1 ? currencies[0] : 'USD';
  const compare = {
    recommended: (a, b) => (a.featuredRank ?? Infinity) - (b.featuredRank ?? Infinity),
    name,
    free: (a, b) => Number(b.offerTypes.includes('free')) - Number(a.offerTypes.includes('free')),
    savings: (a, b) => (savingsPercent(b) ?? -1) - (savingsPercent(a) ?? -1),
    price: (a, b) => (monthlyPrice(a, annual, currency) ?? Infinity) - (monthlyPrice(b, annual, currency) ?? Infinity),
    recent: (a, b) => (b.lastVerifiedAt ?? '').localeCompare(a.lastVerifiedAt ?? ''),
    expiry: (a, b) => (deadlineTime(a.redeemBy) ?? Infinity) - (deadlineTime(b.redeemBy) ?? Infinity),
  };
  return [...offers].sort((a, b) => compare[sort](a, b) || name(a, b) || a.id.localeCompare(b.id));
}
