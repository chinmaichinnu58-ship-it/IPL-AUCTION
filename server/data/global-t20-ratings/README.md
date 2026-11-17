# Global T20 Rating Dataset

`buildGlobalT20RatingDataset.js` creates this derived cache without changing any source file or MongoDB collection.

## Current coverage

- 2025 auction catalog: 574 source records.
- 2024 IPL squads: 241 source records.
- Statistics: only the existing verified IPL T20 match-record dataset is used today. This is intentionally not presented as global-league research.
- The Hundred, T10, ODI, Test, List A and first-class data are not included.

## Methodology v1.0

Batting combines average (32%), strike rate (30%), run volume (18%), fifty/hundred frequency (12%) and boundary frequency (8%). Bowling combines wickets per match (37%), economy (25%), bowling average (18%), strike rate (12%) and four/five-wicket frequency (8%). Fielding uses dismissals per match, with a wicketkeeper adjustment. Every component uses a square-root sample-size adjustment capped at 40 matches.

Overall rating weights are batter 75/10/15, bowler 10/75/15, all-rounder 40/45/15 and wicketkeeper 65/0/35 (batting/bowling/fielding). Missing evidence is omitted and weights are re-normalised; it is never converted to zero. Records with fewer than five verified matches or unverified provenance are `PROVISIONAL` and receive no overall rating.

Recent form is deliberately `null` until a separately sourced, dated standard-T20 dataset is imported. The engine will not invent it.

## Regeneration

Run `node server/scripts/buildGlobalT20RatingDataset.js`. For controlled database persistence, use the `CanonicalPlayer` and `GlobalT20Rating` models only after a database review. Live pages read the generated cache and never call external providers.
