# IPL 2026 Mini Auction Data Audit Report

Audit date: 2026-11-09

## Scope and method

- Read the supplied seven-page PDF at `source/ipl_2026_auction_list.pdf` and extracted its table cell-by-cell with page/table boundaries. The column mapping was checked against the visible header and a rendered first-page view.
- Compared all source rows with `data/auctionPlayers.json`, serial by serial and field by field. Blank PDF cells are represented as JSON `null`; no absent value was inferred.
- Compared every franchise, listed player, type, and salary in `data/retainedPlayers.json` against `source/retained_players_2026.txt`.
- Cross-checked retained names against auction names after normalization, then investigated candidate pairs using only local project roster, player-catalog, and career-stat files. Rows marked `NO_MATCH_FOUND` / `NOT_YET_VERIFIED` were treated as non-confirmatory. No cross-catalog records were added, removed, renamed, reassigned, or merged.
- No database connection was made. The source PDF and TXT files were not modified. No application code or 2025 data was touched.

## Auction player catalog

| Measure | Result |
|---|---:|
| PDF records checked | 350 |
| JSON records before correction | 350 |
| Records correct before correction | 21 |
| Incorrect records before correction | 329 |
| Records corrected from PDF | 329 |
| Mismatched fields corrected | 993 |
| Records matching PDF after correction | 350 |
| Serial numbers present exactly once | 1–350 (350/350) |
| Duplicate normalized player names in PDF/JSON | 0 |
| Distinct set numbers and matching set codes | 42 |
| Reserve price unit | INR lakh; all 350 values are source-matched |

### Field discrepancies found and corrected

Counts below are field-level differences in the original JSON. A row can contribute multiple field differences.

| Field | Mismatched entries |
|---|---:|
| `battingStyle` | 127 |
| `bowlingStyle` | 127 |
| `classification` | 237 |
| `firstName` | 79 |
| `ipl2025Matches` | 42 |
| `ipl2025Team` | 42 |
| `name` | 11 |
| `setCode` | 74 |
| `setNumber` | 13 |
| `specialism` | 171 |
| `surname` | 69 |
| `t20Caps` | 1 |

### PDF blank values preserved as `null`

These are blanks in the supplied PDF, not extraction omissions.
- `bowlingStyle`: 45
- `ipl2025Matches`: 289
- `ipl2025Team`: 289
- `odiCaps`: 253
- `stateAssociation`: 111
- `t20Caps`: 252
- `testCaps`: 283

### Set-number / set-code mapping

| Set no. | Set code |
|---:|---|
| 1 | BA1 |
| 2 | AL1 |
| 3 | WK1 |
| 4 | FA1 |
| 5 | SP1 |
| 6 | UBA1 |
| 7 | UAL1 |
| 8 | UWK1 |
| 9 | UFA1 |
| 10 | USP1 |
| 11 | BA2 |
| 12 | AL2 |
| 13 | WK2 |
| 14 | FA2 |
| 15 | SP2 |
| 16 | UBA2 |
| 17 | UAL2 |
| 18 | UWK2 |
| 19 | UFA2 |
| 20 | USP2 |
| 21 | AL3 |
| 22 | FA3 |
| 23 | UBA3 |
| 24 | UAL3 |
| 25 | UWK3 |
| 26 | UFA3 |
| 27 | USP3 |
| 28 | AL4 |
| 29 | FA4 |
| 30 | UBA4 |
| 31 | UAL4 |
| 32 | UFA4 |
| 33 | USP4 |
| 34 | FA5 |
| 35 | UAL5 |
| 36 | UFA5 |
| 37 | UAL6 |
| 38 | UFA6 |
| 39 | UAL7 |
| 40 | UAL8 |
| 41 | UAL9 |
| 42 | UAL10 |

### Complete correction log

