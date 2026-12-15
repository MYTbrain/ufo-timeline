# Catalog review and account verification

Release 2026-12-14.3 completes the follow-up to [the eight source review queues](../source-adjudication/README.md). The original 16,190 queue entries overlap. They include reports, groups, pairs and directional references. All original source rows and all 702,893 catalog IDs are preserved.

| Measure | Current result |
| --- | ---: |
| Catalog records with a location | 600,033 |
| Records eligible for exact-day queries | 641,622 |
| Confirmed source and republication pairs | 63,253 |
| Entries remaining in All Time with linked copies counted once | 639,640 |
| Mapped entries in that selection | 548,300 |
| Pointers still counted separately | 50,286 |
| Area centers formerly labeled as cities | 1,604 |

The default unit is the catalog record. Counting linked copies once changes the unit of analysis. The resulting number is still a count of catalog entries. Neither mode estimates the number of independent witnesses, distinct occurrences or anomalous events.

### How counting changes the source totals

| Source of displayed entry | All records | Linked copies counted once | Entries hidden |
| --- | ---: | ---: | ---: |
| UFOCAT | 221,280 | 221,280 | 0 |
| UPDB | 161,029 | 102,215 | 58,814 |
| NUFORC | 151,816 | 149,739 | 2,077 |
| MUFON | 119,350 | 116,988 | 2,362 |
| Majestic | 49,418 | 49,418 | 0 |
| **Total** | **702,893** | **639,640** | **63,253** |

This comparison uses the same unrestricted selection in each column. The difference is 9.0% of all records. The representative is chosen after filters run. A source-only search retains that source's record. A region containing only one member keeps that member. In the full catalog, 51,733 pairs have two mapped entries, so counting once removes 51,733 map markers. The other 11,520 pairs have at most one point.

## Original review queues

| Queue | Result in the current catalog |
| --- | --- |
| 4,720 proposed locations | 4,676 contextual points were added. The 44 holds lack a defensible map reference. |
| 2,762 conflicting date groups | 648 retain a day, 1,455 have discrete possibilities, 345 have no established day and 314 keep an earlier lower-precision decision. |
| 93 distant account pairs | Reviewed individually in the original 3,229-pair comparison. The current total includes 907 newly verified copies and 96 earlier reference gaps. |
| 49 occurrences later than filing | Four dates were corrected. One earlier correction stands. The other 44 are withheld from day-specific results. |
| 16 linked date conflicts | Three supported days, two sets of alternatives and eleven holds. One additional pair found in this follow-up now carries month precision. |
| 276 automatically grouped entries | 38 with a common source reference and 16 more with shared wording. Member records remain accessible. |
| 7,970 damaged MUFON rows | 10,547 suggested readings on 799 rows. The UI only highlights letters whose field and character offsets agree with the displayed primary. |
| 304 landing-catalog references | 210 unique comparisons across 372 records, with reciprocal navigation and 18 additional scan links. |

The [original review](../source-adjudication/README.md) documents the source authorities, calendar rules, spot checks, OCR scope, and field-level limitations. Its counts describe the earlier deployment. [Current verification](verification.json) includes all original queue digests and the two supplemental tables.

## What changed in the account links

NUFORC 157478 provided a useful check. Its direct export, row 129380, has a heading followed by a lead and body with no space between the lead and the following word. UPDB row 185611 preserves a separation. Restoring one space at normalized offset 134 makes all 654 characters of the direct report match. Both records have the July 11, 2020 date, the same reported time at minute precision and the same native number. The Rankin Inlet reference is on the UPDB entry. When both entries qualify the mapped copy represents the pair. A source-only filter still returns the direct entry.

The procedure screened 39,242 unresolved NUFORC pointers against two original exports. It verified both archive hashes, catalog member hashes and row numbers. A link requires one source member on each side, one matching native number in each archive, an eligible common day and an identical recorded minute. A matching minute can include a placeholder. It cannot establish precise observation time.

