# Second occurrence-date review

The retained exports contain 160,140 NUFORC reports and 320,412 UFOCAT rows. This pass screened both files, excluding 196 source rows already adjudicated in the first pass. The new ledger contains 14,252 NUFORC reports and 59 UFOCAT rows. Every ledger row matched the canonical corpus through its original source-row hash.

The screen covers alternative wording for assigning, estimating, correcting or withholding a date, explicit date-precision qualifications, impossible numeric calendar fields, and NUFORC occurrence dates more than two days after receipt. A mismatch between receipt and occurrence establishes a chronology conflict. Either field may be in error. A correction in an editor's note may already have been incorporated into the export.

| New map dispositions | Entries |
| --- | ---: |
| Supported exact date | 16 |
| Bounded period or explicit alternatives | 329 |
| Catalog estimate with a precision warning | 22,187 |
| Occurrence date unresolved | 1,135 |

The 23,667 newly annotated entries include source copies. The earlier 268 entries retain their existing decisions. Entries with a qualified catalog date can be found by that estimate. They are excluded from exact-day matches and exact chronology traces. No generic uncertainty interval was invented around an estimate. Where a merged map record represents another account, its detail panel identifies the linked source and its individual date qualification. A shared date or place alone is insufficient to transfer a correction.

The [audit ledger](rows.json) records source row, legacy date, supported period or disposition, reason, identifiers and affected map entries. A tilde marks a catalog estimate, a question mark marks an unresolved date and an equals sign retains the existing date. The [cumulative correction packet](corrections.json) contains the map and source-member guards. The local review and deployment inputs are in D:/UFO-Timeline-Research/occurrence-date-second-pass. Rebuild the compressed Pages asset with `python scripts/render_occurrence_date_packet.py`. The browser verifies the decompressed bytes against the same SHA-256 as the published R2 packet. The retained corpus was scanned for these indicators. Date errors without a detectable signal can remain.
