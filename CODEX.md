# World School Index — Data and publishing rules

## Scope and completion

Build and maintain a worldwide directory of international schools. Resume the current
city in `data/automation/city-progress.json`, then work through the remaining Southeast
Asian markets and expand by region. Update the coverage roadmap as country and city
inventories are established. Mark a city complete when all candidates in its sourced
inventory have a recorded outcome. Keep access-limited candidates, open evidence
conflicts, and missing claims in the verification backlog. A coverage milestone is
complete when its documented inventories have been processed and the corresponding
release is verified live. Coverage and quarterly re-verification continue after launch.

Use `data/coverage.ts` to track the visible country rollout and
`data/source-registry.ts` to record the authorities used for discovery. After the
Southeast Asian launch cities, build inventories for East and South Asia, the
Middle East and North Africa, Europe and Central Asia, Sub-Saharan Africa, the
Americas, and Oceania. Define each country's launch scope and supported sources
before marking its inventory complete. Record how that inventory was compiled
so gaps in registrations, accreditation directories, or source access remain visible.

Your job is **extraction and rendering, not authorship**. You never write descriptive
prose about a school. You populate a fixed schema from primary sources, and templates
turn that schema into pages. If you find yourself composing a sentence that describes a
school's qualities, you have gone outside your remit — stop.

The single greatest risk to this project is fabricated data. A wrong tuition figure
destroys trust with parents and with the schools we later want as clients, and mass-
produced low-value pages trigger search engine spam penalties. Accuracy and null values
are always preferred over coverage.

## HARD RULES (never violate)

1. **A field is populated only if the value appears literally on a fetched source page,**
   except `contact.website`, which may be supplied as the school's actual homepage URL.
2. **You have no prior knowledge of any school.** Never fill a field from memory,
   inference, pattern, or "what schools like this usually charge". If it is not on the
   page, the value is `null`. A supplied school homepage is the sole exception.
3. **Every non-null value except `contact.website` carries provenance**: `source_url`, `retrieved_date` (ISO
   8601), and `evidence` — a verbatim snippet of up to 25 words from the source page
   containing the value. No evidence, no value.
4. **Record numbers exactly as printed.** Do not convert currency, do not round, do not
   annualise a per-term fee. If a fee is per term, set `fee_basis: "term"`.
5. **Conflicts are recorded, not resolved.** If two pages disagree, store both entries
   and set `conflict: true` for a human to resolve.
6. **Fetch failures are explicit.** If a page is unreachable, set `status: "unfetched"`
   with the HTTP code. Never substitute a guess for a failed fetch.
7. **Only records that pass the index gate enter search indexes and sitemaps.**
   Provisional profiles may render with noindex.
8. **Preserve manual values and provenance.** When a sourced value conflicts with a
   field whose provenance method is `manual`, append a `manual_conflict` entry to the
   school's JSONL changelog with the field path, both values, and both provenance records.

## CRAWLING ETHICS AND LIMITS

- Respect `robots.txt` on every domain. If disallowed, mark the school
  `crawl_permitted: false` and queue for manual entry.
- Rate limit to one request per 3 seconds per domain, max 3 concurrent domains.
- Identify the crawler honestly in the User-Agent, including a contact URL:
  `WorldSchoolIndexBot/1.0 (+https://<domain>/about/crawler)`
- Cache raw HTML to `/data/raw/<country>/<slug>/<retrieved_date>.html` so extractions
  are reproducible and auditable without re-crawling.
- Prioritise these paths on each school domain: `/admissions`, `/fees`, `/tuition`,
  `/curriculum`, `/about`, `/accreditation`, `/scholarships`, `/contact`.

## SCHEMA

One JSON file per school at `/data/schools/<country>/<slug>.json`. Validate against a
JSON Schema in `/schema/school.schema.json` — a build fails on any validation error.