Among the new matches, 951 have a midnight timestamp. The comparison uses the minute as a consistency check only. The median direct text contains 685 normalized characters and 84 distinct words.

The screen removed only the literal export heading containing the checked number. It used HTML decoding, Unicode NFKC, case folding, alphanumeric words and single spaces. The direct narrative must contain at least 180 normalized characters and 25 distinct words and must be unique among direct reports after spaces are removed. The full normalized narrative must match the start of the copy. At most one missing space is allowed within its first 150 characters. The only permitted suffixes begin with a recognized metadata label or an editorial note. No mismatching words, reordered sentences or partial text scores qualify.

| Account screening decision | Pairs |
| --- | ---: |
| Heading alone removed | 14,827 |
| Heading removed and one space restored | 9,982 |
| Non-exact day | 6,396 |
| Different text | 3,628 |
| Insufficient text | 2,326 |
| More than one record member | 1,644 |
| Missing usable text or a source boundary problem | 249 |
| Repeated direct narrative | 152 |
| Minute or original timestamp check failed | 23 |
| Unrecognized suffix | 14 |
| Conflicting exact dates | 1 |
| **Total** | **39,242** |

This adds **24,809** verified pairs to the previous 38,444. In total there are 38,404 MUFON pairs and 24,849 NUFORC pairs. Of the new pairs, 2,207 intersect the original geography queue and 2,195 have a new map reference. The other 14,433 NUFORC pointers stay separate alongside 35,853 MUFON pointers.

A second implementation checked the full normalized narratives, including 7,156 copies with editorial notes. The same-day control included 472,440 comparisons with other native numbers, of which 17,026 had the same recorded minute. A separate search over eligible-length direct texts found three shorter passages that also begin a copy under another number. The UI flags these on both sides. Numbers 43728 and 43932 have matching times and the latter explicitly mentions a previous submission. Numbers 51370 and 51441 have different dates. Numbers 128180 and 128214 carry the same timestamp and differ in the ending. Each number retains its own identity. This is a residual risk of counting repeat submissions across distinct numbers.

## Geographic safeguards

The 907 new separations of at least 100 km bring the linked total to **4,232**. Of these, 258 involve the newly placed markers. A further 118 large differences have unconfirmed pointers and remain outside the linked total. Both markers in a distant pair are excluded from fine-distance comparisons. All distances here measure catalog points.

