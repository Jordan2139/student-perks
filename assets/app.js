import { site } from './config.js';
import { dateLabel, fetchCatalog, offerStatus, regionLabel, safeHttps, sortOptions } from './catalog.js';
import { defaultState, filterGroups, getResults, indexCatalog, parseState, serializeState, sortOffers } from './filters.js';
import { readSaved, readTheme, writeSaved, writeTheme } from './storage.js';
import { button, element, externalLink, offerCard, offerDetails } from './ui.js';

const $ = id => document.getElementById(id);
const search = $('search');
const grid = $('offer-grid');
const offerDialog = $('offer-dialog');
const filterDialog = $('filter-dialog');
const shareDialog = $('share-dialog');
const saved = readSaved();
let catalog, groups, index, state, draft, opener, notifyTimeout, countTimeout;
const now = () => Date.now();

function urlFor(next) {
  const url = new URL(location.href);
  url.search = serializeState(next, groups);
  url.hash = '';
  return url;
}

function setState(next, mode = 'replace') {
  state = next;
  const url = urlFor(next);
  if (url.href !== location.href) {
    if (mode === 'detail') history.pushState({ offerEntry: true }, '', url);
    else if (mode === 'push') history.pushState(null, '', url);
    else history.replaceState(history.state, '', url);
  }
  render();
}

function toggleValue(current, key, value) {
  return {
    ...current,
    [key]: current[key].includes(value) ? current[key].filter(item => item !== value) : [...current[key], value],
  };
}

function reset(current) {
  return { ...defaultState(), saved: current.saved };
}

function updateFilter(next, mobile) {
  if (mobile) {
    draft = next;
    syncFilters($('mobile-filters'), draft);
    const count = getResults(index, draft, groups, saved, now()).length;
    $('apply-mobile').textContent = `Show ${count} ${count === 1 ? 'offer' : 'offers'}`;
  } else setState(next);
}

function buildFilters(container, mobile) {
  const current = () => mobile ? draft : state;
  const apply = next => updateFilter(next, mobile);
  const advanced = element('details', 'advanced');
  advanced.append(element('summary', '', 'More filters'));
  for (const [key, group] of Object.entries(groups)) {
    if (!mobile && key === 'category') continue;
    const field = element('details', 'filter-group');
    field.dataset.group = key;
    field.open = key === 'price' || key === 'region';
    field.append(element('summary', '', group.label));
    const options = element('div', 'filter-options');
    const entries = Object.entries(group.options);
    if (key === 'region') entries.unshift(['ALL', 'All regions']);
    for (const [value, label] of entries) {
      const row = element('label', 'filter-option');
      const check = element('input');
      check.type = 'checkbox';
      check.value = value;
      const optionId = `${mobile ? 'mobile' : 'desktop'}-${key}-${value}`;
      const name = element('span', '', label);
      name.id = `${optionId}-label`;
      const count = element('span', 'option-count');
      count.id = `${optionId}-count`;
      check.setAttribute('aria-labelledby', name.id);
      check.setAttribute('aria-describedby', count.id);
      check.addEventListener('change', () => {
        if (value === 'ALL') {
          apply({ ...current(), region: check.checked ? [] : [site.defaultRegion] });
        } else apply(toggleValue(current(), key, value));
      });
      row.append(check, name, count);
      options.append(row);
    }
    if (key === 'price') {
      const range = element('fieldset', 'price-range');
      range.append(element('legend', '', 'Comparable monthly price (USD)'));
      const fields = element('div', 'range-fields');
      for (const [bound, label] of [['min', 'Min'], ['max', 'Max']]) {
        const row = element('label', '', label);
        const input = element('input');
        input.type = 'number';
        input.min = '0';
        input.max = '9999999';
        input.step = '0.01';
        input.name = bound;
        input.addEventListener('change', () => {
          if (!input.validity.valid) {
            input.reportValidity();
            return;
          }
          const next = { ...current(), [bound]: input.value === '' ? null : input.valueAsNumber };
          if (next.min != null && next.max != null && next.min > next.max) {
            [next.min, next.max] = [next.max, next.min];
          }
          apply(next);
        });
        row.append(input);
        fields.append(row);
      }
      range.append(fields);
      const annualRow = element('label', 'filter-option');
      const annual = element('input');
      annual.type = 'checkbox';
      annual.name = 'annual';
      annual.addEventListener('change', () => apply({ ...current(), annual: annual.checked }));
      annualRow.append(annual, ' Compare annual plans only');
      options.append(range, annualRow);
    }
    field.append(options);
    (group.advanced ? advanced : container).append(field);
  }
  container.append(advanced);
}

