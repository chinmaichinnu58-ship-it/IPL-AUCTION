# Identity and Rating Audit

Generated basis: the immutable 2025 auction structured mirror (574 records), 2024 squad structured mirror (241 records), and the existing local statistics file. The original PDF inputs and source data were not changed.

## Corrected verification rule

Only this exact provenance pair can create a verified rating:

- `statsSource: CRICSHEET_MATCH_DATA`
- `statsVerification: CALCULATED_FROM_MATCH_RECORDS`

`SOURCE_NOT_INDEPENDENTLY_VERIFIED` is always provisional. The earlier substring test matched the word `VERIFIED` inside that status and was unsafe; it has been removed.

## Identity decisions

| Case | Decision | Safeguard |
| --- | --- | --- |
| Tilak Varma / Tilak Verma | One reviewed alias identity when country and role are compatible | Original spelling and every source link stay intact |
| Mohammad Shami / Mohammed Shami / Mohd. Shami | One reviewed alias identity | Explicit allow-list only, not fuzzy matching |
| Akash Singh (2025 #220 / #341) | Separate identities | Different date of birth and role |
| Himanshu Singh (2025 #297 / #356) | Separate identities | Separate catalog records; no name-only merge |

## Conflicting statistics

Two duplicate statistic assignments were found in the existing local source dataset:

- Akash Singh #220 (bowler) and #341 (wicketkeeper) share the same Cricsheet block despite incompatible catalog profiles.
- Himanshu Singh #297 and #356 share the same `USER_360_CSV` block, marked `SOURCE_NOT_INDEPENDENTLY_VERIFIED` and `NO_MATCH_FOUND`.

Both pairs are excluded from the derived rating cache and marked `IDENTITY_CONFLICT_PENDING_REVIEW`. This does not alter the original inputs, catalog records, auction behavior, or source statistics file.

See [IMPORT_AUDIT_REPORT.json](server/data/global-t20-ratings/IMPORT_AUDIT_REPORT.json) for generated counts and review flags. The rating formula and scope are documented in [the rating dataset README](server/data/global-t20-ratings/README.md).