A new preference between two mapped points requires a consistent locality and region with supporting evidence. The checks use the same [GeoNames and Census sources](../source-adjudication/README.md#places-and-accounts) as the original location review. For 25 additional distant pairs, the reported locality has a unique eligible populated place in each source for the region. The UPDB position is within 500 m of the GeoNames point and within 5 km of the Census position. The other point misses that test. Both reference positions and the selected point must also match the state. Three additional localities from the original queue have stronger point support. Across the entire release 129 comparisons favor UPDB when both positions are mapped. The direct record retains an exact positional tie.

An additional 623 geocoded city points coincide at four decimal places with a unique administrative center in the same country and are within 20 m of that center. This brings the totals to 1,276 state, 156 province and 172 country references. Administrative coincidences are a reason to broaden the marker's precision. They do not verify where a witness stood. The original coordinates and country index slots remain intact. Connections, fine spatial checks and analysis grids exclude these centers. The original spatial cohort of 28,885 craft points and 908 formations and the strict 5,534 nearby pairs did not change.

## Additional date conflict

NUFORC 163635 has the same 597-character normalized account in the two archives. Direct row 134630 has an August 1, 1987 header with an approximate clock. UPDB row 191066 has a June 1 header, while the narrative lead explicitly places the observation in Milwaukee in August 1987. The original website did not permit a fresh page check. The two archived rows are the basis for this decision.

Both entries now have **month precision** and preserve their original headers. They appear in overlap searches from August 1 through 31, never in the June 1 view or an exact-day search. The reported time is excluded from derived clocks. Brandon occurs in the contact context, so the existing marker carries a caution. No coordinates were invented or moved. The two entries continue to count separately. They bring the number of unresolved pairs with conflicting source days to 14, including the 13 from the original set.

## Inspection and reproduction

The [source comparison code](../../../scripts/verify_nuforc_republications.py) and [review compiler](../../../scripts/apply_account_boundaries.py) keep raw testimony out of the new public packets. The local explorer includes all eight inputs by decision, four original evidence tables and two supplemental tables. A user can move between a proposed point, its account check and any distant marker comparison. Source-row hashes stay in the private CSVs. The public evidence panel and filtered CSV identify source rows, normalized text length, the separator offset and any cross-number warning.

The starting source commit was `5585f0e3a9a62595d0e291189e483970c607efa8`. The retained release was [33044e75](https://33044e75.ufo-timeline.pages.dev/). Rebuilding requires the original archives, the adjudication inputs and the frozen earlier analysis inputs described in [the first release procedure](../source-adjudication/README.md#reproduction-and-release).

1. Verify all five source archives under the reviewed replay policy. A strict new import must still reject the known joined row 144555. Regenerate the pointer metadata from the 33044e75 package with the private script `source-adjudication/pointer-rows.cjs` only if the original evidence file is unavailable.
2. With the two sibling research directories available, run the following commands in the source checkout. The classifier checks the original bytes and source locators before proposing a link.

```text
python -B scripts/verify_nuforc_republications.py --root "<archive-directory>" --locators ../source-adjudication/pointer-rows.json.gz --prior ../source-adjudication/pages-stage/catalog_accounts.json.gz --output ../account-boundary-review/boundary.json.gz
python -B scripts/build_queue_release.py --input ../source-adjudication --base ../catalog-integrity/pages-stage --boundaries ../account-boundary-review --out .
```

3. For regeneration of the private geographic evidence before compilation, the supplemental directory contains `localities.py`, `pair_locations.py` and `boundary_controls.py`. The compiler checks the decoded SHA-256 of each frozen input. Proceed with the same spatial selection, neighborhood build and startup manifest procedure as the first release, directing the population selection to `account-boundary-review/population.json`.
4. In the supplemental directory, run the full replay and generate the release config. Stage the source, reconcile the differences with `compare.py`, run the unit and integration suites and use `verify.py` to combine their results. Before publication, match every candidate byte against a stage regenerated from the source commit. The [JavaScript tests](../../../tests/test_source_adjudication.mjs) and [classifier tests](../../../tests/test_nuforc_republications.py) include the new cases.
5. Check the public alias, versioned deployment, rollback, shared views and data exports. Use the hashes and receipts to distinguish the reviewed deployment from ongoing development work.

## Production verification

[Live catalog](https://ufo-timeline.pages.dev/) · [Verified deployment](https://36febaa4.ufo-timeline.pages.dev/) · [Retained rollback](https://33044e75.ufo-timeline.pages.dev/) · [Delivery receipt](release.json)

Source commit `874ce2fe0dc4221fb32123bb50d045999e48705a` produced the same 271-file tree before and after commit. Cloudflare accepted 15 changed files. All 316 HTTP comparisons passed without a retry. These cover the 269 public paths, the root, cache-versioned resources, the deployment address and changed assets on the rollback. The host injects an analytics comment block in HTML. The comparison removes just that block before hashing.

The local suites passed 1,180 Python tests and 125 subtests, 173 JavaScript tests, six archived artifact suites, retained analyses and consumer checks. One test-client dependency emitted a deprecation warning. Full replay checked all 702,893 summaries against the detail records and 595,356 packed map points. Both geography formats returned matching assignments. All 29 date scenarios agreed across the results, selected IDs, maps, CSVs and full analysis. Browser checks included ten desktop and touch layouts, interrupted geography delivery and standard and compressed exports.

On the live site, 16 evidence checks matched the local results. The mobile example for January 7, 2018 restored 55 catalog records or 47 entries with linked copies counted once. All five selections below were opened on the production site.

[Rankin Inlet](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2PwWrEMAxE_0VnNVi27HXyD3vp1fhgEqeE9cYhcaCl9N-LtqW00JMGaYY3CoGQPFuOGPSPMgjjebR6h4iB8R1uOsNAnpkRbto_tOOPiMHKlV5hcLrzqldODAqGp153ylsjAR5h8Ag3BwOMdZ2Xl3PPE0icDEIqRTjEGGLEEGBeSsv7AQhpHOu5tmudMkScUzmyFGWErS5rOyTnFKpOWVGEqnsIgz3J5N-POIuw5f1YjpbXJpuLRhuRlEPSLOSS3r7A4143mVNq-bkWoX_3JP7rTOtyT-V_byDrUVsy3lxUb8k4IhvjJzOwXPp1AQAA) · [Alternative dates](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2Py2rEMAxF_0VrJVh-5PUP3XRrvDCOU0I8cYgdaBnm34umpbTQ1T1IurqStYSN6Xvl0MofUgjhKjXfwKHVeIdNRpga0w8KYZPDkzv1cGgNd-kdpkYJ7gmYSBmETQeYVCsZO5gg5H1Z364zzsA2Ugg-Jd5PGq1zKAVaC8uaajwLIPgQ8rXXlzxHcLj4VCLfqBGOvO61sLUTKFphmAhF-wSFI7Hq3z90BuGIZ1lLjXvlSi_ROCTRIUnNycl_fAWHMx-ss6_xNSdO_z6V9N9Jv683n_6ftWQGJGVI9uM4CBqUce4T9Ecjmm4BAAA) · [Portland filing date](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2PQWrFMAxE76K1GixHcn5yh7_p1nhhEqeE-MchdqCl9O7FaSktdKVBmuGNrCUkYSMOrf5RLcJ45pIe4NAyvsOqAwwkLIKw6tulO_lwaKVe6RUGlkZ0y5dBwfBEWjemM5oQVh5h6BBWAwOMaZuXl_MIE9Q8tQg-xgoiRuscWgvzEks4MiD4cUznVu5pCuBw9jGH2pQR9rRsJdecUagaVXsbQtVcosWe6uTfnxhB2MORl1zCVuqm0ygOSRkkzZUc_dsXeDzSXufkS3hOsdK_exL_dfptefj4v9eS3FD3N2bq-paMUn1Pzn0Cspt-sXYBAAA) · [Anchorage source comparison](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2PTU7EMAyF7-K1qez8tKF3YMM2yiJKM6iaTFM1qQRC3B15QAgkVv5sv6dne8_Ik9UuoFc_pBHS2Xq9QUBv8B2uKsPMk1UO4arcnY37COitbPkVZmtlRTA_MLtBGpNg1oMSHGGGVLfL-nIeeQExskaIpUgCG_QhoPdwWUvPRwOEmFI9t_5UlwwBL7G0LCcahL2uW2_iGwlpICvESMMdND6yVPP7hdEi7Ploa-t56zKZFNqATCOyMpJc4ttXcDrqLnWJPT_XIunfd7L5q4zbeovlf61n61ATkZqIzDgaox2F8AkD8IUSbwEAAA) · [Possible readings](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2OS2rGMAyE76K1CJbjR5I7dNOt8cI4TgnxH4fYgZbSuxelpbTQ1XxIGs04R0jWDtKjkz_UI8SrtvIAj07hO2wywUTWWomwyeHmUX54dJq39AqTMt3ASwET3aQiTAphMzBBLPuyvlxnmoFN1COEnPk7KXTeo3OwrLmlswJCiLFce3sqcwKPS8g1cT2FcJR1b5V9RqDohGYiFN0NPY7Eqn7XNxrhSGdda0t744mVqD2SMEhScXIOb1_B8SwH6xxaei6Z0797kvp7Gfb1EfL_t470gMqOVo69Mcb0wvtPiNdEnmgBAAA)