Each entry lists the original JSON value and its PDF-backed replacement. `null` indicates a blank cell in the PDF.
- Serial 2: `firstName`: `"Jake Fraser-McGurk"` → `"Jake"`; `surname`: `null` → `"Fraser-McGurk"`; `ipl2025Team`: `null` → `"DC"`; `ipl2025Matches`: `null` → `6`
- Serial 5: `ipl2025Team`: `null` → `"LSG"`; `ipl2025Matches`: `null` → `11`
- Serial 7: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 8: `firstName`: `"Wanindu Hasaranga"` → `"Wanindu"`; `surname`: `null` → `"Hasaranga"`; `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 9: `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"CSK"`; `ipl2025Matches`: `null` → `7`
- Serial 10: `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"KKR"`; `ipl2025Matches`: `null` → `11`
- Serial 11: `firstName`: `"Liam Livingstone"` → `"Liam"`; `surname`: `null` → `"Livingstone"`; `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"RCB"`; `ipl2025Matches`: `null` → `10`
- Serial 12: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `ipl2025Team`: `null` → `"SRH"`; `ipl2025Matches`: `null` → `1`
- Serial 13: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `ipl2025Team`: `null` → `"CSK"`; `ipl2025Matches`: `null` → `8`
- Serial 14: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 15: `firstName`: `"Jonny Bairstow"` → `"Jonny"`; `surname`: `null` → `"Bairstow"`; `specialism`: `null` → `"WICKETKEEPER"`; `ipl2025Team`: `null` → `"MI"`; `ipl2025Matches`: `null` → `2`
- Serial 16: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 17: `specialism`: `null` → `"WICKETKEEPER"`; `ipl2025Team`: `null` → `"KKR"`; `ipl2025Matches`: `null` → `8`
- Serial 18: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 19: `setCode`: `"WK1 Rahmanullah"` → `"WK1"`; `firstName`: `null` → `"Rahmanullah"`; `name`: `"Gurbaz"` → `"Rahmanullah Gurbaz"`; `specialism`: `null` → `"WICKETKEEPER"`; `ipl2025Team`: `null` → `"KKR"`; `ipl2025Matches`: `null` → `5`
- Serial 20: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 22: `ipl2025Team`: `null` → `"LSG"`; `ipl2025Matches`: `null` → `6`
- Serial 23: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 24: `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `ipl2025Team`: `null` → `"RR"`; `ipl2025Matches`: `null` → `5`
- Serial 25: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 26: `ipl2025Team`: `null` → `"KKR"`; `ipl2025Matches`: `null` → `4`
- Serial 27: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 29: `firstName`: `"Matheesha Pathirana"` → `"Matheesha"`; `surname`: `null` → `"Pathirana"`; `ipl2025Team`: `null` → `"CSK"`; `ipl2025Matches`: `null` → `12`
- Serial 30: `ipl2025Team`: `null` → `"LSG"`; `ipl2025Matches`: `null` → `11`
- Serial 32: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`
- Serial 33: `ipl2025Team`: `null` → `"MI"`; `ipl2025Matches`: `null` → `1`
- Serial 34: `firstName`: `"Maheesh Theekshana"` → `"Maheesh"`; `surname`: `null` → `"Theekshana"`; `ipl2025Team`: `null` → `"RR"`; `ipl2025Matches`: `null` → `11`
- Serial 35: `setCode`: `null` → `"UBA1"`; `classification`: `null` → `"Uncapped"`
- Serial 36: `setCode`: `null` → `"UBA1"`; `classification`: `null` → `"Uncapped"`
- Serial 37: `setCode`: `null` → `"UBA1"`; `firstName`: `"Abhinav Manohar"` → `"Abhinav"`; `surname`: `null` → `"Manohar"`; `ipl2025Team`: `null` → `"SRH"`; `ipl2025Matches`: `null` → `8`; `classification`: `null` → `"Uncapped"`
- Serial 38: `setCode`: `null` → `"UBA1"`; `classification`: `null` → `"Uncapped"`
- Serial 39: `setCode`: `null` → `"UBA1"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `ipl2025Team`: `null` → `"SRH"`; `ipl2025Matches`: `null` → `1`; `classification`: `null` → `"Uncapped"`
- Serial 40: `setCode`: `null` → `"UBA1"`; `classification`: `null` → `"Uncapped"`
- Serial 41: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 42: `firstName`: `"Rajvardhan Hangargekar"` → `"Rajvardhan"`; `surname`: `null` → `"Hangargekar"`; `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"LSG"`; `ipl2025Matches`: `null` → `2`; `classification`: `null` → `"Uncapped"`
- Serial 43: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 44: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 45: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `ipl2025Team`: `null` → `"GT"`; `ipl2025Matches`: `null` → `0`; `classification`: `null` → `"Uncapped"`
- Serial 46: `firstName`: `"Kamlesh Nagarkoti"` → `"Kamlesh"`; `surname`: `null` → `"Nagarkoti"`; `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"CSK"`; `ipl2025Matches`: `null` → `0`; `classification`: `null` → `"Uncapped"`
- Serial 47: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `ipl2025Team`: `null` → `"CSK"`; `ipl2025Matches`: `null` → `6`; `classification`: `null` → `"Uncapped"`
- Serial 48: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 49: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 50: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 51: `setCode`: `null` → `"UWK1"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 52: `setCode`: `null` → `"UWK1"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 53: `setCode`: `null` → `"UWK1"`; `firstName`: `"Mukul Choudhary"` → `"Mukul"`; `surname`: `null` → `"Choudhary"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 54: `setCode`: `null` → `"UWK1"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 55: `setCode`: `null` → `"UWK1"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 56: `setCode`: `null` → `"UWK1"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 57: `battingStyle`: `"LHB RIGHT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 58: `firstName`: `"Akash Madhwal"` → `"Akash"`; `surname`: `null` → `"Madhwal"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `ipl2025Team`: `null` → `"RR"`; `ipl2025Matches`: `null` → `3`; `classification`: `null` → `"Uncapped"`
- Serial 59: `classification`: `null` → `"Uncapped"`
- Serial 60: `ipl2025Team`: `null` → `"RR"`; `ipl2025Matches`: `null` → `0`; `classification`: `null` → `"Uncapped"`
- Serial 61: `ipl2025Team`: `null` → `"SRH"`; `ipl2025Matches`: `null` → `4`; `classification`: `null` → `"Uncapped"`
- Serial 62: `classification`: `null` → `"Uncapped"`
- Serial 63: `classification`: `null` → `"Uncapped"`
- Serial 64: `classification`: `null` → `"Uncapped"`
- Serial 65: `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`; `ipl2025Team`: `null` → `"MI"`; `ipl2025Matches`: `null` → `5`; `classification`: `null` → `"Uncapped"`
- Serial 66: `ipl2025Team`: `null` → `"MI"`; `ipl2025Matches`: `null` → `5`; `classification`: `null` → `"Uncapped"`
- Serial 67: `classification`: `null` → `"Uncapped"`
- Serial 68: `setCode`: `"USP1 Kumar"` → `"USP1"`; `firstName`: `"Kartikeya"` → `"Kumar Kartikeya"`; `name`: `"Kartikeya Singh"` → `"Kumar Kartikeya Singh"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `ipl2025Team`: `null` → `"RR"`; `ipl2025Matches`: `null` → `4`; `classification`: `null` → `"Uncapped"`
- Serial 69: `classification`: `null` → `"Uncapped"`
- Serial 70: `classification`: `null` → `"Uncapped"`
- Serial 71: `firstName`: `"Mayank Agarawal"` → `"Mayank"`; `surname`: `null` → `"Agarawal"`; `t20Caps`: `131` → `null`
- Serial 72: `ipl2025Team`: `null` → `"DC"`; `ipl2025Matches`: `null` → `1`
- Serial 74: `firstName`: `"Reeza Hendricks"` → `"Reeza"`; `surname`: `null` → `"Hendricks"`
- Serial 75: `firstName`: `"Pathum Nissanka"` → `"Pathum"`; `surname`: `null` → `"Nissanka"`
- Serial 76: `firstName`: `"Tim Robinson"` → `"Tim"`; `surname`: `null` → `"Robinson"`
- Serial 79: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 80: `firstName`: `"Michael Bracewell"` → `"Michael"`; `surname`: `null` → `"Bracewell"`; `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 81: `firstName`: `"Ben Dwarshuis"` → `"Ben"`; `surname`: `null` → `"Dwarshuis"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 82: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 83: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 84: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 85: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 86: `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"GT"`; `ipl2025Matches`: `null` → `0`
- Serial 87: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 88: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 89: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 90: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 91: `specialism`: `null` → `"WICKETKEEPER"`; `ipl2025Team`: `null` → `"PBKS"`; `ipl2025Matches`: `null` → `11`
- Serial 92: `firstName`: `"Benjamin McDermott"` → `"Benjamin"`; `surname`: `null` → `"McDermott"`; `specialism`: `null` → `"WICKETKEEPER"`
- Serial 93: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 94: `specialism`: `null` → `"WICKETKEEPER"`
- Serial 95: `specialism`: `null` → `"WICKETKEEPER"`; `ipl2025Team`: `null` → `"RCB"`; `ipl2025Matches`: `null` → `0`
- Serial 96: `setNumber`: `null` → `14`; `setCode`: `null` → `"FA2"`; `firstName`: `"Kyle Jamieson"` → `"Kyle"`; `surname`: `null` → `"Jamieson"`; `ipl2025Team`: `null` → `"PBKS"`; `ipl2025Matches`: `null` → `4`
- Serial 97: `firstName`: `"Saqib Mahmood"` → `"Saqib"`; `surname`: `null` → `"Mahmood"`
- Serial 99: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `ipl2025Team`: `null` → `"RCB"`; `ipl2025Matches`: `null` → `2`
- Serial 100: `ipl2025Team`: `null` → `"LSG"`; `ipl2025Matches`: `null` → `3`
- Serial 101: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 102: `setNumber`: `null` → `14`; `setCode`: `null` → `"FA2"`
- Serial 103: `setNumber`: `null` → `14`; `setCode`: `null` → `"FA2"`
- Serial 104: `setNumber`: `null` → `14`; `setCode`: `null` → `"FA2"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 107: `setCode`: `"SP2 Mohammad"` → `"SP2"`; `firstName`: `"Waqar Salamkheil"` → `"Mohammad Waqar"`; `surname`: `null` → `"Salamkheil"`; `name`: `"Waqar Salamkheil"` → `"Mohammad Waqar Salamkheil"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`
- Serial 108: `firstName`: `"Viyaskanth Vijayakanth"` → `"Viyaskanth"`; `surname`: `null` → `"Vijayakanth"`
- Serial 109: `setCode`: `null` → `"UBA2"`; `classification`: `null` → `"Uncapped"`
- Serial 110: `setCode`: `null` → `"UBA2"`; `firstName`: `"Rohan Kunnummal"` → `"Rohan"`; `surname`: `null` → `"Kunnummal"`; `classification`: `null` → `"Uncapped"`
- Serial 111: `setCode`: `null` → `"UBA2"`; `firstName`: `"Danish Malewar"` → `"Danish"`; `surname`: `null` → `"Malewar"`; `classification`: `null` → `"Uncapped"`
- Serial 112: `setCode`: `null` → `"UBA2"`; `classification`: `null` → `"Uncapped"`
- Serial 113: `setCode`: `null` → `"UBA2"`; `classification`: `null` → `"Uncapped"`
- Serial 114: `setCode`: `null` → `"UBA2"`; `classification`: `null` → `"Uncapped"`
- Serial 115: `setCode`: `null` → `"UBA2"`; `firstName`: `"Akshat Raghuwanshi"` → `"Akshat"`; `surname`: `null` → `"Raghuwanshi"`; `classification`: `null` → `"Uncapped"`
- Serial 116: `setCode`: `null` → `"UBA2"`; `classification`: `null` → `"Uncapped"`
- Serial 117: `firstName`: `"Yuvraj Chaudhary"` → `"Yuvraj"`; `surname`: `null` → `"Chaudhary"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 118: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 119: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 120: `firstName`: `"Darshan Nalkande"` → `"Darshan"`; `surname`: `null` → `"Nalkande"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `ipl2025Team`: `null` → `"DC"`; `ipl2025Matches`: `null` → `0`; `classification`: `null` → `"Uncapped"`
- Serial 121: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 122: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 123: `firstName`: `"Suyash Prabhudessai"` → `"Suyash"`; `surname`: `null` → `"Prabhudessai"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 124: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 125: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 126: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 127: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 128: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 129: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 130: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 131: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 132: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 133: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 134: `setCode`: `null` → `"UWK2"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 135: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 136: `classification`: `null` → `"Uncapped"`
- Serial 137: `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 138: `firstName`: `"Vidwath Kaverappa"` → `"Vidwath"`; `surname`: `null` → `"Kaverappa"`; `classification`: `null` → `"Uncapped"`
- Serial 139: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 140: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 141: `setCode`: `"UFA2 PV.Satyanarayana"` → `"UFA2"`; `firstName`: `null` → `"PV.Satyanarayana"`; `name`: `"Raju"` → `"PV.Satyanarayana Raju"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 142: `classification`: `null` → `"Uncapped"`
- Serial 143: `classification`: `null` → `"Uncapped"`
- Serial 144: `classification`: `null` → `"Uncapped"`
- Serial 145: `classification`: `null` → `"Uncapped"`
- Serial 146: `classification`: `null` → `"Uncapped"`
- Serial 147: `classification`: `null` → `"Uncapped"`
- Serial 148: `classification`: `null` → `"Uncapped"`
- Serial 149: `classification`: `null` → `"Uncapped"`
- Serial 150: `ipl2025Team`: `null` → `"RCB"`; `ipl2025Matches`: `null` → `0`; `classification`: `null` → `"Uncapped"`
- Serial 151: `classification`: `null` → `"Uncapped"`
- Serial 152: `firstName`: `"Bailapudi Yeswanth"` → `"Bailapudi"`; `surname`: `null` → `"Yeswanth"`; `classification`: `null` → `"Uncapped"`
- Serial 153: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 154: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`
- Serial 155: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 156: `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"MI"`; `ipl2025Matches`: `null` → `0`
- Serial 157: `firstName`: `"Daniel Lawrence"` → `"Daniel"`; `surname`: `null` → `"Lawrence"`; `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 158: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`
- Serial 159: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 160: `firstName`: `"William Sutherland"` → `"William"`; `surname`: `null` → `"Sutherland"`; `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 161: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 162: `setNumber`: `null` → `22`
- Serial 163: `setNumber`: `null` → `22`
- Serial 164: `setNumber`: `null` → `22`
- Serial 165: `setNumber`: `null` → `22`
- Serial 166: `setNumber`: `null` → `22`; `firstName`: `"Riley Meredith"` → `"Riley"`; `surname`: `null` → `"Meredith"`
- Serial 167: `setNumber`: `null` → `22`; `firstName`: `"Jhye Richardson"` → `"Jhye"`; `surname`: `null` → `"Richardson"`
- Serial 168: `setNumber`: `null` → `22`
- Serial 169: `setNumber`: `null` → `22`
- Serial 170: `setNumber`: `null` → `22`
- Serial 171: `setCode`: `null` → `"UBA3"`; `firstName`: `"Kunal Chandela"` → `"Kunal"`; `surname`: `null` → `"Chandela"`; `classification`: `null` → `"Uncapped"`
- Serial 172: `setCode`: `null` → `"UBA3"`; `classification`: `null` → `"Uncapped"`
- Serial 173: `setCode`: `null` → `"UBA3"`; `classification`: `null` → `"Uncapped"`
- Serial 174: `setCode`: `null` → `"UBA3"`; `classification`: `null` → `"Uncapped"`
- Serial 175: `setCode`: `null` → `"UBA3"`; `classification`: `null` → `"Uncapped"`
- Serial 177: `setCode`: `null` → `"UBA3"`; `classification`: `null` → `"Uncapped"`
- Serial 178: `setCode`: `null` → `"UBA3"`; `classification`: `null` → `"Uncapped"`
- Serial 179: `firstName`: `"Manoj Bhandage"` → `"Manoj"`; `surname`: `null` → `"Bhandage"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB RIGHT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `ipl2025Team`: `null` → `"RCB"`; `ipl2025Matches`: `null` → `1`; `classification`: `null` → `"Uncapped"`
- Serial 180: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 181: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 182: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB RIGHT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 183: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 184: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 185: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 186: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 187: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 188: `firstName`: `"Tanay Thyagarajann"` → `"Tanay"`; `surname`: `null` → `"Thyagarajann"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 189: `setCode`: `null` → `"UWK3"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 190: `setCode`: `null` → `"UWK3"`; `firstName`: `"Connor Esterhuizen"` → `"Connor"`; `surname`: `null` → `"Esterhuizen"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 191: `setCode`: `null` → `"UWK3"`; `firstName`: `"Ajitesh Guruswamy"` → `"Ajitesh"`; `surname`: `null` → `"Guruswamy"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 192: `setCode`: `null` → `"UWK3"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 193: `setCode`: `null` → `"UWK3"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 194: `setCode`: `null` → `"UWK3"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 195: `setCode`: `null` → `"UWK3"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 196: `setCode`: `null` → `"UWK3"`; `specialism`: `null` → `"WICKETKEEPER"`; `classification`: `null` → `"Uncapped"`
- Serial 197: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 198: `classification`: `null` → `"Uncapped"`
- Serial 199: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 200: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 201: `classification`: `null` → `"Uncapped"`
- Serial 202: `classification`: `null` → `"Uncapped"`
- Serial 203: `classification`: `null` → `"Uncapped"`
- Serial 204: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 205: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 206: `firstName`: `"Manan Bhardwaj"` → `"Manan"`; `surname`: `null` → `"Bhardwaj"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 207: `classification`: `null` → `"Uncapped"`
- Serial 208: `classification`: `null` → `"Uncapped"`
- Serial 209: `classification`: `null` → `"Uncapped"`
- Serial 210: `setCode`: `"USP3 Dharmendrasinh"` → `"USP3"`; `firstName`: `null` → `"Dharmendrasinh"`; `name`: `"Jadeja"` → `"Dharmendrasinh Jadeja"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 211: `classification`: `null` → `"Uncapped"`
- Serial 212: `classification`: `null` → `"Uncapped"`
- Serial 213: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 214: `firstName`: `"Jhathavedh Subramanyan"` → `"Jhathavedh"`; `surname`: `null` → `"Subramanyan"`; `classification`: `null` → `"Uncapped"`
- Serial 215: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 216: `firstName`: `"Charith Asalanka"` → `"Charith"`; `surname`: `null` → `"Asalanka"`; `specialism`: `null` → `"ALL-ROUNDER"`; `ipl2025Team`: `null` → `"MI"`; `ipl2025Matches`: `null` → `0`
- Serial 217: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 218: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`
- Serial 219: `specialism`: `null` → `"ALL-ROUNDER"`
- Serial 220: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB RIGHT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 221: `firstName`: `"Dwaine Pretorius"` → `"Dwaine"`; `surname`: `null` → `"Pretorius"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 222: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 223: `firstName`: `"Dunith Wellalage"` → `"Dunith"`; `surname`: `null` → `"Wellalage"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`
- Serial 224: `firstName`: `"Jason Behrendorff"` → `"Jason"`; `surname`: `null` → `"Behrendorff"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 225: `firstName`: `"Tanzim Hasan"` → `"Tanzim"`; `surname`: `"Sakib"` → `"Hasan Sakib"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 226: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`
- Serial 231: `setCode`: `null` → `"UBA4"`; `classification`: `null` → `"Uncapped"`
- Serial 232: `setCode`: `null` → `"UBA4"`; `firstName`: `"Miles Hammond"` → `"Miles"`; `surname`: `null` → `"Hammond"`; `classification`: `null` → `"Uncapped"`
- Serial 233: `setCode`: `null` → `"UBA4"`; `classification`: `null` → `"Uncapped"`
- Serial 234: `setCode`: `"Vishvarajsinh"` → `"UBA4"`; `firstName`: `null` → `"Vishvarajsinh"`; `name`: `"Jadeja"` → `"Vishvarajsinh Jadeja"`; `classification`: `null` → `"Uncapped"`
- Serial 235: `setCode`: `null` → `"UBA4"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 236: `setCode`: `null` → `"UBA4"`; `classification`: `null` → `"Uncapped"`
- Serial 237: `setCode`: `null` → `"UBA4"`; `classification`: `null` → `"Uncapped"`
- Serial 238: `setCode`: `null` → `"UBA4"`; `firstName`: `"Aaron Varghese"` → `"Aaron"`; `surname`: `null` → `"Varghese"`; `classification`: `null` → `"Uncapped"`
- Serial 239: `firstName`: `"Atharva Ankolekar"` → `"Atharva"`; `surname`: `null` → `"Ankolekar"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 240: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 241: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 242: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 243: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 244: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 245: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 246: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 247: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 248: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 249: `classification`: `null` → `"Uncapped"`
- Serial 250: `firstName`: `"Esakkimuthu Ayyakutti"` → `"Esakkimuthu"`; `surname`: `null` → `"Ayyakutti"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 251: `classification`: `null` → `"Uncapped"`
- Serial 252: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 253: `firstName`: `"Kulwant Khejroliya"` → `"Kulwant"`; `surname`: `null` → `"Khejroliya"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `ipl2025Team`: `null` → `"GT"`; `ipl2025Matches`: `null` → `1`; `classification`: `null` → `"Uncapped"`
- Serial 254: `classification`: `null` → `"Uncapped"`
- Serial 255: `classification`: `null` → `"Uncapped"`
- Serial 256: `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 257: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 258: `classification`: `null` → `"Uncapped"`
- Serial 259: `classification`: `null` → `"Uncapped"`
- Serial 260: `firstName`: `"Yash Dicholkar"` → `"Yash"`; `surname`: `null` → `"Dicholkar"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 261: `classification`: `null` → `"Uncapped"`
- Serial 262: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 263: `classification`: `null` → `"Uncapped"`
- Serial 264: `classification`: `null` → `"Uncapped"`
- Serial 265: `firstName`: `"Izaz Sawariya"` → `"Izaz"`; `surname`: `null` → `"Sawariya"`; `classification`: `null` → `"Uncapped"`
- Serial 266: `firstName`: `"Roshan Wagshare"` → `"Roshan"`; `surname`: `null` → `"Wagshare"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 268: `firstName`: `"Binura Fernando"` → `"Binura"`; `surname`: `null` → `"Fernando"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 269: `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 270: `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`
- Serial 273: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB RIGHT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 274: `firstName`: `"Nikhil Chaudhary"` → `"Nikhil"`; `surname`: `null` → `"Chaudhary"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 275: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 276: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 277: `firstName`: `"R Rajkumar"` → `"R"`; `surname`: `null` → `"Rajkumar"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 278: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 279: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 280: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 281: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB RIGHT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 282: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 283: `classification`: `null` → `"Uncapped"`
- Serial 284: `battingStyle`: `"LHB RIGHT"` → `"LHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 285: `classification`: `null` → `"Uncapped"`
- Serial 286: `classification`: `null` → `"Uncapped"`
- Serial 287: `classification`: `null` → `"Uncapped"`
- Serial 288: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 289: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 290: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 291: `classification`: `null` → `"Uncapped"`
- Serial 292: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 293: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 294: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 295: `firstName`: `"Vihaan Malhotra"` → `"Vihaan"`; `surname`: `null` → `"Malhotra"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 296: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 297: `firstName`: `"Delano Potgieter"` → `"Delano"`; `surname`: `null` → `"Potgieter"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 298: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 299: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 300: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 301: `firstName`: `"Tiaan Van"` → `"Tiaan"`; `surname`: `"Vuuren"` → `"Van Vuuren"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 302: `setCode`: `"UFA6 Shreevatsha"` → `"UFA6"`; `firstName`: `null` → `"Shreevatsha"`; `name`: `"Acharya"` → `"Shreevatsha Acharya"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 303: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 304: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 305: `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 306: `classification`: `null` → `"Uncapped"`
- Serial 307: `classification`: `null` → `"Uncapped"`
- Serial 308: `classification`: `null` → `"Uncapped"`
- Serial 309: `classification`: `null` → `"Uncapped"`
- Serial 310: `firstName`: `"Aman Shekhawat"` → `"Aman"`; `surname`: `null` → `"Shekhawat"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"LEFT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 311: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 312: `firstName`: `"Shreyan Chakraborty"` → `"Shreyan"`; `surname`: `null` → `"Chakraborty"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 313: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 314: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 315: `firstName`: `"Akash Pugazhanthi"` → `"Akash"`; `surname`: `null` → `"Pugazhanthi"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 316: `setCode`: `"UAL7 Abhimanyusingh"` → `"UAL7"`; `firstName`: `null` → `"Abhimanyusingh"`; `name`: `"Rajput"` → `"Abhimanyusingh Rajput"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 317: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 318: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 319: `setCode`: `"UAL7 Maramreddy"` → `"UAL7"`; `firstName`: `null` → `"Maramreddy"`; `name`: `"Reddy"` → `"Maramreddy Reddy"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 320: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 321: `setCode`: `"UAL8 Aryaman"` → `"UAL8"`; `firstName`: `"Singh"` → `"Aryaman Singh"`; `name`: `"Singh Dhaliwal"` → `"Aryaman Singh Dhaliwal"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 322: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 323: `firstName`: `"Vishal Mandwal"` → `"Vishal"`; `surname`: `null` → `"Mandwal"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 324: `firstName`: `"Arfaz Mohammad"` → `"Arfaz"`; `surname`: `null` → `"Mohammad"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 325: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 326: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 327: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 328: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 329: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 330: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 331: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 332: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 333: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 334: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 335: `firstName`: `"Ishan Mulchandani"` → `"Ishan"`; `surname`: `null` → `"Mulchandani"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 336: `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 337: `firstName`: `"Muhammed Sharafuddeen"` → `"Muhammed"`; `surname`: `null` → `"Sharafuddeen"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 338: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 339: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 340: `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 341: `setCode`: `null` → `"UAL10"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 342: `setCode`: `null` → `"UAL10"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 343: `setCode`: `null` → `"UAL10"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 344: `setCode`: `"Varun"` → `"UAL10"`; `firstName`: `"Raj Singh"` → `"Varun Raj Singh"`; `name`: `"Raj Singh Bisht"` → `"Varun Raj Singh Bisht"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 345: `setCode`: `null` → `"UAL10"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 346: `setCode`: `null` → `"UAL10"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB RIGHT"` → `"RHB"`; `bowlingStyle`: `"ARM Fast Medium"` → `"RIGHT ARM Fast Medium"`; `classification`: `null` → `"Uncapped"`
- Serial 347: `setCode`: `null` → `"UAL10"`; `firstName`: `"Dian Forrester"` → `"Dian"`; `surname`: `null` → `"Forrester"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`
- Serial 348: `setCode`: `null` → `"UAL10"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"LHB LEFT"` → `"LHB"`; `bowlingStyle`: `"ARM Slow Orthodox"` → `"LEFT ARM Slow Orthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 349: `setCode`: `null` → `"UAL10"`; `specialism`: `null` → `"ALL-ROUNDER"`; `battingStyle`: `"RHB LEFT"` → `"RHB"`; `bowlingStyle`: `"ARM Slow Unorthodox"` → `"LEFT ARM Slow Unorthodox"`; `classification`: `null` → `"Uncapped"`
- Serial 350: `setCode`: `null` → `"UAL10"`; `firstName`: `"Parikshit Valsangkar"` → `"Parikshit"`; `surname`: `null` → `"Valsangkar"`; `specialism`: `null` → `"ALL-ROUNDER"`; `classification`: `null` → `"Uncapped"`

