import {
  priceLabel, rateLabel, money, savingsPercent, offerStatus, dateLabel, regionLabel,
  eligibility, statuses, durations, renewals, restrictions, payments, safeHttps,
} from './catalog.js';

export function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
}

export function button(label, className, action) {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

export function externalLink(label, href, className = '') {
  const target = safeHttps(href);
  if (!target) return element('span', '', 'Link unavailable');
  const link = element('a', className, label);
  link.href = target;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function officialLink(offer) {
  return externalLink('View offer ↗', offer.redemption.url, 'button primary');
}

function saveButton(offer, actions) {
  const label = `${actions.saved.has(offer.id) ? 'Remove saved offer' : 'Save offer'}: ${offer.provider} ${offer.plan}`;
  const control = button('', 'icon-button save-button', () => actions.save(offer.id));
  control.setAttribute('aria-label', label);
  control.setAttribute('aria-pressed', actions.saved.has(offer.id));
  control.title = label;
  control.dataset.save = offer.id;
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M6 4.5h12v15l-6-4-6 4z');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.7');
  path.setAttribute('stroke-linejoin', 'round');
  icon.append(path);
  control.append(icon);
  return control;
}

export function offerCard(offer, catalog, actions, now) {
  const card = element('article', 'offer-card');
  const top = element('div', 'card-top');
  const mark = element('span', 'monogram', offer.mark ?? offer.provider.slice(0, 2).toUpperCase());
  mark.dataset.tone = ['green', 'sand', 'neutral'][offer.providerId.charCodeAt(0) % 3];
  mark.setAttribute('aria-hidden', 'true');
  const identity = element('div', 'card-identity');
  identity.append(element('p', 'provider', offer.provider), element('h3', '', offer.plan));
  top.append(mark, identity, saveButton(offer, actions));
  const price = element('div', '');
  price.append(element('p', 'card-price', priceLabel(offer)));
  const comparison = offer.pricing.rates.find(rate => rate.regular != null);
  if (comparison) {
    price.append(element('p', 'comparison', `Usually ${rateLabel({ ...comparison, amount: comparison.regular }, offer.pricing.currency)} · up to ${savingsPercent(offer)}% less`));
  } else if (offer.pricing.initial && offer.pricing.rates.length && priceLabel(offer) === offer.pricing.initial.label) {
    price.append(element('p', 'comparison', `Then ${rateLabel(offer.pricing.rates[0], offer.pricing.currency)}`));
  }
  if (offer.pricing.initial && priceLabel(offer) !== offer.pricing.initial.label) {
    price.append(element('p', 'comparison', offer.pricing.initial.label));
  }
  const region = offer.eligibility.regions.map(regionLabel).join(', ');
  const verify = offer.verification.provider === 'unknown' ? 'Verification service unconfirmed'
    : catalog.verification.providers[offer.verification.provider];
  const status = offerStatus(offer, now);
  const links = element('div', 'card-actions');
  const detail = button('Details', 'button outline', () => actions.open(offer.id));
  detail.dataset.detail = offer.id;
  detail.setAttribute('aria-label', `Details for ${offer.provider} ${offer.plan}`);
  if (status !== 'archived') links.append(officialLink(offer));
  links.append(detail);
  const student = eligibility[offer.eligibility.studentTypes[0]];
  const meta = element('p', 'card-meta', `${student} · ${region}`);
  meta.append(element('br'), verify);
  card.append(top, price, element('p', 'card-desc', offer.summary), meta);
  if (offer.caveat) card.append(element('p', 'card-caveat', offer.caveat));
  if (status !== 'active') {
    card.append(element('p', 'status-note', status === 'expiring' ? `Redeem by ${dateLabel(offer.redeemBy)}` : statuses[status]));
  }
  card.append(links);
  return card;
}

function list(values) {
  const node = element('ul');
  values.forEach(value => node.append(element('li', '', value)));
  return node;
}

function facts(rows) {
  const node = element('dl', 'detail-facts');
  for (const [label, value] of rows) {
    node.append(element('dt', '', label), element('dd', '', value || 'Unconfirmed'));
  }
  return node;
}

function yesNo(value) {
  if (value == null) return 'Unconfirmed';
  return value ? 'Yes' : 'No';
}

export function offerDetails(offer, catalog, actions, now) {
  const body = document.createDocumentFragment();
  const section = (title, ...children) => {
    const panel = element('section');
    panel.append(element('h3', '', title), ...children);
    body.append(panel);
  };
  const { pricing, verification, duration } = offer;
  const criteria = offer.eligibility;
  const status = offerStatus(offer, now);
  body.append(element('p', 'card-price', priceLabel(offer)), element('p', '', offer.summary));
  const details = offer.benefits.filter(benefit => benefit !== offer.summary);
  if (details.length) body.append(list(details));
  if (offer.caveat) body.append(element('p', 'card-caveat', offer.caveat));
  const links = element('div', 'detail-actions');
  if (status !== 'archived') links.append(officialLink(offer));
  links.append(saveButton(offer, actions), button('Share offer', 'button outline', actions.share));
  body.append(links);
  const rateRows = pricing.rates.map(rate => [
    rate.commitment === 'annual' ? 'Annual plan, billed monthly' : rate.period === 'month' ? 'Monthly billing' : 'Annual billing',
    [
      rateLabel(rate, pricing.currency),
      rate.period === 'month' ? `${money(rate.amount * 12, pricing.currency)} over 12 paid months`
        : `${money(rate.amount / 12, pricing.currency)}/mo equivalent`,
      rate.regular != null ? `regular rate ${rateLabel({ ...rate, amount: rate.regular }, pricing.currency)}` : '',
    ].filter(Boolean).join(' · '),
  ]);
  section('Pricing and renewal', facts([
    ...rateRows,
    ...(pricing.initial ? [['Introductory term', pricing.initial.label]] : []),
    ['Duration', duration.label ?? durations[duration.kind]],
    ['After eligibility or offer', pricing.after ?? 'Unconfirmed'],
    ['Renewal', offer.renewal.map(key => renewals[key]).join(', ')],
    ['Payment method', payments[pricing.payment]],
    ['Redemption deadline', offer.redeemBy ? dateLabel(offer.redeemBy) : 'No deadline confirmed'],
    ...(pricing.note ? [['Pricing terms', pricing.note]] : []),
  ]));
  section('Who qualifies', facts([
    ['Student types', criteria.studentTypes.map(key => eligibility[key]).join(', ')],
    ['Region', criteria.regions.map(regionLabel).join(', ')],
    ['Age', criteria.age],
    ['Restrictions', criteria.restrictions.map(key => restrictions[key]).join(', ')],
    ['Study load', criteria.studyLoad],
  ]), ...(criteria.notes.length ? [list(criteria.notes)] : []));
  section('How to verify', facts([
    ['Verification provider', catalog.verification.providers[verification.provider]],
    ['Possible methods', verification.methods.map(key => catalog.verification.methods[key]).join(', ')],
    ['School email required', yesNo(verification.emailRequired)],
    ['Reverification', verification.reverifyMonths ? `Every ${verification.reverifyMonths} months` : 'No cadence confirmed'],
  ]), ...(verification.paths?.length ? [list(verification.paths.map(path => path.map(key => catalog.verification.methods[key]).join(' + ')))] : []),
  ...([...verification.notes, ...offer.redemption.steps].length ? [list([...verification.notes, ...offer.redemption.steps])] : []));
  if (offer.bundle.length) section('Included in this offer', list(offer.bundle));
  const sources = element('ul');
  offer.sources.forEach(source => {
    const item = element('li');
    item.append(externalLink(source.title, source.url));
    sources.append(item);
  });
  section('Official sources', facts([
    ['Last checked', dateLabel(offer.lastVerifiedAt)], ['Status', statuses[status]],
  ]), sources, element('p', 'card-meta', 'Review the provider’s checkout and eligibility terms before you claim an offer.'));
  if (actions.report) body.append(externalLink('Report incorrect information', actions.report, 'button outline'));
  return body;
}
