"""Independent reference for the engine. Uses statsmodels (a different route from the engine's
centred normal equations) and numpy simulation. Run: python3 verify/gen_reference.py
Writes verify/reference/psa.json. Seeded, so it is reproducible."""
import json, numpy as np, pandas as pd, statsmodels.formula.api as smf
from scipy import stats
rng = np.random.default_rng(20261021)

def connected(rows, nc, nr):
    parent = list(range(nc + nr))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for c, r, _ in rows:
        a, b = find(c), find(nc + r)
        if a != b: parent[a] = b
    return len({find(i) for i in range(nc + nr)}) == 1

def make_design():
    while True:
        nc = int(rng.integers(4, 31)); nr = int(rng.integers(2, 7))
        lenient = rng.normal(0, 0.9, nr); lenient -= lenient.mean()
        quality = rng.normal(6, 1.3, nc)
        sdnoise = rng.choice([0.3, 0.6, 1.0])
        rows = []
        for c in range(nc):
            k = int(rng.integers(1, nr + 1)) if rng.random() < 0.8 else int(rng.integers(2, nr + 1))
            for r in rng.choice(nr, size=k, replace=False):
                y = quality[c] + lenient[r] + rng.normal(0, sdnoise)
                rows.append((c, int(r), int(np.clip(np.round(y), 1, 10))))
        used_c = {c for c, _, _ in rows}; used_r = {r for _, r, _ in rows}
        if len(used_c) < nc or len(used_r) < nr: continue
        if not connected(rows, nc, nr): continue
        if len(rows) - (nc + nr - 1) < 1: continue
        return nc, nr, rows

cases = []
for idx in range(240):
    nc, nr, rows = make_design()
    df = pd.DataFrame(rows, columns=["c", "r", "y"])
    df["cand"] = df.c.map(lambda i: f"c{i:03d}"); df["rater"] = df.r.map(lambda i: f"r{i:02d}")
    m = smf.ols("y ~ 0 + C(cand) + C(rater, Sum)", df).fit()
    names_c = sorted(df.cand.unique()); names_r = sorted(df.rater.unique())
    b = m.params.values; cov = m.cov_params().values
    adj = dict(zip(names_c, b[:nc].tolist()))
    se = dict(zip(names_c, np.sqrt(np.diag(cov)[:nc]).tolist()))
    k = nr - 1
    eff = b[nc:].tolist() + [-float(np.sum(b[nc:]))]
    contrast = np.zeros(len(b)); contrast[nc:] = -1
    se_last = float(np.sqrt(contrast @ cov @ contrast)) if k > 0 else None
    ses = np.sqrt(np.diag(cov)[nc:]).tolist() + [se_last]
    lenient = {names_r[j]: {"effect": eff[j], "se": ses[j]} for j in range(nr)}
    # three pairwise comparisons
    pairs = []
    for _ in range(3):
        i, j = rng.choice(nc, size=2, replace=False)
        v = np.zeros(len(b)); v[i] = 1; v[j] = -1
        d = float(v @ b); s = float(np.sqrt(v @ cov @ v))
        pairs.append({"a": names_c[i], "b": names_c[j], "diff": d, "se": s, "p": float(2 * stats.t.sf(abs(d / s), m.df_resid))})
    case = {
        "rows": [[r.cand, r.rater, int(r.y)] for r in df.itertuples()],
        "adjusted": adj, "se": se, "lenient": lenient, "s": float(np.sqrt(m.scale)), "df": int(m.df_resid),
        "tcrit": float(stats.t.ppf(0.975, m.df_resid)), "pairs": pairs,
    }
    # chance of top N by independent simulation (200k draws) for the first 40 cases
    if idx < 40:
        N = max(1, nc // 3); D = 200000
        sig2 = m.scale * m.df_resid / rng.chisquare(m.df_resid, D)
        Lc = np.linalg.cholesky(cov / m.scale + 1e-12 * np.eye(len(b)))
        # note: cov / scale is the unit covariance (X'X)^-1 for the free parameters
        z = rng.standard_normal((D, len(b)))
        draws = b + np.sqrt(sig2)[:, None] * (z @ Lc.T)
        cand_draws = draws[:, :nc]
        cut = np.sort(cand_draws, axis=1)[:, nc - N][:, None]
        p_top = (cand_draws >= cut).mean(axis=0)
        case["N"] = N; case["pTop"] = dict(zip(names_c, p_top.tolist()))
    cases.append(case)

# minimum-data and coverage checks are in pilot_check.py; here, the t quantiles used by the page
tq = {str(d): float(stats.t.ppf(0.975, d)) for d in [1, 2, 3, 4, 5, 8, 12, 20, 30, 60, 120]}
tp = [{"t": t, "df": d, "p": float(2 * stats.t.sf(t, d))} for t in [0.2, 0.68, 1.5, 2.5, 3.29, 5] for d in [1, 4, 10, 40]]
fp = [{"F": F, "d1": a, "d2": b, "p": float(stats.f.sf(F, a, b))} for F in [0.3, 1.2, 3.4, 9.9] for a, b in [(1, 5), (2, 20), (4, 60)]]
json.dump({"cases": cases, "tq": tq, "tp": tp, "fp": fp}, open("verify/reference/psa.json", "w"))
print("cases", len(cases), "with simulated chances", sum("pTop" in c for c in cases))