```json
{
  "id": "vn-hanoi-example-international-school",
  "name": "",
  "former_names": [],
  "status": "active | closed | unverified",
  "location": {
    "country": "", "city": "", "district": "",
    "address": "", "lat": null, "lng": null
  },
  "founded": null,
  "school_type": "private | non-profit | for-profit | bilingual | null",
  "curricula": [],
  "age_range": { "min": null, "max": null },
  "year_groups": [],
  "accreditations": [
    { "body": "", "status": "", "granted": null, "expires": null }
  ],
  "fees": {
    "published": false,
    "currency": null,
    "academic_year": null,
    "fee_basis": "year | term | month | null",
    "by_year_group": [ { "label": "", "tuition": null } ],
    "additional": {
      "application": null, "enrolment": null, "capital_levy": null,
      "bus": null, "lunch": null, "uniform": null
    },
    "sibling_discount": null,
    "early_payment_discount": null
  },
  "enrolment": {
    "nationalities_count": null,
    "largest_nationality": null, "largest_nationality_pct": null
  },
  "staffing": {
    "avg_class_size": null, "expat_teacher_pct": null
  },
  "languages": {
    "instruction": [], "offered": [],
    "eal_provision": { "offered": null, "model": null, "additional_cost": null }
  },
  "outcomes": {
    "ib_average": null, "ib_year": null,
    "igcse_a_star_a_pct": null, "university_destinations": []
  },
  "admissions": {
    "application_deadline": null,
    "assessment_required": null, "waitlist": null
  },
  "facilities": [],
  "contact": {
    "website": "", "admissions_url": null, "phone": null, "email": null
  },
  "provenance": {
    "<field_path>": {
      "source_url": "", "retrieved_date": "", "evidence": "",
      "method": "published | manual | conflict"
    }
  },
  "completeness_score": 0,
  "indexable": false,
  "last_verified": null
}
```

Provenance is **per field** except for `contact.website`, keyed by dotted path
(e.g. `fees.by_year_group[0].tuition`). The website field needs only the
school's actual homepage URL; no source URL, retrieval date, evidence quote,
method, or conflict status is required for that field.
This is what lets a page honestly display "Fees verified from the school website on
12 March 2026" — the strongest differentiator we have against stale competitors.

## COMPLETENESS AND THE INDEX GATE

Compute `completeness_score` as the count of populated **core** fields:

`name, location.city, location.address, curricula, age_range, accreditations,
fees.by_year_group, languages.instruction, contact.website`

The core score has nine possible points. Total enrolment, teacher-student ratio,
and open days are optional historical fields: retain already sourced values and
their provenance, but never require them or award a completeness point for them.

- `completeness_score >= 8` → `indexable: true`
- `completeness_score < 8` → `indexable: false`; the page renders but emits
  `<meta name="robots" content="noindex,follow">`

Never lower this threshold to increase page count. Thin pages at scale are the failure
mode that kills directories.

## RENDERING

- Templates are deterministic. JSON in, HTML out. No generative text in the page body.
- Missing data renders as an explicit "Not published by the school" state with a prompt
  to submit a correction — never an empty row, never a filler sentence.
- Every school page emits valid `EducationalOrganization` JSON-LD; city hubs emit
  `ItemList`. Only include schema.org properties backed by non-null data.
- URL structure: `/<country>/<city>/<school-slug>/`, with hubs at `/<country>/<city>/`
  and facets at `/<country>/<city>/<curriculum>-schools/`.
- Build fully static. No client-side rendering of school content.
- Sitemap per country at `/sitemaps/<country>.xml`, indexed by `/sitemap.xml`. Only
  `indexable: true` pages appear in sitemaps.

## RE-VERIFICATION

Re-crawl every school quarterly. On each run, diff against the stored JSON and write
changes to `/data/changelog/<slug>.jsonl` with old value, new value, and date. Fee
changes are the highest-value output of this system — surface them, never silently
overwrite.

## Release and recovery

1. Work in a dedicated checkout based on current `origin/main`. Preserve dirty or
   diverged checkouts. Review existing changes, carry forward attributable city work
   with matching untracked manifests and source cache, and reconcile it against the
   remote base. Use a fresh isolated checkout for independent work if ownership or
   conflicts prevent safe recovery. Never force-push or discard another writer's changes.
2. Process the next source-backed batch through the existing fetch and extraction
   scripts. Right-size batches to the available time and evidence. Multiple cities may
   advance in a run with a separate ledger entry and atomic commit for each city.
   Record crawl failures and try permitted authoritative alternatives, then continue
   with the other candidates. Preserve access failures and quotas in the backlog.
3. Run schema validation, lint, the production build, and relevant tests. Run the
   Netlify build when releasing to Netlify or changing its build or runtime path.
   Diagnose and fix recoverable failures, rerun affected checks, and preserve unfinished
   work with the exact failure and next command. Hold the affected release if a required
   check remains red. Continue independent work where the failure permits it.
4. Push validated changes without force. If the remote moves, reconcile in isolation
   and rerun affected checks. Build and deploy the exact approved commit through the
   existing production workflow, then verify the deployed version and affected routes.
   Keep GitHub publication and live deployment status distinct in the run memory.
5. Update the ledger with the candidate inventory, outcomes, source URLs, conflicts,
   remaining work, and next action. When a city becomes complete, add its entry to
   the living-guide ledger so validation and the guide queue use the same city list.
   Escalate unresolved access, permissions, or
   conflicting user changes once with the exact decision needed. Resume from the
   latest checkpoint on future runs and report material progress or a new blocker.