function syncFilters(container, current) {
  for (const group of container.querySelectorAll('[data-group]')) {
    const key = group.dataset.group;
    for (const check of group.querySelectorAll('input[type="checkbox"][value]')) {
      const value = check.value;
      const allRegions = key === 'region' && value === 'ALL';
      check.checked = allRegions ? current.region.length === 0 : current[key].includes(value);
      const next = { ...current, [key]: allRegions ? [] : [value] };
      check.parentElement.lastElementChild.textContent = getResults(index, next, groups, saved, now()).length;
    }
  }
  container.querySelector('[name="annual"]').checked = current.annual;
  for (const bound of ['min', 'max']) container.querySelector(`[name="${bound}"]`).value = current[bound] ?? '';
}

function buildCategories() {
  const bar = $('categories');
  for (const [key, label] of [['all', 'All'], ...Object.entries(catalog.categories)]) {
    const tab = button(label, '', () => setState(key === 'all' ? { ...state, category: [] } : toggleValue(state, 'category', key)));
    tab.dataset.category = key;
    tab.append(element('span'));
    bar.append(tab);
  }
}

function renderCategories() {
  const available = new Set(index.flatMap(item => item.values.category));
  for (const tab of $('categories').children) {
    const key = tab.dataset.category;
    const all = key === 'all';
    const pressed = all ? !state.category.length : state.category.includes(key);
    tab.hidden = !(all || pressed || available.has(key));
    tab.setAttribute('aria-pressed', pressed);
    tab.lastElementChild.textContent = getResults(index, { ...state, category: all ? [] : [key] }, groups, saved, now()).length;
  }
}

function renderChips() {
  const row = $('active-filters');
  row.replaceChildren();
  function chip(label, next) {
    const control = button(`${label} ×`, '', () => {
      setState(next);
      (row.querySelector('button') ?? $('results-title')).focus();
    });
    control.setAttribute('aria-label', `Remove filter: ${label}`);
    row.append(control);
  }
  if (state.q) chip(state.q, { ...state, q: '' });
  for (const [key, group] of Object.entries(groups)) {
    if (key === 'region' && state.region.length === 1 && state.region[0] === site.defaultRegion) continue;
    if (key === 'region' && !state.region.length) chip('All regions', { ...state, region: [site.defaultRegion] });
    for (const value of state[key]) chip(group.options[value], toggleValue(state, key, value));
  }
  if (state.min != null) chip(`From $${state.min}/mo`, { ...state, min: null });
  if (state.max != null) chip(`Up to $${state.max}/mo`, { ...state, max: null });
  if (state.annual) chip('Annual billing', { ...state, annual: false });
  if (row.childElementCount) row.append(button('Clear all', 'clear-chip', () => {
    setState(reset(state));
    search.focus();
  }));
}

function issueUrl(template, title = '', fields = {}) {
  if (!safeHttps(site.repository)) return '';
  const url = new URL(`${site.repository.replace(/\/$/, '')}/issues/new`);
  url.search = new URLSearchParams({ template, ...(title ? { title } : {}), ...fields });
  return url.href;
}

function notice(message) {
  clearTimeout(notifyTimeout);
  const box = $('notification');
  box.textContent = message;
  box.hidden = false;
  notifyTimeout = setTimeout(() => { box.hidden = true; }, 2800);
}

async function share(offer = '') {
  const url = urlFor({ ...state, offer });
  try {
    await navigator.clipboard.writeText(url.href);
    notice('Link copied');
    // A toast outside a modal is inert, so announce the copy within the offer as well.
    if (offerDialog.open) {
      const status = element('p', 'card-meta', 'Link copied');
      status.setAttribute('role', 'status');
      $('offer-details').prepend(status);
      setTimeout(() => status.remove(), 2800);
    }
  } catch {
    const input = $('share-url');
    input.value = url.href;
    shareDialog.showModal();
    input.select();
  }
}

