[README.md](https://github.com/user-attachments/files/34139797/README.md)
# Panel Score Audit

An interview score depends partly on who did the interviewing. Paste your panel scores and see how much, and whether it changes who makes the shortlist.

Runs entirely in the browser. Open `index.html`. Nothing is sent or saved. No build step, no dependencies.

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

Score = candidate + interviewer + noise, interviewer effects constrained to sum to zero. Adjusted score is what a candidate would get from an average interviewer. Intervals use the t distribution with the degrees of freedom left after fitting; with few scores they are wide. Chances come from 20,000 seeded simulations that include the estimation uncertainty. Every formula, with a hand-checkable example: `docs/STATISTICS.md`. Full design: `docs/SPEC.md`.

## Verification

    npm install
    npm test        # 66 tests
    npm run reference

- Engine compared with statsmodels (240 random designs), special functions with scipy.
- Top-N chances compared with an independent 200,000-draw simulation.
- 95% intervals cover 94.8 to 95.2% in simulation.
- Property tests (row order, renaming, shifts, scale, balanced design equals raw order).
- Mutation checks on the engine: each deliberate bug tried was caught by the tests.

## Limits

- Valid only if candidates were assigned to interviewers without regard to strength. If the strongest candidates went to one interviewer, that interviewer will look generous.
- Removes interviewer leniency. Does not remove bias against a group.
- Scores are treated as equal steps; each interviewer appears once per candidate.
- Examples are synthetic. Educational and reference use. A person makes the decision; this tool does not select or reject anyone.

Check your local rules and your employer's policy before using this in a real hiring process.
