# Panel Score Audit: design brief

**Status:** v0.4 draft, decisions made (section 13), ordinal view added; nothing built. Every number in section 8 was recomputed two ways (own least squares and statsmodels, which match to 9 decimals) and the method was checked by simulation (see section 9) | **Author:** Pratap Nayak
**Pillar:** Management (people analytics and decision quality), built from an Engineering habit (measurement system analysis, Gauge R&R)
**Series:** standalone (decided 21 Oct 2026). Not part of "Engineering Thinking for Executives."
**Repo:** `MBA-Panel-Score-Audit` under the GitHub account `nayak-pratap` (decided 21 Oct 2026). The page title stays "Panel Score Audit." Planned address once published: https://nayak-pratap.github.io/MBA-Panel-Score-Audit/
**Scope (decided 21 Oct 2026, changed from admissions the same day):** hiring only. Interviewers or interview loops used to shortlist and select candidates for roles. Admissions is out of scope for the page, README and examples. The admissions studies below are kept as the closest published precedent for the method.

## 1. The idea in one line

When candidates are interviewed by different interviewers or loops, a candidate's average score depends partly on who interviewed them. This tool shows how much, and whether it changes who is shortlisted or passes the hiring bar.

The engineering link: before you trust a measurement you test the gauge. If two operators measure the same part and disagree, the gauge is the problem. An interviewer is a gauge, and a hiring decision often rests on a handful of interviewer scores per candidate, so it is worth checking.

## 2. Evidence base and positioning

What was checked (October 2026), and what it supports. Only claims in the "supported" wording below go on the page or in the README. The first five rows are hiring-side evidence. The rest are admissions studies: the closest published precedent for the method, but not hiring evidence, and the page says so.

| Source | What it shows | Link |
|---|---|---|
| Ohnishi and Sugaya (Purdue, Bizreach), arXiv 2003.11591 | **Hiring.** About 10,000 interviews by 202 interviewers in one company's applicant tracking system (2017). Interviewer toughness differs and rises in later rounds. Toughness estimates were checked against 12 HR staff's judgments, not against job performance. An analysis, not a confirmed deployment. | https://arxiv.org/html/2003.11591 |
| Google re:Work structured interviewing guide | **Hiring.** Rubrics, interviewer training and calibration. No mention of statistical correction for lenient or harsh interviewers, and no explanation of how interviewers' scores are combined. | https://rework.withgoogle.com/intl/en/guides/a-guide-to-structured-interviewing-for-better-hiring-practices |
| Kahneman interview, People Matters | **Hiring.** Structured interviews, independent judgments before discussion, and measuring noise by having several people judge the same candidate. | https://www.peoplematters.in/news/talent-management/fireside-chat-nobel-laureate-daniel-kahnemans-5-pragmatic-mantras-to-eliminate-workplace-noise-35036 |
| Index.dev blog on calibrating panels (vendor blog) | **Hiring.** Describes rubrics, question kits, independent feedback and debriefs, and monitoring score distributions to coach outliers, not to correct their scores. Several of its statistics are unsourced, so it is used only for this description of practice. | https://www.index.dev/blog/calibrate-interview-panels-for-better-hiring |
| Medical Education, 2010 (multiple mini-interview) | *Admissions.* Interviewer-related factors cause "significant levels of variation" in candidate scores. Multi-facet Rasch modelling can detect and partly correct this. The title asks whether scores *should* be adjusted. | https://people.acer.org/en/publications/should-candidate-scores-be-adjusted-for-interviewer-stringency-or/ |
| medRxiv preprint, 2025 (Lancaster Medical School) | *Admissions.* A mixed model on 2022-23 interviews: candidates about 67% of score variance, interviewers about 27%, stations about 6%, day under 1%. Earlier Rasch studies found candidate shares of 16 to 19%, so the split depends on the method. Interviewers were sometimes matched to stations by background. | https://www.medrxiv.org/content/10.1101/2025.05.28.25328486.full.pdf |
| IIM Ahmedabad, PGP 2027-29 admission policy | *Admissions.* A "Normalized PI Score" at weight 0.50, and candidates "randomly allocated" to panels. The method is not published. | https://www.iima.ac.in/sites/default/files/2026-09/AdmissionProcedure_PGP_1109_2026.pdf |
| IIM Bangalore, PGP 2024 and 2026 process documents | *Admissions.* A published standardisation formula, max[0, min{wt, wt/2 + ((val - mean)/sd) x wt/6}], written for pre-interview components. Interview scores described as averaged across interviewers. | https://www.iimb.ac.in/sites/default/files/inline-files/PGP-2024-Admission-process.pdf |
| Times of India, 2009 (held in the IIMB repository) | *Admissions.* Interview scores "standardised within interview panels." Old and secondhand. | https://repository.iimb.ac.in/bitstream/123456789/8853/1/toi_15_12_09.pdf |

