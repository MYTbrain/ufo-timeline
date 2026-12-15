# Source review for the UFO Timeline map

Release 2026-12-14.2 covers all 16,190 input rows across eight review queues from [the prior catalog audit](../catalog-integrity/). A queue row can refer to a report, pair of reports, grouped entry or directional link. Queues overlap. The catalog retains **702,893 records**. Original source exports and the historical identifiers are unchanged.

[Local verification and input fingerprints](verification.json) include the SHA-256 digests of the eight inputs and twelve output tables. The private evidence explorer adds the wider position check, additional date decisions, the member ledger and the text comparison offsets. Original descriptions and private working files stay outside the Pages package.

| Review | Rows | Decision |
| --- | ---: | --- |
| Proposed locations | 4,720 | Added 4,676 place references. Kept 44 off the map. |
| Groups with conflicting dates | 2,762 | Kept 648 exact days, recorded 1,455 sets of possible days, withheld 345 dates and preserved 314 earlier lower-precision decisions. |
| Distant linked positions | 93 | Favored the direct report in 15 cases and the catalog copy in two. Extended the comparison to all 3,229 prior pairs at least 100 km apart. |
| Occurrence after filing | 49 | Corrected four days, kept one earlier correction and withheld 44. |
| Linked entries with conflicting dates | 16 | Resolved three dates. Two pairs retain alternative dates and eleven lack a supported day. All 13 unresolved pairs count separately. |
| Sample of automatic groups | 276 | Found 38 groups with cross-catalog evidence of a common account and another 16 with shared wording. Preserved all member identities. |
| Damaged MUFON descriptions | 7,970 | Located 10,547 candidate readings across 799 rows. Left all imported text intact. |
| Landing catalog links | 304 | Reconciled 210 distinct pairs across 372 records. Added two-way access from records to comparisons and 18 new page links. |

## How to inspect a decision

1. Open a record and expand its evidence. For example, event `2513837095136115` shows the corrected territorial reference for Rankin Inlet. The source label and authority identifiers are preserved.
2. Turn off the exact-day filter to include partially dated records. Event `13512799801835` matches March 13 in 1954 or 1959. It contributes once across a selection containing both days and zero times to an intervening year. Entries with no supported date remain available in All Time.
3. In linked-account mode, select one source or draw an area to see how the preference follows the current selection. Both original IDs remain available in the detail view. The CSV includes the filter unit, catalog locators, date windows, source flags, position grade, account preference and text comparison counts.
4. In Analysis, choose Landing Sites and then Compare records. Search for Delphos or Phillips #494 to compare the [scan on page 97](https://cufos.org/PDFs/books/Physical_Traces.pdf#page=97) with Hatch #9891. A shared description leaves the cause of the reported trace open.

## Places and accounts

The process accepted 4,624 proposed references at the same precision, narrowed 41 to a locality, widened ten to a state and corrected one territorial assignment. The new markers consist of 2,480 state, 163 province, 1,895 locality and 138 other approximate references. The 44 holds cover 20 airborne observers, 14 remote or broadcast accounts, four maritime accounts, four multi-location accounts and two boundary conflicts. The original place wording remains searchable.

