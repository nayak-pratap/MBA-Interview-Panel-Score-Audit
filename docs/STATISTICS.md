# The statistics behind Interview Panel Score Audit

This page explains every statistical idea the tool uses, in the order the tool uses it. Each idea has the formula, the reason it is there, and a number from the built-in example so you can check it by hand.

The example has 6 candidates, 3 interviewers and 12 scores:

| Candidate | Scored by (score) | Raw average |
|---|---|---|
| C01 | I01 (9), I02 (7) | 8.00 |
| C02 | I01 (8), I03 (8) | 8.00 |
| C03 | I02 (6), I03 (8) | 7.00 |
| C04 | I01 (8), I02 (5) | 6.50 |
| C05 | I02 (5), I03 (6) | 5.50 |
| C06 | I01 (9), I03 (8) | 8.50 |

---

## 1. The model: score = candidate + interviewer + noise

```
score(candidate c, interviewer i) = a_c + r_i + error
```

- `a_c` is how strong candidate c really is. This is the number we want.
- `r_i` is how generous interviewer i is. Positive means they score high.
- `error` is everything else: mood, the question asked, luck. It is assumed to be random with the same spread for everyone.

This is a two-way fixed-effects model (a linear regression, or a two-way ANOVA without interaction). It is fitted by ordinary least squares.

**Sum-to-zero constraint.** The model cannot tell "everyone is 1 point higher" from "everyone's strength is 1 point higher". So the interviewer effects are forced to add to zero:

```
r_1 + r_2 + ... + r_k = 0
```

That makes each `r_i` mean "points above or below an average interviewer". The last effect is minus the sum of the others.

**Adjusted score.** The adjusted score of candidate c is `a_c`: the score they would get from an average interviewer (one with `r = 0`).

---

## 2. How it is fitted: partialling out the candidates

With hundreds of candidates, fitting one strength per candidate directly would be slow. The tool uses a standard shortcut (the Frisch-Waugh idea):

1. Subtract each candidate's own average from their scores. This removes all the `a_c` at once.
2. Fit only the interviewer effects on what is left. This is a small system of equations, `Q r = q`, where Q has one row and column for each interviewer minus one. It is solved by a matrix inverse.
3. Put the candidates back:

```
adjusted_c = (average score of c) - (average of r_i over the interviewers who scored c)
```

**Check by hand.** The interviewer effects come out as I01 = +1.00, I02 = −1.33, I03 = +0.33 (they add to zero).

- C03 was scored by I02 and I03. Their average habit is (−1.33 + 0.33) / 2 = −0.50. So adjusted = 7.00 − (−0.50) = **7.50**.
- C02 was scored by I01 and I03. Their average habit is (1.00 + 0.33) / 2 = +0.67. So adjusted = 8.00 − 0.67 = **7.33**.

On raw scores C02 (8.00) is a full point ahead of C03 (7.00). After adjusting for who scored them, C03 is ahead (7.50 against 7.33). That swap is the point of the tool.

---

## 3. Connectedness: can interviewers be compared at all?

Interviewers can only be compared through the candidates they share. If panel A and panel B never saw the same candidate, there is no way to tell "panel B is stricter" from "panel B saw weaker candidates".

The tool builds a graph (interviewers are connected if they scored a common candidate) and finds its connected components with a union-find. If there is more than one component, the tool reports an error and shows no adjusted scores. It names the separate groups.

This is the "identifiability" condition. Without it the numbers would look precise but mean nothing.

---

## 4. Noise and degrees of freedom

```
SSE = sum of (score - fitted score)^2
parameters p = (number of candidates) + (number of interviewers) - 1
degrees of freedom df = n - p
noise variance s^2 = SSE / df
```

Example: n = 12 scores, p = 6 + 3 − 1 = 8, so df = 4. SSE = 0.833, so s² = 0.208 and **s = 0.456**.

Degrees of freedom are the "spare" data points left after fitting. Few spare points means a shaky estimate of the noise.

- df < 5: the tool warns that ranges will be wide.
- df < 1: no noise estimate is possible, so no ranges or chances are shown.
- s² almost 0 (a perfect fit): flagged, because it usually means too little data, not perfect interviewing.

---

## 5. Standard errors and the t distribution

How uncertain is an adjusted score?

```
Var(adjusted_c) = s^2 * ( 1/n_c  +  w_c' Q^-1 w_c )
```

- `1/n_c`: uncertainty from the candidate having only `n_c` scores.
- `w_c' Q^-1 w_c`: extra uncertainty from having to estimate the interviewer habits.
- `w_c` is the average "contrast" vector of the interviewers who scored c.

Example: the standard error for C01 is **0.340**.

A 95% likely range is `adjusted ± t × SE`. The **t distribution** is used rather than the normal curve because `s` was itself estimated from few data points. With df = 4, the multiplier is **2.776** instead of 1.96. For C01: 8.17 ± 2.776 × 0.340 gives **7.22 to 9.11**.

The t critical values and p-values are computed from the regularised incomplete beta function, written inside the tool (no library), and compared with SciPy in the tests.

Standard errors for the interviewer effects come from the same matrix: `Var(r) = s² Q⁻¹`, and for the last interviewer (whose effect is minus the sum of the others) from the sum of all entries of `Q⁻¹`. Example: the standard error is 0.215 for each of the three interviewers.

---

## 6. Comparing two candidates

For candidates c and d:

```
Var(a_c - a_d) = s^2 * ( 1/n_c + 1/n_d + (w_c - w_d)' Q^-1 (w_c - w_d) )
t = (a_c - a_d) / SE        two-sided p-value from the t distribution with df
```

