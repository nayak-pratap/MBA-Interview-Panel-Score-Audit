# Panel Score Audit

An interview score depends partly on who did the interviewing. Paste your panel scores and see how much, and whether it changes who makes the shortlist.

Runs entirely in the browser. Open `index.html`. Nothing is sent or saved. No build step, no dependencies. The responsive audit workspace supports local CSV/TSV import, pasted data and manual entry. Synthetic sample data is explicitly labelled; invalid edits disable report exports.

## What you get

- **A plain verdict:** Looks steady, Check before you decide, or Do not rely on these scores alone, with the reason.
- **A before-and-after chart:** raw order on the left, adjusted order on the right. Lines that cross show who swapped places (up to 30 candidates).
- **What to do next:** plain actions, such as which candidates need a second interviewer.
- **Print summary:** a clean printout for a hiring meeting.
- **Easy entry:** paste from Excel, add scores one at a time, or download a blank score sheet.

- **Shortlist effect:** how many shortlist places change when scores are adjusted for how generous each interviewer is, with the chance each candidate is really in the top N.
- **Adjusted scores** with a likely range, and which candidates are too close to tell apart.
- **Interviewer generosity** with likely ranges, and a summary of how far apart they are.
- **Does one interviewer decide the result?** The result redone with each interviewer left out in turn.
- **Pass mark:** who passes on raw scores versus adjusted scores.
- **Common-scale view:** each interviewer's (or group's) scores put on the same scale, 0 to 10.
- **Data check:** whether interviewers share enough candidates to support an adjustment, and an allocation check if you supply a pre-interview `screen` score.
- Copy result as text; download the candidate table as CSV.

## Input

Paste rows from a spreadsheet, first row naming the columns:

    candidate  interviewer  score  [loop]  [round]  [screen]

Use candidate IDs, not names. Limits: 5,000 rows, 1,000 candidates, 60 interviewers.

## Method

Score = candidate + interviewer + noise, interviewer effects constrained to sum to zero. Adjusted score is what a candidate would get from an average interviewer. Intervals use the t distribution with residual degrees of freedom. Top-N probabilities use 2,000–20,000 seeded draws of the joint parameter distribution by default; pass-mark probabilities use the analytic marginal t distribution. These are model-conditional probabilities under the usual Gaussian errors and noninformative prior interpretation, not guaranteed selection outcomes. Exact or saturated fits do not report uncertainty. A shortlist cut-off tie retains all tied candidates as eligible and suppresses any unique swap count. See [mathematical audit](docs/MATHEMATICAL_AUDIT.md).

## Verification

    npm test

The dependency-free Node test suite contains 13 test groups, including four UI event-wiring smoke tests. It checks 200 independently constructed dense OLS fits (coefficients, residual sum of squares, degrees of freedom, standard errors and contrasts), known t/F reference values, the bundled example, simulation probability mass, tied boundaries, degenerate and disconnected designs, allocation independence, and invariance properties. The previously referenced test and reference-generation files were not present in the repository snapshot; the supplied suite replaces that broken test command.

## Limits

- The linked additive model identifies interviewer differences using within-candidate comparisons. Interpretation requires a shared score rubric, additive effects, and independent errors with common variance; nonrandom allocation, interviewer-candidate interaction, round effects, and selection can undermine that interpretation. An ordinary allocation ANOVA is only reported for mutually exclusive groups; a non-significant result does not prove fair assignment.
- Removes interviewer leniency. Does not remove bias against a group.
- Scores are treated as equal steps; each interviewer appears once per candidate.
- Examples are synthetic. Educational and reference use. A person makes the decision; this tool does not select or reject anyone.

Check your local rules and your employer's policy before using this in a real hiring process.
