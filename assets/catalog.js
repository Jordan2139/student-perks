export const types = {
  free: 'Free while eligible', trial: 'Free for a limited term', discount: 'Student discount',
  campus: 'School-sponsored access', credit: 'Credit or quota', bundle: 'Bundle',
  promotion: 'Limited redemption', preferential: 'Preferential access',
};

export const eligibility = {
  college: 'College / university', graduate: 'Graduate', community: 'Community college',
  vocational: 'Vocational / trade', k12: 'High school / K–12', accredited: 'Accredited institutions',
  school_dependent: 'Participating school required', age_alternative: 'Age-based alternative', unknown: 'Unknown',
};

export const durations = {
  eligible: 'While eligible', semester: 'Semester', six_months: '6 months', year: '12 months',
  multi_year: 'Multi-year', short: 'Shorter term', quota: 'Fixed quota', unknown: 'Unknown',
};

export const renewals = {
  reverify: 'Periodic reverification', once: 'One-time', auto: 'Automatic paid renewal',
  manual: 'Manual renewal', unknown: 'Unknown',
};

export const restrictions = {
  individual: 'Individual account', sponsored: 'School-sponsored', educational: 'Educational use only',
  new_only: 'New customers only', existing: 'Existing customers can switch', unknown: 'Unknown',
};

export const sortOptions = {
  recommended: 'Recommended', name: 'A–Z', free: 'Free first', savings: 'Highest verified savings',
  price: 'Lowest comparable price', recent: 'Recently checked', expiry: 'Expiring soon',
};

export const prices = { free: 'Free while eligible', trial: 'Free for a limited term', paid: 'Paid subscription' };
export const payments = { required: 'Required', not_required: 'Not required', unknown: 'Unknown' };
export const statuses = {
  active: 'Active', expiring: 'Expiring soon', review: 'Due for review', archived: 'Archived',
};

const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

export function regionLabel(region) {
  if (region === 'ALL') return 'All regions';
  if (region === 'WORLD') return 'Worldwide';
  if (region === 'UNKNOWN') return 'Region unconfirmed';
  return regionNames.of(region) ?? region;
}

export function money(amount, currency) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency, maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

export function rateLabel(rate, currency) {
  return `${money(rate.amount, currency)}/${rate.period === 'month' ? 'mo' : 'yr'}`;
}

export function priceLabel(offer) {
  const { pricing, offerTypes } = offer;
  if (offerTypes.includes('campus')) return 'Through participating schools';
  if (offerTypes.includes('free')) return types.free;
  if (offerTypes.includes('credit') && pricing.credit != null) return `${money(pricing.credit, pricing.currency)} credit`;
  if (pricing.initial && (!pricing.rates.length || offer.offerTypes.includes('promotion')
    || pricing.rates.some(rate => rate.commitment === 'annual'))) return pricing.initial.label;
  if (pricing.rates.length) return pricing.rates.map(rate => rateLabel(rate, pricing.currency)).join(' or ');
  if (pricing.percentOff != null) return `${pricing.percentOff}% off${pricing.discountTerm ? ` for ${pricing.discountTerm}` : ''}`;
  if (offerTypes.includes('credit')) return types.credit;
  if (pricing.note && pricing.currency == null) return 'Student price varies by country';
  if (offerTypes.includes('preferential')) return 'Student membership terms';
  return 'See provider for pricing';
}

export function monthlyPrice(offer, annualOnly = false, currency = 'USD') {
  if (offer.pricing.currency !== currency) return null;
  const rates = offer.pricing.rates.filter(rate => !annualOnly || rate.period === 'year');
  if (!rates.length) return null;
  return Math.min(...rates.map(rate => rate.amount / (rate.period === 'year' ? 12 : 1)));
}

export function savingsPercent(offer) {
  const { rates, percentOff } = offer.pricing;
  if (percentOff != null) return percentOff;
  const comparisons = rates.filter(rate => rate.regular != null && rate.regular > rate.amount)
    .map(rate => Math.round(100 * (rate.regular - rate.amount) / rate.regular));
  return comparisons.length ? Math.max(...comparisons) : null;
}

// A date-only deadline stays open through the last civil timezone (UTC−12).
export function deadlineTime(date) {
  if (!date) return null;
  if (date.length > 10) return Date.parse(date);
  return Date.parse(`${date}T00:00:00Z`) + 36 * 60 * 60 * 1000;
}

export function offerStatus(offer, now, expiryWindowDays = 30) {
  const deadline = deadlineTime(offer.redeemBy);
  if (['expired', 'withdrawn'].includes(offer.status) || (deadline != null && deadline <= now)) return 'archived';
  if (deadline != null && deadline <= now + expiryWindowDays * 86_400_000) return 'expiring';
  if (offer.status === 'needs_review' || offer.nextReviewAt < new Date(now).toISOString().slice(0, 10)) return 'review';
  return 'active';
}

export function dateLabel(date) {
  if (!date) return 'Unconfirmed';
  const output = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
    .format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
  return date.length > 10 ? `${output} · ${date.slice(11)}` : output;
}

export function safeHttps(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export async function fetchCatalog() {
  const [offers, categories, verification] = await Promise.all(
    ['offers', 'categories', 'verification-methods'].map(async name => {
      const response = await fetch(new URL(`../data/${name}.json`, import.meta.url));
      if (!response.ok) throw new Error(`Could not load ${name}`);
      return response.json();
    }),
  );
  if (!Array.isArray(offers) || !offers.length || !categories || !verification?.providers || !verification?.methods) {
    throw new Error('The catalog has an invalid format');
  }
  return { offers, categories, verification };
}
