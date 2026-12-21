# Student Perks

Student Perks is a static directory of student subscriptions, software licenses, cloud credits, and school-sponsored access. The directory opens in the United States view. Use **Region** to include other countries or browse all regions.

[Browse the live Student Perks directory](https://jordan2139.github.io/student-perks/).

## Run locally

Use Node.js 22 or newer. The site and its validation scripts have no package dependencies.

```sh
npm run dev
npm run validate
npm test
npm run audit
```

Open [the local directory](http://127.0.0.1:8000/) with the server running. To test a GitHub Pages project path, set `STUDENT_PERKS_MOUNT=/student-perks` and `STUDENT_PERKS_PORT=8001` before starting the server. On PowerShell, run the following in a separate terminal.

```powershell
$env:STUDENT_PERKS_MOUNT = '/student-perks'
$env:STUDENT_PERKS_PORT = '8001'
npm run dev
```

Open [the directory under the project path](http://127.0.0.1:8001/student-perks/). Assets and catalog requests resolve relative to the site. Offer dialogs, saved views, and filter state use query parameters.

## Publish on GitHub Pages

1. Set `repository` in [assets/config.js](assets/config.js) to the real public GitHub repository URL. Enable Issues in the repository so the suggestion and correction forms are available.
2. Commit the site to `main` and push it to the intended repository.
3. In **Settings → Pages**, set **Source** to **Deploy from a branch**, then select **main** and **/ (root)**. Save and wait for GitHub to report the Pages URL. [GitHub Pages publishing-source documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
4. Open the reported URL. Search for an offer, open its details, reload its share link, save it, and check the repository and issue links. Add the real Pages URL to `canonical` in [assets/config.js](assets/config.js) once it is known.
5. Update the catalog through reviewed pull requests. Follow the contributor guide for source checks and archival. [Contributor guide](CONTRIBUTING.md)

The footer and offer details use the configured repository URL for issue reports. Update both URLs in [assets/config.js](assets/config.js) if you publish a copy of the site.

## Catalog behavior

- Each record has a stable ID, official evidence, a last-checked date, and a next review date. Updates to rates and eligibility go in [data/offers.json](data/offers.json).
- Multiple choices within a filter group match any selected choice. Separate groups must all match. An unknown region appears under **Region unconfirmed** and **All regions**.
- Price limits use the lowest confirmed recurring USD monthly amount or annual equivalent. Price sorting uses the sole currency in the matched results when possible, otherwise USD. Credits, free terms, unknown amounts, and other incomparable prices follow comparable subscriptions.
- **Status → Archived** includes withdrawn records and deadline-based expirations. An overdue review is labeled in the directory. Date-only deadlines remain visible until the calendar date ends in the last civil time zone.
- Favorites and theme use browser storage. Verification and redemption take place on provider websites.

## Repository layout

| Location | Purpose |
| --- | --- |
| [index.html](index.html) and [assets](assets) | Directory interface, branding, browser logic |
| [data](data) | Catalog, schema, and controlled vocabularies |
| [scripts](scripts) | Local server, validation, unit tests, link and review audit |
| [.github](.github) | Validation and audit workflows and issue forms |
| [research](research) | Source review log, open candidates, and exclusions |

The weekly GitHub Actions audit uploads a `catalog-review-queue` artifact. It checks reachability, schema, review dates, and known deadlines. Changes to offers require review by a maintainer.