function save(id) {
  const inDialog = offerDialog.open;
  saved.has(id) ? saved.delete(id) : saved.add(id);
  writeSaved(saved);
  render(true);
  const selector = `[data-save="${id}"]`;
  ((inDialog ? offerDialog : grid).querySelector(selector) ?? $('results-title')).focus();
}

function openOffer(id) {
  opener = document.activeElement;
  setState({ ...state, offer: id }, 'detail');
}

function closeOffer() {
  if (history.state?.offerEntry) history.back();
  else setState({ ...state, offer: '' });
}

function renderOffer(refresh) {
  if (!state.offer) {
    if (offerDialog.open) offerDialog.close();
    return;
  }
  if (offerDialog.open && offerDialog.dataset.offer === state.offer && !refresh) return;
  offerDialog.dataset.offer = state.offer;
  const offer = catalog.offers.find(record => record.id === state.offer);
  const title = $('offer-title');
  title.textContent = offer ? `${offer.provider} · ${offer.plan}` : 'Offer unavailable';
  const body = $('offer-details');
  body.replaceChildren(offer ? offerDetails(offer, catalog, {
    saved, save, share: () => share(offer.id),
    report: issueUrl('incorrect-offer.yml', `Update ${offer.provider} ${offer.plan} [${offer.id}]`, { 'offer-id': offer.id }),
  }, now()) : element('p', '', 'This offer ID is no longer in the catalog.'));
  if (!offerDialog.open) {
    offerDialog.showModal();
    title.focus();
  }
}

function render(refresh = false) {
  search.value = state.q;
  $('sort').value = state.sort;
  $('browse-link').href = urlFor({ ...state, saved: false, offer: '' });
  $('saved-link').href = urlFor({ ...state, saved: true, offer: '' });
  $('browse-link').toggleAttribute('aria-current', !state.saved);
  $('saved-link').toggleAttribute('aria-current', state.saved);
  $(state.saved ? 'saved-link' : 'browse-link').setAttribute('aria-current', 'page');
  $('saved-count').hidden = !saved.size;
  $('saved-count').textContent = saved.size;
  $('hero-title').textContent = state.saved ? 'Your saved offers.' : 'Being a student pays off.';
  $('hero-description').textContent = state.saved ? 'Compare the offers you’ve bookmarked on this device.'
    : 'Find student rates, free software, and benefits you can claim through school.';
  $('results-title').textContent = state.saved ? 'Saved offers' : 'Browse offers';
  renderCategories();
  syncFilters($('desktop-filters'), state);
  renderChips();
  const offers = sortOffers(getResults(index, state, groups, saved, now()), state.sort, state.annual);
  clearTimeout(countTimeout);
  countTimeout = setTimeout(() => {
    const region = state.region.length === 1 ? ` · ${regionLabel(state.region[0])}` : '';
    $('result-count').textContent = `${offers.length} ${offers.length === 1 ? 'offer' : 'offers'}${region}`;
  }, 160);
  grid.replaceChildren(...offers.map(offer => offerCard(offer, catalog, { saved, save, open: openOffer }, now())));
  const empty = $('empty-state');
  empty.hidden = offers.length > 0;
  if (!offers.length) {
    const noneSaved = state.saved && !saved.size;
    empty.replaceChildren(
      element('h3', '', noneSaved ? 'Nothing saved yet' : 'No matching offers'),
      element('p', '', noneSaved ? 'Use the bookmark button on any offer to find it here later.' : 'Try another search or clear filters to see more offers.'),
      button(noneSaved ? 'Browse offers' : 'Clear filters', 'button outline', () => {
        setState({ ...reset(state), saved: !noneSaved && state.saved }, 'push');
        search.focus();
      }),
    );
  }
  renderOffer(refresh);
}

function configureTheme(theme) {
  if (theme) document.documentElement.dataset.theme = theme;
  const effective = theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  $('theme-toggle').setAttribute('aria-label', `Switch to ${effective === 'dark' ? 'light' : 'dark'} theme`);
}

