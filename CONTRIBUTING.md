# Maintaining the catalog

Suggest a new offer or report a correction through the repository’s issue forms. Use public provider links and leave out names, credentials, school IDs, and enrollment documents.

## Add or update a record

1. Confirm that a student can redeem the offer through a current provider page, an officially authorized partner listing, or a participating school or library. Read the public eligibility, billing, and renewal terms.
2. Edit [data/offers.json](data/offers.json). Keep an existing record ID when its terms change. Use a new ID for an independently redeemable plan or a region with materially different rates or terms. Place included products in `bundle`.
3. Set `offerTypes`, `pricing`, and `duration` independently. Record the actual billing amount and currency. A regular price must be for the same plan, region, currency, and billing term. Put the introductory offer in `initial`, subsequent recurring student rates in `rates`, and the post-eligibility transition in `after`. For an annual commitment billed monthly, set `commitment` to `annual`.
4. Use `null` or the relevant `unknown` value for facts the sources do not confirm. Specify each verified country. Use `WORLD` only when global availability is documented, and `UNKNOWN` for an unresolved region.
5. List accepted verification paths as arrays of requirements. Each array represents one alternative. For example, `[["email"],["manual","enrollment"]]` records school email as one route and manual review of enrollment proof as another. Include the same methods in `verification.methods`.
6. For each source, add a descriptive name, public HTTPS URL, checked date, and the fields it supports. Set `lastVerifiedAt` to the actual day you verified the listing. Unknown exact prices can remain unknown when the student offer itself is established.
7. Set `nextReviewAt` within seven days for promotions nearing redemption deadlines, 30 days for changing consumer offers, and 90 days for stable school or software access. Use an ISO date or an ISO timestamp with an explicit offset for `redeemBy` as the provider specifies. Archive known ended offers with `expired` or `withdrawn` and retain their IDs.
8. Run `npm run validate` and `npm test`. Start `npm run dev`, find the public card, and inspect its displayed details and links. Submit a pull request with the source and a concise summary of what changed.

The schema defines allowed fields. Categories and verification labels are maintained in the two vocabulary files. Prefer records that are ready to verify. Keep leads and uncertain eligibility in the research queue. [Catalog schema](data/schema.json)

## Review the weekly audit

Find the **Audit catalog sources** run in GitHub Actions and download the report artifact, or run `npm run audit` locally. Check expiring offers first. Compare approaching deadlines and overdue records against their terms, then reopen suspicious links. A blocked request, rate limit, timeout, redirect, or HTTP 404 alone is insufficient to declare that an offer ended. Preserve the offer until official evidence supports an update and record what you found in the review log.