If p ≥ 0.05 the tool says the two are **too close to tell apart**. The "Tied with N others" column counts these.

Example:

| Pair | Gap | p | Reading |
|---|---|---|---|
| C01 and C06 | 0.33 | 0.54 | Too close to tell apart |
| C01 and C04 | 1.50 | 0.03 | Separable |
| C01 and C05 | 2.17 | 0.01 | Separable |

A zero standard error (a perfect fit) gives p = 0 for any gap and p = 1 for no gap, so the result never breaks.

---

## 7. Chance of making the shortlist (a parametric bootstrap)

"C03 is in the top 3 in 65% of trial runs" comes from simulation. The tool repeats this up to 20,000 times (fewer for very long lists):

1. **Noise.** Draw a new noise variance `σ² = s² × df / χ²(df)`. This is the standard way to carry the uncertainty about s into the draw. The chi-square draw uses a gamma sampler (Marsaglia and Tsang).
2. **Interviewer habits.** Draw `r` from a multivariate normal with mean `r̂` and covariance `σ² Q⁻¹`, using a Cholesky factor.
3. **Candidate strengths.** Given those, draw each `a_c` from its own normal distribution.
4. Rank the candidates and record who is in the top N, and who is above the pass mark.

The share of runs where a candidate is in the top N is the chance shown. A fixed random seed (a small, fast generator called mulberry32) means the same data always gives the same percentages.

This is not a guess about the future. It answers: "if the true strengths were drawn from what the data supports, how often would this person make the cut?"

---

## 8. Leaving one interviewer out (sensitivity check)

The model is refitted without each interviewer in turn, and the order and shortlist are compared. If the shortlist changes when one person is removed, the result leans on that person. This is the same idea as a jackknife or influence check. It cannot be done for an interviewer who alone scored some candidate, and the tool says so.

---

## 9. Standardised (z) scores

The older and simpler method. For each interviewer (or panel, if a `loop` column is given):

```
z = (score - interviewer's average) / interviewer's standard deviation     (sample sd, n - 1)
scaled score = 5 + z * 10/6, kept between 0 and 10
```

Each candidate's z-scores are then averaged. The 5 + z × 10/6 mapping follows a formula that a business school has published. It never changes the order, because it is a straight-line change.

Why it is the weaker view: it assumes every interviewer saw candidates of the same average strength. The model in section 1 does not need that, but needs interviewers to share candidates.

---

## 10. Checking how candidates were assigned (one-way ANOVA)

The adjustment is fair only if candidates were handed to interviewers without regard to strength. The tool cannot prove that, but if you supply a `screen` score from before the interviews, it can look for a warning sign.

```
F = (variance between groups) / (variance within groups)       p-value from the F distribution
```

- If each candidate has one panel, it compares panels on the candidate's screen score.
- Otherwise it compares interviewers on the screen scores of the rows they scored, and labels this approximate.

p < 0.05 gives a warning. p ≥ 0.05 gives "looks similar", with the reminder that this does not prove fair assignment.

---

## 11. Ranking, ties and the verdict

- **Ranking.** Competition ranking (1, 2, 2, 4). Equal raw averages at the shortlist cut-off all count as on the raw shortlist, and the tool says so.
- **Verdict.** This is a rule, not a statistical test:
  - *Looks steady*: the same people make the shortlist before and after adjusting, and it stays the same when any one interviewer is left out.
  - *Check before you decide*: some places change, or the shortlist changes when one interviewer is left out.
  - *Do not rely on these scores alone*: half or more of the places change.
  - With very little data (df < 5), "steady" is described as a weak sign.

---

## How the tool is checked

| Check | Result |
|---|---|
| Adjusted scores, standard errors, noise and gaps against statsmodels (`score ~ 0 + C(candidate) + C(interviewer, Sum)`) | Agree on 240 random designs |
| t and F values against SciPy | Agree |
| Chance of top N against an independent 200,000-draw simulation | Agree within 0.02 on 40 designs |
| Coverage: how often the 95% ranges contain the true value in simulation | 94.8% to 95.2% |
| Properties: row order, renaming, adding a constant to all scores, rescaling, one interviewer shifted, balanced design | Behave as the theory says |
| Deliberate bugs (wrong degrees of freedom, population instead of sample sd, normal instead of t, a dropped covariance term, wrong tie rule, wrong verdict thresholds) | Each caught by the tests |

Two earlier mistakes were found by these checks and fixed: standard errors that were about 9% too large (a soft constraint instead of a hard one), and a wrong claim about what happens when one interviewer's scores are shifted.

Run them yourself: `npm install`, then `npm test`. The Python reference is made with `npm run reference`.

---

## What is not used, and the limits

- **Ordinal model.** Scores are treated as equal steps (a 4 to a 5 is the same as an 8 to a 9). An ordinal probit or logit model would relax that. It is planned for a later version.
- **Mixed (random-effects) models.** Interviewer effects are treated as fixed, which fits a small panel where you care about these specific people.
- **Multiple comparisons.** Each pair is tested at 5% with no correction. Across many pairs, a few "separable" calls will be chance. Use the likely ranges and the chances as the main guide.
- **Bias against a group.** The tool removes how generous an interviewer is. It does not remove unfairness towards a group of people.
- **What the interviewer measures.** An interviewer's effect also includes what they were asked to look for, so "strict" is not always "wrong".
- **Assignment.** If the strongest candidates all went to one interviewer, that interviewer will look generous when they were only lucky.

A person makes the decision. This tool does not select or reject anyone.