## Retained-player list

| Franchise | TXT entries | JSON entries | Result |
|---|---:|---:|---|
| Royal Challengers Bengaluru (`RCB`) | 17 | 17 | Exact match |
| Kolkata Knight Riders (`KKR`) | 12 | 12 | Exact match |
| Punjab Kings (`PBKS`) | 21 | 21 | Exact match |
| Chennai Super Kings (`CSK`) | 15 | 15 | Exact match |
| Delhi Capitals (`DC`) | 16 | 16 | Exact match |
| Rajasthan Royals (`RR`) | 13 | 13 | Exact match |
| Mumbai Indians (`MI`) | 17 | 17 | Exact match |
| Sunrisers Hyderabad (`SRH`) | 15 | 15 | Exact match |
| Lucknow Super Giants (`LSG`) | 17 | 17 | Exact match |
| Gujarat Titans (`GT`) | 20 | 20 | Exact match |
| **Total** | **163** | **163** | **Exact match** |

- Correct records: 163/163. Incorrect records: 0. Corrections made: 0.
- Missing source-backed team/player/type/salary fields: 0. Duplicate retained names across teams or within a team: 0.
- Salary values are stored in INR crore as supplied in the TXT source. No salary has been converted into a retention deduction.

## Cross-dataset identity and exclusion review