The check used source numbers and descriptions, [GeoNames feature classes](https://www.geonames.org/export/codes.html), [Census place files](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html), [state boundaries](https://www2.census.gov/geo/tiger/TIGER2026/STATE/) and [Toronto district geography](https://gis.toronto.ca/arcgis/rest/services/cot_geospatial27/FeatureServer/6). A promotion to a US locality required a unique place in each of the two authorities in the reported state and agreement within 5 km. The [Nunavut community directory](https://www.gov.nu.ca/en/communities/rankin-inlet) supports Rankin Inlet. Published rounding remains in place for all 36 GEIPAN references.

The 595,356 packed coordinates, 4,676 new references and existing Calvine viewpoint yield **600,033 mapped records**. Their markers can coincide. Country counts can use the 4,676 reviewed regional assignments. These display references cannot anchor trajectories, analysis grids, or fine-distance comparisons. Calvine retains its display-only position and no assigned country.

For the 3,229 previously distant pairs, evidence favored 839 direct entries and 97 UPDB copies. A further 981 city labels coincided with named administrative centers. They now carry state (826), province (153) or country (2) precision. New references produced 96 additional linked separations of at least 100 km and 280 separations involving unconfirmed pointers. The map labels these as catalog marker separations. Both positions stay outside fine-distance comparisons. An additional four mapped copies had stronger locality evidence, bringing the total copy preferences with two mapped members to 101.

The 38,444 qualified pairs yield **664,449 records in count-once mode** with all records selected. The preference runs after filtering. A qualifying entry is never dropped solely because its preferred partner exists outside the selection. The 75,095 other pointers remain separate. Counts of accounts cannot establish the number of independent witnesses or incidents.

## Dates and grouped accounts

The two group queues overlap by 82 events. The private ledger fingerprints 22,929 source rows in their 2,956 distinct groups. A supplementary pass parsed 10,294 automatically grouped Majestic rows with US-style full dates. It found no additional conflicting groups.

The procedure uses the [UFOCAT codebook](https://cufos.org/PDFs/UFOCAT%20Codebook%202023.pdf#page=12) to separate publication dates, erroneous values, approximations, clock conventions, match status and a source's position in the catalog lineage. It checks the primary flag against the record numbers. A catalog primary records the cataloger's assignment. It supplies no independent corroboration on its own.

- **648 retained days** include 369 agreements after excluding disqualified variants and 279 cases with one aligned catalog primary, another agreeing attribution and dissent limited to lower-ranked records attached to that primary.
- **1,455 sets of alternatives** have two to seven possible days. A disjoint set contributes once when any day is in range. An interval between the candidates supplies no additional days. Actual reported periods remain continuous.
- **345 withheld days** include 302 groups with conflicting identities or incompatible positions and 43 with insufficient day evidence. For example, group `1983703296560020` joins entries from France in 1780 and Canada in 2002. Both member dates are accessible. Neither becomes a precise day for the combined entry.
- **314 earlier lower-precision decisions** remain unchanged. Of the 2,762 conflicting groups, 518 also carry spatial cautions.

Occurrence, filing and publication are separate fields. The five original archives cover the full source comparison. For 19 of 49 filing reversals, the NUFORC page header was also available for comparison. A date correction requires account evidence. For [Portland 88801](https://nuforc.org/sighting/?id=88801), the descriptive lead names May 5, 2012 and the report was filed that evening. The source's Occurred field says May 7. [Llanasa 151256](https://nuforc.org/sighting/?id=151256) gives December 3, 2019 in the account, consistent with filing from Wales on December 3 local time. The archived descriptions for Bozeman 154305 and Orem 157641 support March 20 and July 14, 2020 respectively. The prior Las Vegas decision for 139658 remains April 30, 2018.

The three linked account decisions are MUFON 117307 (August 13, 2021), 114565 (March 8, 2021) and 2914 (March 8, 2004). The [Houston event date](https://www.presidency.ucsb.edu/documents/remarks-bush-cheney-reception-houston-texas) is a contextual check for 2914. It does not substantiate the sighting. A second screen covered 277 other anomalous dates, with 261 holds, 11 supported days and five reported periods. Copy rows retain their own locators. Reassignment invalidates stale clock and playback information. No year-zero value enters exact-day analysis.

## Text and landing records

The 7,970 MUFON source rows contain 81,244 damaged runs. A second export shared the damage where comparison was possible. Matching UPDB rows supplied reversible candidate letters at 9,988 whole-field alignments and 559 positions with unique flanking text. The process rejected placeholders and unanchored guesses. In 250 rows all damaged spans have candidate readings, and 549 have partial coverage. These remain possible transcriptions. Check the primary before quoting.

The public interface can safely highlight 2,442 spans on 179 rows where the original primary field, offsets and damaged characters match. It shows counts and locators for the remaining readings because the primary display can belong to another member. The private ledger preserves both offsets and field fingerprints.

The landing comparison reconciles reciprocal pointers once. It distinguishes 21 pairs with an existing shared dossier, 12 with a specific lead, two with differing particulars, 28 with a source or issue in common, 49 clock comparisons, 24 overlaps in reported features and 74 day-and-place-only matches. A shared time or catalog lineage cannot establish an independent account. No source automatically inherits a geometry or access rating.

Of the 105 Phillips entries in these comparisons, 40 pages were examined visually and 65 located by OCR headings. The interface distinguishes them. The [1975 catalog](https://cufos.org/PDFs/books/Physical_Traces.pdf) has 831 reported cases. The index covers 821 with 698 page links and 123 citation-only entries. Ten remain outside this index.

## Analysis boundaries

The reviewed spatial population contains 28,885 craft points and 908 formation points. It requires source-coordinate evidence, qualified dates and fewer than ten uses of a coordinate at six decimals in the entire catalog. Account, date and location exclusions are applied before deriving the neighborhood subsets. Rebuilt products include 34,808 craft pairs, 1,346 configuration pairs and 51,923 context neighbors. The strict 25 km and seven-day comparison has 5,534 pairs. The 1 km and 5 km endpoint exclusions leave 1,679 and 274 connector intersections respectively. These are derived geometric comparisons. They cannot establish flight paths, incidence, origin or cause.

Historical analysis datasets keep their own cohort definitions and source counts. The immutable base retains 595,356 geographic rows. The effective map, current worker and current reviews include the separate display references. The strict new-import check continues to reject the known joined NUFORC row 144555. The reviewed archive replay allows only its pinned bytes. Report 176121 is discoverable as a source-boundary warning and has no invented standalone marker.

## Reproduction and release

The working baseline was main at `2d69860b5afa3396297978f3cb2596309c71f48e`. The prior validated product was `43d12b2116d4b4f2985b10766ddaa6bf1ec7648b` on Pages deployment `55fd6283`. The local research directory `source-adjudication` holds the frozen decisions, a private index, the source verification scripts and the browser harness. It is a sibling of the existing release checkout. The separate 5d6ad242 data inputs are required by the original spatial and startup builders.

1. Verify the five source digests using `scripts/verify_catalog_sources.py`. Use `--reviewed-replay` only for the historical archive. The strict import must still catch the joined NUFORC row.
2. In the research directory, run `python -B report.py` to reconcile the private ledgers against the eight original queues. The local `WORK.md` identifies the source-specific extraction and comparison steps. Retain the locked evidence snapshot to reproduce this release.
3. From the release source run the following commands. The angle-bracket values refer to shared inputs. Use the retained pre-review spatial inputs for the spatial and startup build, and the 55fd6283 stage for the source decisions. The compiler rejects input drift, including any revision of a ruling.

```text
python -B scripts/build_queue_release.py --input ../source-adjudication --base ../catalog-integrity/pages-stage --out .
node scripts/select_spatial_population.cjs <mapping-delta> ../source-adjudication/population.json <pre-review-stage>
python -B scripts/build_reviewed_neighborhoods.py --baseline <pre-review-stage> --selection ../source-adjudication/population.json --quality <quality-analysis> --configuration <configuration-analysis> --context <context-analysis> --output .
node scripts/review_startup_manifest.cjs <pre-review-stage>/data/startup_profiles/france_1954_flap data/startup_profiles/france_1954_flap/progressive_manifest.json
```

4. In the research directory, run `node replay.cjs`, `python -B release_config.py` and `python -B stage.py HEAD` on the reviewed commit. For an uncommitted candidate, omit HEAD. The stage verifies every prior file and shares unchanged files by hard link. Its digest covers the sorted list of file paths, byte lengths and SHA-256 digests.
5. Check the local source, unit, worker and isolated Chromium scripts listed in the research directory. Run `python -B verify.py` to compare the receipts and files to this release. The checked-in [regression suite](../../../tests/test_source_adjudication.mjs) also runs with `node --test tests/test_source_adjudication.mjs` in a populated checkout.
6. Publish only the pinned Pages package. Check the production alias, versioned deployment, rollback and public UI. The release receipt records their identifiers and the verification digest.

## Published examples

[Production check and delivery receipt](release.json) · [Deployment 33044e75](https://33044e75.ufo-timeline.pages.dev/)

The following views were opened locally and on the production site. Shared views restore a selection against the current catalog, so later evidence can update the results.

[Rankin Inlet](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2PwWrEMAxE_0VnNVi27HXyD3vp1fhgEqeE9cYhcaCl9N-LtqW00JMGaYY3CoGQPFuOGPSPMgjjebR6h4iB8R1uOsNAnpkRbto_tOOPiMHKlV5hcLrzqldODAqGp153ylsjAR5h8Ag3BwOMdZ2Xl3PPE0icDEIqRTjEGGLEEGBeSsv7AQhpHOu5tmudMkScUzmyFGWErS5rOyTnFKpOWVGEqnsIgz3J5N-POIuw5f1YjpbXJpuLRhuRlEPSLOSS3r7A4143mVNq-bkWoX_3JP7rTOtyT-V_byDrUVsy3lxUb8k4IhvjJzOwXPp1AQAA) · [Alternative dates](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2Py2rEMAxF_0VrJVh-5PUP3XRrvDCOU0I8cYgdaBnm34umpbTQ1T1IurqStYSN6Xvl0MofUgjhKjXfwKHVeIdNRpga0w8KYZPDkzv1cGgNd-kdpkYJ7gmYSBmETQeYVCsZO5gg5H1Z364zzsA2Ugg-Jd5PGq1zKAVaC8uaajwLIPgQ8rXXlzxHcLj4VCLfqBGOvO61sLUTKFphmAhF-wSFI7Hq3z90BuGIZ1lLjXvlSi_ROCTRIUnNycl_fAWHMx-ss6_xNSdO_z6V9N9Jv683n_6ftWQGJGVI9uM4CBqUce4T9Ecjmm4BAAA) · [Portland filing date](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2PQWrFMAxE76K1GixHcn5yh7_p1nhhEqeE-MchdqCl9O7FaSktdKVBmuGNrCUkYSMOrf5RLcJ45pIe4NAyvsOqAwwkLIKw6tulO_lwaKVe6RUGlkZ0y5dBwfBEWjemM5oQVh5h6BBWAwOMaZuXl_MIE9Q8tQg-xgoiRuscWgvzEks4MiD4cUznVu5pCuBw9jGH2pQR9rRsJdecUagaVXsbQtVcosWe6uTfnxhB2MORl1zCVuqm0ygOSRkkzZUc_dsXeDzSXufkS3hOsdK_exL_dfptefj4v9eS3FD3N2bq-paMUn1Pzn0Cspt-sXYBAAA) · [Anchorage source comparison](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2PTU7EMAyF7-K1qez8tKF3YMM2yiJKM6iaTFM1qQRC3B15QAgkVv5sv6dne8_Ik9UuoFc_pBHS2Xq9QUBv8B2uKsPMk1UO4arcnY37COitbPkVZmtlRTA_MLtBGpNg1oMSHGGGVLfL-nIeeQExskaIpUgCG_QhoPdwWUvPRwOEmFI9t_5UlwwBL7G0LCcahL2uW2_iGwlpICvESMMdND6yVPP7hdEi7Ploa-t56zKZFNqATCOyMpJc4ttXcDrqLnWJPT_XIunfd7L5q4zbeovlf61n61ATkZqIzDgaox2F8AkD8IUSbwEAAA) · [Possible readings](https://ufo-timeline.pages.dev/#view=3.g.H4sIAAAAAAAACm2OS2rGMAyE76K1CJbjR5I7dNOt8cI4TgnxH4fYgZbSuxelpbTQ1XxIGs04R0jWDtKjkz_UI8SrtvIAj07hO2wywUTWWomwyeHmUX54dJq39AqTMt3ASwET3aQiTAphMzBBLPuyvlxnmoFN1COEnPk7KXTeo3OwrLmlswJCiLFce3sqcwKPS8g1cT2FcJR1b5V9RqDohGYiFN0NPY7Eqn7XNxrhSGdda0t744mVqD2SMEhScXIOb1_B8SwH6xxaei6Z0797kvp7Gfb1EfL_t470gMqOVo69Mcb0wvtPiNdEnmgBAAA)
