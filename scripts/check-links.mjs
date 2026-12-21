import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { validateCatalog } from './validate-catalog.mjs';
import { deadlineTime, offerStatus, safeHttps } from '../assets/catalog.js';

const now = Date.now();
const offers = JSON.parse(await readFile(new URL('../data/offers.json', import.meta.url)));
const { errors, warnings } = validateCatalog(offers, now);
const freshness = offers.filter(offer => {
  const status = offerStatus(offer, now);
  return status === 'review' || status === 'expiring' || (status === 'archived' && offer.status === 'active');
});
const sourceLinks = offers.filter(offer => offerStatus(offer, now) !== 'archived')
  .flatMap(offer => [offer.redemption.url, ...offer.sources.map(source => source.url)]);
const urls = new Set(sourceLinks.filter(safeHttps).map(link => {
  const url = new URL(link);
  url.hash = '';
  return url.href;
}));
const byHost = Map.groupBy([...urls], url => new URL(url).hostname);
const hosts = [...byHost.values()];
const results = [];

async function check(url) {
  let target = url;
  try {
    for (let hop = 0; hop < 5; hop++) {
      const response = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(7500) });
      await response.body?.cancel();
      if (response.ok) return hop ? 'Reachable after redirect' : 'Reachable';
      if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
        target = safeHttps(new URL(response.headers.get('location'), target).href);
        if (!target) return 'Manual review · non-HTTPS redirect';
        continue;
      }
      if ([404, 410].includes(response.status)) return `Broken link candidate · HTTP ${response.status}`;
      return `Manual review · HTTP ${response.status}`;
    }
    return 'Manual review · too many redirects';
  } catch (error) {
    return `Manual review · ${error.name === 'TimeoutError' ? 'timeout' : 'request failed'}`;
  }
}

async function worker() {
  for (let host = hosts.shift(); host; host = hosts.shift()) {
    for (const url of host) {
      results.push({ url, label: await check(url) });
      if (host.length > 1) await delay(500);
    }
  }
}

if (!process.argv.includes('--offline')) await Promise.all(Array.from({ length: 4 }, worker));
results.sort((a, b) => a.url.localeCompare(b.url));
const flagged = results.filter(entry => !entry.label.startsWith('Reachable'));
const report = [
  '# Student Perks catalog audit', '',
  `Run on ${new Date(now).toISOString()}. Checked ${results.length} unique URLs, excluding fragments. ${flagged.length} need manual link review.`, '',
  '## Schema', '',
  ...(errors.length ? errors.map(message => `- ${message}`) : ['No schema errors.']),
  ...warnings.map(message => `- ${message}`), '',
  '## Recheck offers', '',
  ...(freshness.length ? freshness.map(offer => {
    const deadline = deadlineTime(offer.redeemBy) == null ? '' : ` · deadline ${offer.redeemBy}`;
    return `- ${offer.id} · ${offerStatus(offer, now)} · review ${offer.nextReviewAt}${deadline}`;
  }) : ['No offers flagged.']), '',
  '## Link results', '',
  ...results.map(({ url, label }) => `- ${label} · <${url}>`), '',
  'A reachable URL does not verify eligibility or price. Blocked and broken-link results require manual confirmation before editing any offer.', '',
].join('\n');
await writeFile(new URL('../audit-report.md', import.meta.url), report);
console.log(`Audited ${offers.length} offers and ${results.length} URLs. ${flagged.length} links flagged for review. See audit-report.md.`);
if (errors.length) process.exitCode = 1;