### Exact name coverage

- Exact normalized-name overlaps between the 163 retained entries and the 350 auction entries: **0**.
- All **163/163 retained name strings** are absent as exact names in the auction list.
- Two candidate pairs from the name-similarity pass were reviewed below. One is supported as different players; the other remains unresolved.

### DC retained Kuldeep Yadav vs auction serial 205 Kuldip Yadav — UNRESOLVED

| Attribute | Retained entry | Auction serial 205 |
|---|---|---|
| Name | Kuldeep Yadav | Kuldip Yadav |
| Team / source | DC, `retained_players_2026.txt` and `data/retainedPlayers.json` | 2026 auction PDF / `data/auctionPlayers.json` |
| Type / role | Bowler | BOWLER |
| Country | Not included in 2026 retained TXT/JSON; older project retention records say India | India |
| DOB / age | Not included in 2026 retained TXT/JSON; the reviewed local retention records do not provide DOB | 15/10/1996; 29 |
| Style | Not included in 2026 retained TXT/JSON | LHB; LEFT ARM Fast Medium |
| Other evidence | Local 2025 retention metadata identifies Kuldeep as capped; local IPL data has a Kuldeep Yadav 2025 record | Uncapped; DDCA; no IPL 2025 team or matches populated in this PDF row; reserve price INR 30 lakh |

