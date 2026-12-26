# Mathematical audit — 26 December 2026

## Model verified

Let y_ci = a_c + b_i + e_ci, with sum(b_i)=0. The score scale must be common. The final interviewer effect is minus the sum of the other effects. For the resulting interviewer design vector z_i, W_c is its mean for candidate c.

Removing candidate means gives d_ci = y_ci - mean(y_c), u_ci = z_i - W_c. Then Q = sum(u_ci u_ci'), q = sum(u_ci d_ci), b_free = Q^-1 q, a_c = mean(y_c) - W_c' b_free. This is full least squares, not an iterative heuristic. Connected designs have rank C + I - 1; for K disconnected components the full design rank is C + I - K, although global interviewer-adjusted comparisons are not identified. Residual df = n - rank. For a positive estimated residual variance s² = SSE/df:

- Var(a_c) = s²(1/n_c + W_c'Q^-1 W_c).
- Var(a_c - a_d) = s²(1/n_c + 1/n_d + (W_c-W_d)'Q^-1(W_c-W_d)) for distinct candidates; self-contrast variance is zero.
- Var(b_free) = s²Q^-1; the constrained final effect uses every covariance entry.
- Marginal 95% confidence intervals use t_(df,0.975). The exact marginal passing probability is a t CDF evaluated at (a_c - threshold)/SE(a_c), under the model and its usual noninformative-prior interpretation.
- Joint top-N draws share a single inverse-chi-square variance draw and sample correlated interviewer effects, then conditionally independent candidate effects. Probabilities sum to N; exact simulated ties divide the remaining places fractionally. The simulated probabilities are estimates, not guarantees.
- Pairwise 5% tests are unadjusted for multiple comparisons. Failure to reject is not evidence of equality.

## Errors corrected

1. A tie crossing either shortlist boundary made set differences look like fixed-size swaps, even when the sets had different sizes. No single swap count exists without a tie-breaker; display eligibility and an explicit ambiguity warning.
2. Sampling with all cutoff ties counted could exceed N; split remaining places for exact simulation ties. Use consistent competition ranks and rank-change labels.
3. Perfect fits and insufficient residual df cannot establish reliable positive uncertainty; retain point estimates, suppress degenerate intervals, p-values and probabilities.
4. One-way allocation ANOVA on overlapping interviewer groups duplicated candidate screen scores and violated independence. Report it only for disjoint groups, counting each screen score once. Constant-all-values ANOVA is undefined.
5. Correct disconnected model rank and residual df; do not produce globally adjusted scores.
6. Calculate passing probabilities analytically, and use the inclusive pass mark for raw/adjusted classification. Fix the zero self-contrast variance.
7. Partially supplied loop labels now use one consistent interviewer-based standardisation; clipped 0–10 values can tie, and ranks use unclipped z-scores.
8. Reject nonfinite scores and avoid prototype collisions in candidate/interviewer identifiers; validate shortlist capacity.
9. Restore the missing runnable regression suite and replace unsupported verification claims in README.

## Reproducible example

The bundled example has 12 scores, six candidates, three interviewers, rank 8 and residual df 4. Adjusted values (candidate order C01–C06): 8.1666667, 7.3333333, 7.5000000, 6.6666667, 6.0000000, 7.8333333. The top three change from C01/C02/C06 to C01/C03/C06: exactly one place changes. With a 7.4 pass mark, the analytic model-based probability for C01 is approximately 95.6348%.

## Scope

This is an educational statistical audit, not a validated selection system. Model assumptions, data quality, scorer calibration, fairness, external validity and suitability for real admissions/hiring decisions remain separate questions. The audit does not establish causal interviewer bias. The original repository referenced unavailable test files; this audit adds dependency-free tests.