function configureSite() {
  document.querySelectorAll('[data-site-name]').forEach(node => { node.textContent = site.name; });
  document.title = `${site.name} — The student offer directory`;
  document.querySelector('meta[property="og:title"]').content = document.title;
  if (safeHttps(site.canonical)) {
    const link = element('link');
    link.rel = 'canonical';
    link.href = site.canonical;
    document.head.append(link);
  }
  configureTheme(readTheme());
  $('theme-toggle').addEventListener('click', () => {
    const current = document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const theme = current === 'dark' ? 'light' : 'dark';
    writeTheme(theme);
    configureTheme(theme);
  });
  if (safeHttps(site.repository)) {
    $('project-links').append(
      externalLink('GitHub repository', site.repository),
      externalLink('Submit a missing offer', issueUrl('new-offer.yml')),
      externalLink('Report an issue', issueUrl('incorrect-offer.yml')),
    );
  }
}

function bindCatalog() {
  buildCategories();
  buildFilters($('desktop-filters'), false);
  buildFilters($('mobile-filters'), true);
  for (const [value, label] of Object.entries(sortOptions)) $('sort').add(new Option(label, value));
  search.disabled = false;
  search.value = state.q;
  search.addEventListener('input', () => setState({ ...state, q: search.value, offer: '' }));
  $('sort').addEventListener('change', () => setState({ ...state, sort: $('sort').value }));
  $('reset-filters').addEventListener('click', () => setState(reset(state)));
  $('share-results').addEventListener('click', () => share());
  for (const [id, isSaved] of [['browse-link', false], ['saved-link', true]]) {
    $(id).addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setState({ ...state, saved: isSaved, offer: '' }, 'push');
    });
  }
  $('filter-launch').addEventListener('click', () => {
    updateFilter({ ...state }, true);
    filterDialog.showModal();
    $('close-filters').focus();
  });
  $('apply-mobile').addEventListener('click', () => {
    setState(draft);
    filterDialog.close();
  });
  $('clear-mobile').addEventListener('click', () => updateFilter(reset(draft), true));
  $('close-filters').addEventListener('click', () => filterDialog.close());
  $('close-offer').addEventListener('click', closeOffer);
  offerDialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeOffer();
  });
  offerDialog.addEventListener('close', () => {
    const returnTo = grid.querySelector(`[data-detail="${offerDialog.dataset.offer}"]`);
    (opener?.isConnected ? opener : returnTo ?? $('results-title')).focus();
    opener = null;
  });
  window.addEventListener('popstate', () => {
    state = parseState(location.search, groups);
    render();
  });
}

async function init() {
  const empty = $('empty-state');
  empty.hidden = true;
  grid.setAttribute('aria-busy', 'true');
  $('result-count').textContent = 'Loading catalog…';
  try {
    catalog = await fetchCatalog();
    groups = filterGroups(catalog);
    index = indexCatalog(catalog);
    state = parseState(location.search, groups);
    bindCatalog();
    const checked = catalog.offers.map(offer => offer.lastVerifiedAt).filter(Boolean).sort().at(-1);
    $('last-updated').textContent = checked ? `Catalog checked ${dateLabel(checked)}` : '';
    const available = catalog.offers.filter(offer => offerStatus(offer, now()) !== 'archived');
    for (const [count, label] of [
      [available.length, 'offers across all regions'],
      [available.filter(offer => offer.offerTypes.includes('free')).length, 'free while eligible'],
      [available.filter(offer => offerStatus(offer, now()) === 'expiring').length, 'expiring soon'],
    ]) {
      const item = element('span');
      item.append(element('strong', '', count), ` ${label}`);
      $('catalog-summary').append(item);
    }
    for (const id of ['categories', 'sidebar', 'result-tools']) $(id).hidden = false;
    render();
  } catch (error) {
    console.error(error);
    $('result-count').textContent = 'Catalog unavailable';
    empty.hidden = false;
    empty.replaceChildren(
      element('h3', '', 'Couldn’t load the offers'),
      element('p', '', 'Check your connection and try again.'),
      button('Retry', 'button outline', init),
    );
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}

configureSite();
init();