**Conclusion: UNRESOLVED.** The names and capped status differ, while country and broad role agree. The supplied retained entry has no DOB, batting/bowling style, or other unique identifier to compare with serial 205. Local project data also has a `Kuldip Yadav` auction record (2025 auction number 289), but its matching/research files report `NO_MATCH_FOUND` / `NOT_YET_VERIFIED`; that is not independent identity confirmation. The evidence suggests distinct profiles but does not establish identity conclusively. Do not merge, rename, exclude, or reassign either record without a verified identifier or an explicit decision.

Relevant local references: `server/data/retention/ipl2024/officialRetentionMetadata.json` (Kuldeep recorded as India/BOWLER/Capped); `server/data/retained_players.json` (Delhi Capitals, Bowler, historical matches); `server/data/cricket_data_2026.csv` (Kuldeep 2025 season row); `server/data/career-stats/ipl_2025_auction_sets_574.json` (Kuldip record); `server/data/career-stats/342_players_research_enriched.csv` (Kuldip `NO_MATCH_FOUND`, `NOT_YET_VERIFIED`). These are existing project files, not MongoDB reads.

### LSG retained Akash Singh vs auction serial 178 Adarsh Singh — DIFFERENT

| Attribute | Retained entry | Auction serial 178 |
|---|---|---|
| Name | Akash Singh | Adarsh Singh |
| Team / source | LSG, `retained_players_2026.txt` and `data/retainedPlayers.json` | 2026 auction PDF / `data/auctionPlayers.json` |
| Type / role | Bowler | BATTER |
| Country | Not included in 2026 retained TXT/JSON; local Akash records say India | India |
| DOB / age | Not included in 2026 retained TXT/JSON | 03/12/2005; 20 |
| Style | Not included in 2026 retained TXT/JSON | LHB; RIGHT ARM Off Spin |
| Other evidence | Local bowling progression records Akash Singh for LSG in 2025 (3 matches); the local 2025 auction catalog has a bowler profile for Akash Singh (DOB 26/04/2002, RHB, LEFT ARM Fast) | No IPL 2025 team or matches populated; uncapped; UPCA; reserve price INR 30 lakh |