**Supported wording for the page and README:**
"Published precedent for adjusting interview scores comes mainly from admissions, where some institutions normalise interview scores and at least one allocates candidates to panels at random. Large employers publish structure (rubrics, training, calibration) but not statistical adjustment. A study of about 10,000 hiring interviews at one company found that interviewers differ in toughness. This tool measures that difference and shows what it does to a shortlist."

**Do not claim:** that top companies do this (the public record does not show it); that any named employer or institute uses a particular method; that this makes hiring fair. Not documented is not the same as not done, so say "not published."

**Legal and regulatory (secondary sources only, not checked against the primary text, so it stays out of the page and out of any claim):** summaries report that the EU AI Act lists AI used for recruitment and selection as high-risk (Annex III), and that New York City Local Law 144 requires bias audits and candidate notice for automated employment decision tools that "substantially assist or replace discretionary decision-making" ([AI Business](https://aibusiness.com/responsible-ai/in-a-first-nyc-requires-bias-audits-of-ai-hiring-tools), [Metavert](https://metavert.io/industry/ai-governance-regulation-for-hr-recruiting)). Whether a score-audit tool counts depends on how it is used and where. The README says only: "Check your local rules and your employer's policy before using this in a real hiring process." This is not legal advice.

## 3. The questions it answers

1. **Does the panel matter?** How far apart are the interviewers, and how big is that gap next to the real differences between candidates?
2. **Does it change who is shortlisted?** For a shortlist of N, or a pass bar, which candidates are in under the raw average and which under the adjusted score?
3. **Which results can I trust?** Which candidates are statistically tied, and how likely is each to be in the top N?
4. **Can the data support this at all?** Are the panels linked by shared candidates, and is there enough data to estimate noise?
5. **Is the answer fragile?** Does the order change if one interviewer is removed?

## 4. Inputs

Pasted or loaded as rows of `candidate, interviewer, score` (a candidate ID, never a name, is recommended), with optional columns `loop`, `round` and `screen`. `loop` groups interviewers who saw the same candidates. `screen` is the candidate's score before the interviews (for example a resume-screen or assessment score), used for the allocation check in section 6. `round` is used only to show average scores by round in v1. Plus:

- Scale minimum and maximum (default 1 and 10), used only to flag out-of-range scores.
- Shortlist size N, or a hiring bar (a score a candidate must reach). One role at a time: candidates for different roles or levels are not pooled, because the interviewers and scales differ.
- Rank-certainty thresholds, default 90% (safely in) and 10% (safely out).

Rules:
- Each interviewer appears once per candidate. Duplicates are an error ("Average multiple criteria first"), because repeated scores would be treated as independent evidence.
- Dot decimals only. A decimal comma is rejected with an explanation, as in Price of Knowing.
- Names are shown with `textContent`, never as markup.
- Nothing is sent anywhere and nothing is stored. A visible "Your data stays in this tab" line and a Clear button.

## 5. The views

All views use the same input, so the page can show how much the method matters.

**A. Raw average.** The mean of each candidate's scores. The baseline.

**B. Within-interviewer standardised (z-score).** z = (score - interviewer mean) / interviewer sd (sample sd), averaged per candidate. If a `loop` column is given, standardise within loop instead. Shown also on a 0 to 10 scale using the published IIM Bangalore mapping, 5 + z x 10/6 clipped to 0 to 10. That mapping is monotone, so it never changes the order. Assumes every interviewer or panel saw similarly strong candidates, which is true only if allocation was random.

**C. Linked additive model (the main view).** score = candidate + interviewer + noise, fitted by least squares with the interviewer effects constrained to sum to zero. Candidate scores are then "as scored by an average interviewer." The constraint is applied as a hard constraint (the last interviewer's effect is minus the sum of the others), not as an extra noisy observation. The soft version was tried first and overstated the standard errors by about 9% (0.37 against 0.34); see section 13.

- Residual variance s2 = SSE / (n - p), with p the number of estimated parameters, so the degrees of freedom are n - p.
- Covariance of the estimates = s2 x (X'X) inverse. Intervals use the t-distribution with n - p degrees of freedom.
- Pairwise gaps use the standard error of the difference, which includes the covariance.
- The ordering of candidates is the same whichever sum-to-zero reference is used.

**D. Rank certainty by simulation.** Draw sigma2 = s2 x df / chi-square(df), then the estimates from a normal with covariance sigma2 x (X'X) inverse. Repeat 20,000 times with a seeded generator and count how often each candidate lands in the top N. This carries the small-sample uncertainty into the ranks.

**E. Ordinal check (cumulative-probit model).** The same question as view C, without assuming that a score of 6 versus 5 means the same as 9 versus 8. Each score is a category. A latent quality is cut into categories by thresholds: P(score at or below k) = Phi(threshold k - candidate quality - interviewer effect). Interviewer effects sum to zero, as in view C. Candidate quality is a random effect, normal with an estimated spread, because with only 2 or 3 scores per candidate, one free parameter per candidate cannot be estimated reliably in an ordinal model. Fitted by maximum likelihood with 21-point Gauss-Hermite integration over each candidate's quality. Candidate scores are the expected quality given the data (posterior mean). Shown as ranks and as interviewer effects in standard-deviation units of the latent scale, next to view C, with a plain note on whether the two agree.

- **When it runs.** At least 30 candidates and 60 scores, and no interviewer who used a single score category. Below that the page shows "Not enough data for the ordinal check" and does not fit.
- **Why a gate.** In a prototype with simulated data (`verify/ordinal_proto.py`, one run per size, so indicative only), the model converged every time, but the estimated spread of candidate quality was 1.54 and 1.56 at 12 and 30 candidates against a true 1.0, and 0.85 and 0.96 at 60 and 150 candidates. Small designs overstate it.
- **What it adds.** In the same prototype the ranks from the ordinal model and from view C agreed closely (rank correlation 0.97, 0.98, 0.99 and 1.00 at 12, 30, 60 and 150 candidates). So the ordinal view is a robustness check: when it agrees with C, the equal-steps assumption is not driving the result. A disagreement is a finding worth showing. It is not expected to give different answers most of the time.
- **Cost.** 0.5 to 5.4 seconds in Python for 24 to 450 scores. In the browser it runs in a Web Worker, with a progress note, so the page stays responsive.
- **Limits.** Interviewer effects are fixed, as in C. No intervals in v1.1 for the ordinal view (the likelihood-based interval needs more work), only point estimates and ranks, labelled as such.

**Tie groups.** Two candidates are tied when the gap between them is not significant at the 5% level using the standard error of the difference. For the summary list, groups are built by chaining, and the page says "These cannot be told apart on this data." Overlapping intervals are not used for this, because they are a different and stricter test.

## 6. Design check, shown before any numbers

| Check | Rule | Message |
|---|---|---|
| Linked | Candidates and interviewers must form one connected network (graph components, found by union-find). | "Panels A and B share no candidate, so their scores cannot be compared. Add shared candidates." No view C numbers are produced. |
| Degrees of freedom | n - p less than 1: no intervals. Less than 5: wide-interval warning. | "Too little data to estimate how noisy the scores are." / "Intervals will be wide." |
| Thin interviewers | An interviewer with fewer than 3 candidates. | "Interviewer X scored only 2 candidates. Their leniency is a rough estimate." |
| Single-interviewer candidates | A candidate seen by one interviewer. | "Scored by one interviewer only. Wider interval." |
| Allocation (text) | Always shown. | "This correction is valid only if candidates were assigned to interviewers without regard to how strong they are. In hiring, interviewers are often chosen by availability, seniority or specialty, which breaks that condition." |
| Allocation (test) | When a `screen` column is given: one-way ANOVA of `screen` across loops (or interviewers if no loop). | p at or above 0.05: "Pre-interview scores look similar across loops, which is consistent with unbiased assignment." p below 0.05: "Loops differ in average pre-interview score (p = 0.01). Differences between loops may be real differences between candidates, so treat the adjustment with caution." This does not prove fair assignment, and the page says so. |
| Out of range | Score outside the scale. | Row-level error. |
| Constant interviewer | An interviewer who gave every candidate the same score. | "No spread. View B cannot standardise this interviewer." |

## 7. Outputs and page

The page follows the Price of Knowing design: system sans type, tokens in `:root` with dark mode, flat sections divided by hairlines, no cards, sticky result bar, 44 px targets, table twins for every chart, keyboard readout on charts.

1. **Design check** (section 6), first.
2. **Headline.** "With a shortlist of N, X of the raw top N change under the adjusted scores." Followed by who goes out and who comes in, each with the chance of being in the top N, so a swap is never presented as certain. If a bar is entered, the same for the bar: who crosses it under one view and not the other, with the chance each is above it.
3. **Candidate table.** Raw, standardised, adjusted with 95% interval, rank under each view, chance of top N. Tie groups marked.
4. **Interviewer table.** Leniency with 95% interval, number of candidates scored, spread of their scores.
5. **Ordinal check** (when it runs): ranks and interviewer effects beside view C, with an agree or differ note.
6. **Chart 1.** Candidates sorted by adjusted score, with the interval, and the raw average as a hollow marker so the shift from raw to adjusted is visible.
7. **Chart 2.** Interviewer leniency with intervals around zero.
8. **Fragility.** Order of candidates when each interviewer is removed in turn. Shown only when degrees of freedom stay at 1 or more after removal.
9. **Scores by round** (when a `round` column is given). Average score and spread per round, with the note that later rounds often involve different and tougher interviewers (Ohnishi and Sugaya). Descriptive only in v1. A modelled round effect is v2.
10. **Copy result and download CSV** (plain text and a table with all views).
11. **Method and limits** (section 11).

## 8. Worked example (golden test)

Synthetic data. Six candidates for one role, three interviewers, each candidate seen by two.

| Candidate | Scores | Raw average |
|---|---|---|
| Asha | A 9, B 7 | 8.00 |
| Bilal | A 8, C 8 | 8.00 |
| Chen | B 6, C 8 | 7.00 |
| Dev | A 8, B 5 | 6.50 |
| Elena | B 5, C 6 | 5.50 |
| Farid | A 9, C 8 | 8.50 |

Expected output (view C), checked against statsmodels:

- Interviewer leniency: A +1.000, B -1.333, C +0.333. Standard error 0.215 each.
- Adjusted scores: Asha 8.167, Farid 7.833, Chen 7.500, Bilal 7.333, Dev 6.667, Elena 6.000.
- Noise s = 0.456, degrees of freedom 4, t = 2.776. Standard error of each adjusted score 0.340, so the 95% interval is plus or minus 0.945.
- Gaps (difference, standard error, t, p): Asha-Farid 0.333, 0.493, 0.68, 0.54 (tied); Chen-Bilal 0.167, 0.493, 0.34, 0.75 (tied); Asha-Dev 1.500, 0.456, 3.29, 0.030 (separated); Asha-Elena 2.167, 0.493, 4.39, 0.012 (separated).
- Ranks: raw Farid 1, Asha 2=, Bilal 2=, Chen 4, Dev 5, Elena 6. Adjusted Asha 1, Farid 2, Chen 3, Bilal 4, Dev 5, Elena 6. View B gives the same order as view C here.
- View B (within-interviewer z, mean per candidate): Asha 1.086, Farid 0.683, Chen 0.381, Bilal -0.183, Dev -0.825, Elena -1.142; on the 0 to 10 mapping 6.81, 6.14, 5.63, 4.69, 3.63, 3.10.
- Chance of being in the top 2 (seeded simulation, 200,000 draws): Asha 0.885, Farid 0.685, Chen 0.267, Bilal 0.142, Dev 0.017, Elena 0.003.
- Chance of being in the top 3: Asha 0.963, Farid 0.896, Chen 0.651, Bilal 0.425, Dev 0.056, Elena 0.010.
- **Headline for N = 3:** the raw top 3 are Farid, Asha, Bilal. The adjusted top 3 are Asha, Farid, Chen. One of three places changes hands (Bilal out, Chen in), but the data does not settle it: Chen is in the top 3 in 65% of simulations and Bilal in 42%.
- **Bar view (bar = 7.4 on the adjusted scale):** raw average passes Asha, Bilal, Farid; adjusted passes Asha, Chen, Farid. Chance the adjusted score is above the bar: Asha 0.956, Farid 0.864, Chen 0.609, Bilal 0.430, Dev 0.048, Elena 0.007.
- Fragility: dropping A, B or C each leaves 1 degree of freedom. Without A, Bilal moves to 2nd and Farid to 3rd. Without B or C, the order is Asha, Farid, Chen, Bilal, Dev, Elena.

Why it matters as a teaching case: Farid is first on the raw average because both of his interviewers (A and C) are on the lenient side. The raw ranking rewards the draw of interviewers, not the candidate.

## 9. How it is verified

Done for this brief (`verify/pilot_check.py`, output in `verify/pilot_check.out`):

- Own least squares (hard constraint) against statsmodels (`score ~ 0 + C(cand) + C(rater, Sum)`): candidate scores, standard errors, residual variance and degrees of freedom all match to 9 decimals.
- **Coverage simulation:** 4,000 simulated panels with known true scores and the same design. The 95% intervals contained the truth 94.7% of the time, as they should. This is the check that would have caught the soft-constraint error in the standard errors.
- Properties passed: row order does not matter; renaming candidates does not matter; adding a constant to every score one interviewer gave moves every adjusted score by the same amount (one third of the constant in the section 8 design: +2 gives +0.667), so gaps and ranks are unchanged; when every interviewer scores every candidate, the adjusted order equals the raw order.

To do when building:

1. Golden tests for the section 8 example and the five-score toy (X: A 9, B 7; Y: A 7, B 6; Z: B 5, which gives leniency 0.75, s = 0.5, 1 degree of freedom).
2. A reference file from Python over several hundred random designs (balanced and unbalanced, with ties and thin data), compared with the engine, as for Price of Knowing.
3. Coverage simulation kept as a script and run for three different designs.
4. Edge cases: disconnected panels, one interviewer, one candidate, an interviewer with no spread, exact ties, missing cells, 1 and 0 degrees of freedom, out-of-range scores, duplicate rows, a decimal comma, 2,000 candidates (speed).
5. Seeded simulation: the same seed gives the same chances, and the chances in a design with a clear winner are near 1.
6. Mutation testing: put deliberate bugs in scratch copies (soft constraint, dividing by n instead of n - p, z with population sd, tie rule, normal instead of t, dropped covariance term) and confirm the suite catches each.
7. Page tests in jsdom and real-browser layout checks, as for Price of Knowing.
8. **View E:** an independent Python implementation (different integration, adaptive quadrature) compared with the engine's estimates on 50 simulated designs; a recovery check (known interviewer effects recovered within tolerance at 150 candidates); a gate test (no fit below 30 candidates or 60 scores); a test that an interviewer who used one category is reported and not fitted; a convergence-failure test (the page says so and shows views A to D); and a Web Worker timing test on 450 scores.

## 10. Build order

1. Engine (parse, design check, views A to C, intervals, ties, simulation, plain-text result) and its tests.
2. Python reference and coverage script.
3. Page, charts, tables.
4. Fragility view, scores by round, copy and CSV.
5. Phone check at 320 px, dark mode, keyboard use.
6. README, brief update, package. This is version 1.
7. **Version 1.1: view E** (ordinal check) in a Web Worker, with its reference and tests.

## 11. Limits stated on the page

- Valid only if candidates were assigned to interviewers without regard to strength. If the strongest candidates went to one loop, the tool will blame that loop's leniency, and the correction will be wrong.
- An interviewer's effect mixes how generous they are with what they are measuring (for example a coding interview against a culture interview). The tool cannot separate these in v1. Compare scores for the same type of interview.
- Leniency is assumed constant. An interviewer who is generous to some candidates and harsh to others (an interaction) is not captured. This also means the tool removes generosity, not bias against a group.
- Views A to C treat scores as equal steps. A 1 to 10 scale is ordinal, so this is a simplification. View E (ordinal check, when there is enough data) tests whether it matters.
- Few scores means wide intervals, which is correct. The page shows the data needed.
- Interviewers are treated as these specific people, not a sample from a larger pool.
- One score per interviewer per candidate in v1.
- Educational and reference use. All examples are synthetic. A person makes the decision. The tool does not select, reject or rank for action, and it shows ties instead of breaking them. Check your local rules and your employer's policy before using it in a real hiring process.

## 12. Misuse guardrails

- No automatic cut. The output never says "hire" or "reject." It is not for automated screening of candidates.
- Ties and uncertain ranks are always displayed.
- No upload and no storage, and no sample data that looks like real people. The page asks for candidate IDs, not names. Candidate scores are personal data, so it should be run on an organisation's own device and policy.
- Framed as an audit of the interview process and a teaching tool, not as an employer's method. It does not claim to match any employer's own process.
- The README states that adjusting for interviewer generosity does not address bias, and that clear scoring rubrics and interviewer training come first, as in published employer guidance.

## 13. Decisions

Made on 21 Oct 2026:

1. **Scope:** hiring only.
2. **Home:** the MBA pillar of the portfolio. Read as: its own repo, filed under the MBA group, not an entry in the Verified Engineering Handbook. Confirm if that is not what was meant.
3. **Series:** standalone.
4. **Origin line:** none. The README has no origin story.
5. **Ordinal model:** added as view E (section 5), in version 1.1 behind a data gate.
6. **GitHub account:** `nayak-pratap` (confirmed by the user). The Project's synced repo is still `pratapnayak-eng/pratapnayak-eng`, so before publishing, the profile repo is `nayak-pratap/nayak-pratap` and the Project's sync source needs to point there, or the old links change to match. I could not check either account from this session.
7. **Outreach:** none. No call to a recruiting lead.
8. **Legal check:** not done. The README carries only the one-line caution in section 2.

Nothing else is open for the brief. The only pre-publish item is the account and Project sync source in item 6.

## 14. Corrections log

- **Standard errors.** An earlier chat message gave 0.37 for each candidate's standard error. The correct value is 0.34 (the earlier code treated the sum-to-zero rule as one more noisy observation). The conclusions did not change. Found while preparing a lesson, and confirmed by the statsmodels match and the coverage simulation.
- **Shift property.** An earlier message said adding 2 points to everything one interviewer scored "must not change any adjusted score." In fact every adjusted score moves by the same amount, so gaps and ranks are unchanged. Tests assert the corrected property.
- **Scope.** Narrowed to admissions on 21 Oct 2026, then changed to hiring the same day. Admissions-only features (the `prior` column and composite view) were replaced by the `screen` column, the bar view and the scores-by-round note. The allocation test stays and matters more, because hiring interviewers are rarely assigned at random.
- **Hiring evidence.** Under the hiring scope, the page cannot lean on the IIM material. The supported wording now says plainly that the precedent is from admissions and that large employers publish structure, not statistical adjustment.
- **Normalisation claim.** An earlier message said IIMA's normalised interview score was unexplained and the practice only partly documented. IIMA's official policy does contain a "Normalized PI Score" and random panel allocation; only the method is unpublished.


## 15. Build status (v1)

Built: views A to D, design check, shortlist and bar views, fragility, by-round, copy and CSV. View E (ordinal check) is deferred to v1.1.
Ties are shown per candidate ("Tied with N others", from `tiesWith`) rather than as chained groups.
Verification: 52 tests (30 engine, 22 page); statsmodels and scipy references; coverage 94.8 to 95.2%; mutation checks (df, population sd, tie rule, covariance term, SSE divisor, allocation threshold, normal for t, last-interviewer SE) all caught after two added tests.
Layout checked in Chromium at 320, 360 and 1100 px, light and dark.
Open: GitHub account naming (`nayak-pratap` vs the Project's synced `pratapnayak-eng`); no repo created.


## 16. v1.1 changes: made for people who do not run a process

- Page leads with a question ("Did your panel pick the best candidates, or the luckiest ones?"), plain English throughout.
- Traffic-light verdict from the engine (`verdict`): steady (no change, and no change when any one interviewer is left out), check (some places change, or the shortlist changes when one interviewer is left out), risky (half or more places change). With only a pass mark, judged on who crosses it. Thin data (fewer than 5 spare data points) adds a "weak sign" note to steady.
- Before-and-after chart (up to 30 candidates), with the table as its twin. Ties at the cut-off are noted.
- Next steps from the engine (`nextSteps`): second interviewer for swapped candidates, interviewers whose removal changes the shortlist, agree what a 7 means (only when an interviewer's range excludes zero), collect more scores when data is thin, rotate interviewers, second-opinion line.
- Add-a-score form, blank score sheet (CSV), print summary (print stylesheet).
- Not built on purpose: a single "luck percentage" (would overclaim on small data).
- Verification: 66 tests; verdict rules mutation-checked (half rule, fragility, thin data, pass-mark rule all caught).

## 17. v1.2 design revision

- Inputs on the left (sticky panel on screens 900 px and wider), results, story and "Method and limits" on the right. One column below 900 px, inputs first.
- Dark header band with the question as the headline and a small gauge picture (raw needle and adjusted needle reading differently) that carries the "instrument that reads high or low" idea. Page and panels in a cool light grey and white. Dark mode redefined, not inverted.
- Verdict is a tinted banner (green, amber, red, grey) with a symbol and words, so colour is never the only signal. The big number takes the verdict colour.
- Checked at 320, 360, 800, 1100 and 1280 px in light and dark, and in print. 67 tests pass.
