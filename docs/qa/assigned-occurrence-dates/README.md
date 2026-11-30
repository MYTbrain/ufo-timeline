# Reviewed occurrence dates

The November 29, 2026 review covers all 62 NUFORC reports flagged by the “artificial date” screen and all 134 UFOCAT rows flagged by the year-in-description screen. Scottsdale appears in both. UFOCAT's 134 source rows represent 110 distinct PRNs. Row counts below include repeated source material.

| Source rows | Exact day supported | Bounded or approximate | Unknown or disputed | Catalog date retained after review |
| --- | ---: | ---: | ---: | ---: |
| NUFORC (62) | 1 | 28 | 33 | 0 |
| UFOCAT (134) | 1 | 54 | 6 | 73 |

The [row ledger](rows.json) records a reason, original source row hash and map identities for every decision. The [source screen](audit.json) identifies the original structured dates. The [case decisions](decisions.txt) preserve calendar alternatives and the [correction packet](corrections.json) ties them to the 268 affected map entries with the full deduplicated membership and released chunk/index identities. Counts across those entries are 4 exact, 183 bounded and 81 unknown or disputed. Copies can refer to the same observation. One UPDB survivor of a mixed Las Vegas merge describes a different photograph and was excluded from propagation.

## Examples

- Scottsdale's witness places the sighting within their 1990–1991 residence. NUFORC assigned June 30, 1990. Both map entries show the approximate interval. The witness refers separately to television coverage in 1997. [NUFORC 49840](https://nuforc.org/sighting/?id=49840)
- The Calistoga witness supplied August 14, 1992 in an addendum. The Pontiac UFOCAT note corrects the century to 1864, and Fort cites the contemporary Canadian Naturalist account and gives July 11. [Calistoga](https://nuforc.org/sighting/?id=106574) · [Pontiac](https://en.wikisource.org/wiki/Page:The_Book_of_the_Damned_(Fort,_1919).djvu/181)
- The original Means, Kentucky submission includes the editor's correction to 1983 and the witness's recollection of mid-July. The Bracknell witness explicitly places the experience in 1968 and identifies 1961 as their birth year. [Means](https://nuforc.org/sighting/?id=164342) · [Bracknell](https://nuforc.org/sighting/?id=119064)
- La Porte is displayed as May 1954 with the alternate 1956 date documented. Ubatuba's merged accounts refer to 1933–34 and 1957. The connection between those accounts and the fragments is unresolved. [NICAP case list](https://www.nicap.org/cat3-to1964.htm) · [Falla catalog](https://cufos.org/PDFs/books/UFO_REPORTS_INVOLVING_VEHICLE_INTERFERENCE.pdf) · [Ubatuba investigation and letter](https://www.nicap.org/reports/ubatubanal.htm)
- The probable August 2007 Texas date uses the witness's storm description, the report receipt and the documented timing of Tropical Storm Erin. [NUFORC 58208](https://nuforc.org/sighting/?id=58208) · [National Hurricane Center storm report](https://www.nhc.noaa.gov/data/tcr/AL052007_Erin.pdf)

## Release and reproduction

Original catalog dates, narratives and identities remain available in raw detail. Unknown dates have no sorting day. Approximate dates carry a separate display label, search bounds and a representative sorting date. Season and month alternatives with intervening gaps carry distinct windows. The browser loads the reviewed packet before projecting summaries, details or packed points. The canonical rebuild applies the reviewed fields after deduplication and checks source membership and dates.

Run `python scripts/render_occurrence_date_packet.py` to regenerate the synchronous Pages asset from the canonical packet. Run `node --test tests/test_occurrence_date_packet.mjs tests/test_mufon_date_review_integration.mjs tests/test_mufon_date_review_worker.mjs` and `python -m pytest tests/test_nuforc_date_review.py` for targeted regression checks. The public [configuration](https://ufo-timeline.pages.dev/data/app_config.json) identifies both R2 objects by URL and SHA-256. The original screen's [production snapshot](production.json) documents the pre-correction map release. The bucket was created May 27, 2026. The underlying mapping release was published November 3 and still references July 31 full-detail chunks.