**Conclusion: DIFFERENT.** The names are not spelling variants of one another, and the source-backed profiles conflict on role, batting/bowling style, birth date evidence, and 2025 IPL participation. The local 2025 catalog contains a second same-name Akash Singh wicketkeeper record, so it does not uniquely resolve which internal profile the retained entry references; however, neither Akash profile matches the PDF’s Adarsh Singh batter profile. No records were merged or changed.

Relevant local references: `server/data/career-stats/ipl_bowling_career_progression.csv` (Akash Singh’s 2025 LSG row); `server/data/career-stats/ipl_2025_auction_sets_574.json` (two Akash Singh records with different roles); PDF row 178 and serial 178 in `data/auctionPlayers.json`.

### Does the source establish that retained players must be excluded?

- As exact names, all 163 retained entries are absent from the 350-player auction list; there are **zero exact overlaps**.
- The Kuldeep/Kuldip identity remains unresolved, so exact-string absence alone cannot prove whether those two entries refer to separate individuals.
- The PDF is an auction list and the TXT is titled a franchise-wise retained-player list. Neither source states a rule that the retained list must be subtracted from the auction pool, defines “where applicable,” or gives a player-ID matching policy.
- Therefore, the supplied files establish the two lists and their observed name relationship, but **do not independently establish the application’s exclusion policy**. The earlier product direction says to exclude retained players “where applicable”; the applicability and handling of unresolved identity matches still require a decision. No player was added to or removed from the auction list during this review.

