# Scottsdale occurrence-date review

Reviewed November 29, 2026. The local correction displays **1990–1991 (approximate)** on both Scottsdale map records. The public site still serves the earlier release.

## Source and correction

UFOCAT 320610, logical CSV row 304916, has June 30, 1990 in its structured fields and 1991 in its heading. The underlying NUFORC report was submitted on March 27, 2006 and posted on May 15, 2006. Its editor explicitly describes the occurrence date as artificial. The witness lived in Scottsdale during 1990–1991 and refers separately to television coverage in 1997. The precise occurrence year, month and day remain unresolved. [Original report](https://nuforc.org/sighting/?id=49840)

| Public map entry | Source lineage |
| --- | --- |
| 393354068105657 | UFOCAT 320610 and UPDB 5253230, which cites NUFORC S49840 |
| 3420208479556412 | NUFORC 49840 |

The candidate retains both catalog identities and the original raw blocks. It labels the assigned date beside the raw text, links to the original report and uses the witness's interval for range searches. The two-year range has calendar bounds for filtering and a midpoint for ordering. Neither endpoint nor the midpoint identifies an observed day. Both records are excluded from exact-day matches and packed date traces. The build applies the correction after deduplication, with guards on the original source rows.

## Wider screen

Of 160,140 retained NUFORC reports, **62** contain the words “artificial date” in the editor's note, including Scottsdale. All 62 matched a canonical member by its original row hash and a released summary marked `exact_day`. The 40 relevant compressed summary shards match the published SHA-256 receipts. Each row in the [audit](audit.json) identifies the NUFORC report, stored date, map event and summary shard. This is a minimum count for this wording. The 61 other reports remain open for case-specific corrections. For example, the Childs, Arizona submission gives 1976–1979, while its assigned date sorts it under September 15, 1977. [Childs report](https://nuforc.org/sighting/?id=11979)

A separate screen across 320,412 UFOCAT rows found **134 rows under 110 distinct PRNs** with a different apparent year following “in,” “of,” “during” or “around.” These are candidates for reading in context. Three La Porte rows under PRN 26621 give May 1954 in the structured fields and 1956 in the notes. NICAP lists May 1954. In contrast, PRN 187435 compares a 2004 report with the 1997 Phoenix Lights. The audit preserves both examples without replacing dates from a text match. [NICAP electromagnetic case list](https://www.nicap.org/cat3-to1964.htm)

## R2 and reproducibility

Cloudflare reports that bucket `ufo-timeline-data` was created on **May 27, 2026**. The live configuration points to the **November 3, 2026** mapping release, with its canonical manifest last modified that day. The July 31 baseline still supplies both Scottsdale full-detail files. The published November receipt verifies 99 R2 objects. These dates identify storage and deployment activity. The source files used for this review are the retained UFOCAT 2023 and NUFORC exports. [Live configuration](https://ufo-timeline.pages.dev/data/app_config.json) · [Object headers, hashes and map record excerpts](production.json)

The canonical review artifacts are this report, the audit and the production evidence on branch `codex/occurrence-date-review`. Reproduce the audit from the worktree root with the following PowerShell command.

```powershell
python scripts/audit_assigned_occurrence_dates.py `
  'C:/Users/jarod/Desktop/UFO Timeline map tool/UFO Databases' `
  'C:/Users/jarod/Desktop/UFO Timeline map tool/data/canonical_full_maximal_v3_rehydrated_jurisdiction_repair/deduped_events.jsonl' `
  'D:/UFO-Timeline-Research/mapping-recovery-20261103/map-delta/summary_shards' `
  'D:/UFO-Timeline-Research/mapping-recovery-20261103/r2-publication.json' `
  'docs/qa/assigned-occurrence-dates/audit.json'
```

The sparse D: worktree shares the canonical inputs and retains the local fix for release review. Net disk growth is approximately 14 MiB on D: and under 1 MiB on C:. There are no new files over 100 MiB or superseded staging and backup artifacts to clean up. Production remains `277fbeff` and its retained rollback is `bcc2d1b8`.