## Corrections made

- Rebuilt the 329 incorrect auction-player records from the corresponding PDF table rows, correcting 993 mismatched fields. The other 21 rows were already correct.
- Corrected name splits and full names, set codes/numbers, team and IPL 2025 match fields, specialism, batting/bowling styles, one shifted T20 caps value, and missing capped/uncapped classifications where the PDF supplied values.
- Kept the existing JSON structure and metadata; converted source blanks to `null`.
- `retainedPlayers.json` required no correction.

## Unresolved discrepancies and cautions

- DC Kuldeep Yadav vs PDF serial 205 Kuldip Yadav remains **UNRESOLVED** on supplied/project data. No unique identifier or retained-player DOB is available to settle the identity.
- LSG Akash Singh vs PDF serial 178 Adarsh Singh is supported as **DIFFERENT**; no record change was made.
- Exact retained-name absence does not by itself define whether or how the auction catalog should exclude retained players. The supplied sources do not state this policy.
- This review uses only the supplied TXT/PDF and existing local project files. It does not independently authenticate those files or establish any 2026 auction rules.

## Final validation status

- Auction catalog extraction: **PASS** — prior correction stands; 350 entries match the supplied PDF, with serials 1–350 complete and unique and reserve prices in INR lakh.
- Retained-player data: **PASS** — prior comparison stands; all 163 entries match the supplied TXT by team, name, type, and salary.
- Conflict review: **PARTIAL** — Akash Singh/Adarsh Singh resolved as different; Kuldeep Yadav/Kuldip Yadav remains unresolved.
- Retained-player exclusion: **POLICY NOT ESTABLISHED BY SOURCES** — zero exact overlaps and 163 retained strings absent, but the documents do not specify the application’s subtraction rule or treatment of identity uncertainty.
- Integration readiness: **DECISION REQUIRED** — resolve the Kuldeep/Kuldip identity and approve the retained-player exclusion policy before integration. No player records or JSON files were changed in this follow-up; this report was the only file updated.
