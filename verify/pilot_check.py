"""Independent check of the Panel Score Audit worked example. Run: python3 pilot_check.py"""
import numpy as np, pandas as pd, statsmodels.formula.api as smf
from scipy import stats
rng=np.random.default_rng(20261021)
cands="Asha Bilal Chen Dev Elena Farid".split()
obs=[("Asha","A",9),("Asha","B",7),("Bilal","A",8),("Bilal","C",8),("Chen","B",6),("Chen","C",8),
     ("Dev","A",8),("Dev","B",5),("Elena","B",5),("Elena","C",6),("Farid","A",9),("Farid","C",8)]
df=pd.DataFrame(obs,columns=["cand","rater","score"])

def fit(df):
    """Method 1: my own least squares with a HARD sum-to-zero constraint (last rater = minus the rest)."""
    cs=sorted(df.cand.unique());rs=sorted(df.rater.unique());nc,nr=len(cs),len(rs)
    X=np.zeros((len(df),nc+nr-1))
    for i,(c,r) in enumerate(zip(df.cand,df.rater)):
        X[i,cs.index(c)]=1
        j=rs.index(r)
        if j<nr-1:X[i,nc+j]=1
        else:X[i,nc:]=-1
    y=df.score.values.astype(float)
    rank=np.linalg.matrix_rank(X)
    b=np.linalg.lstsq(X,y,rcond=None)[0];res=y-X@b;dof=len(y)-rank
    s2=res@res/dof if dof>0 else np.nan
    cov=s2*np.linalg.pinv(X.T@X)
    return cs,rs,b,cov,s2,dof,rank,X
cs,rs,b,cov,s2,dof,rank,X=fit(df)
adj=dict(zip(cs,b[:6]));lenA,lenB=b[6],b[7];lenC=-lenA-lenB
se=np.sqrt(np.diag(cov))
print("method 1 adjusted",{k:round(v,4) for k,v in adj.items()})
print("leniency A,B,C",round(lenA,4),round(lenB,4),round(lenC,4),"s",round(s2**.5,4),"df",dof,"rank",rank)
print("se cand",se[:6].round(4),"se lenA,lenB",se[6:].round(4))
# leniency C SE: var(-A-B)
vC=cov[6,6]+cov[7,7]+2*cov[6,7];print("se lenC",round(vC**.5,4))
# Method 2: statsmodels with sum contrasts
m=smf.ols("score ~ 0 + C(cand) + C(rater, Sum)",df).fit()
b2=m.params.values[:6]
print("statsmodels adjusted",dict(zip(cs,b2.round(4))))
assert np.allclose(b2,b[:6],atol=1e-9),"candidate scores disagree"
assert np.allclose(m.bse.values[:6],se[:6],atol=1e-9),"SEs disagree"
assert abs(m.scale-s2)<1e-12 and m.df_resid==dof
print("MATCH: method 1 == statsmodels (scores, SEs, residual variance, df)")
tcrit=stats.t.ppf(.975,dof);print("t crit",round(tcrit,3),"half-width",round(tcrit*se[0],3))
def diff(i,j):
    v=np.zeros(len(b));v[i]=1;v[j]=-1;d=v@b;sd=(v@cov@v)**.5;return d,sd,d/sd,2*stats.t.sf(abs(d/sd),dof)
for a,c in [("Asha","Farid"),("Chen","Bilal"),("Asha","Dev"),("Asha","Elena")]:
    d,sd,t,p=diff(cs.index(a),cs.index(c));print(f"{a}-{c}: diff {d:.3f} se {sd:.3f} t {t:.2f} p {p:.3f}")
# raw
raw=df.groupby("cand").score.mean();print("raw",raw.to_dict())
# Method B: within-interviewer standardisation, IIMB-style mapping (weight 10)
z=df.copy();z["z"]=z.groupby("rater").score.transform(lambda s:(s-s.mean())/s.std(ddof=1))
zc=z.groupby("cand").z.mean();mapped=(5+zc*10/6).clip(0,10)
print("within-rater z",zc.round(3).to_dict());print("IIMB-style 0-10",mapped.round(2).to_dict())
# rank positions
def ranks(s):return s.rank(ascending=False,method="min").astype(int).to_dict()
print("ranks raw",ranks(raw));print("ranks z",ranks(zc));print("ranks adj",ranks(pd.Series(adj)))
# simulation of top-2 probability (scaled-inv-chi2 for sigma^2, then beta ~ N)
N=200000;draws=np.empty((N,6))
Lc=np.linalg.cholesky(np.linalg.pinv(X.T@X)[:6,:6])
sig2=s2*dof/rng.chisquare(dof,N)
zz=rng.standard_normal((N,6))
draws=b[:6]+np.sqrt(sig2)[:,None]*(zz@Lc.T)
top2=np.argsort(-draws,axis=1)[:,:2]
p2={cs[i]:round(float((top2==i).any(axis=1).mean()),3) for i in range(6)}
print("P(top 2)",p2)
print("P(top 3)",{cs[i]:round(float((np.argsort(-draws,axis=1)[:,:3]==i).any(axis=1).mean()),3) for i in range(6)})
# leave-one-interviewer-out
for r in rs:
    sub=df[df.rater!=r]
    try:
        c2,r2,b3,cov3,s3,d3,rk3,X3=fit(sub);a3=dict(zip(c2,b3[:len(c2)]))
        print("drop",r,"df",d3,"order",sorted(a3,key=lambda k:-a3[k]))
    except Exception as e:print("drop",r,"error",e)
# properties
b0=b[:6].copy()
d1=df.copy();d1.loc[d1.rater=="A","score"]+=2
_,_,bs,*_=fit(d1);shift=bs[:6]-b0
assert np.allclose(shift,shift[0],atol=1e-9),'a one-interviewer shift must move every candidate equally'
# adding 2 to everything interviewer A scored moves every adjusted score by the same 2/3 (the level), so gaps and ranks do not change
print("shift rater A +2 -> change in adjusted",np.round(bs[:6]-b0,4))
perm=df.sample(frac=1,random_state=1).reset_index(drop=True);_,_,bp,*_=fit(perm);assert np.allclose(bp[:6],b0)
print("row-order invariance OK")
ren=df.copy();ren["cand"]=ren.cand.map({c:f"z{i}" for i,c in enumerate(cands[::-1])});cr,_,br,*_=fit(ren)
assert np.allclose(sorted(br[:6]),sorted(b0)) ;print("relabel invariance OK")
# balanced design: adjusted order == raw order
bal=pd.DataFrame([(c,r,s) for c,rowv in {"p":[7,8,9],"q":[5,6,6],"r":[9,9,8],"s":[6,7,7]}.items() for r,s in zip("ABC",rowv)],columns=["cand","rater","score"])
cb,_,bb,*_=fit(bal);assert list(pd.Series(bb[:4],index=cb).sort_values(ascending=False).index)==list(bal.groupby("cand").score.mean().sort_values(ascending=False).index)
print("balanced design: adjusted order == raw order OK")
# coverage simulation: truth known, same design, sigma=0.5
truth=np.array([8.0,7.2,7.5,6.6,6.0,7.9]);rl={"A":1.0,"B":-1.3,"C":0.3};hit=0;tot=0;rankok=0
for _ in range(4000):
    d=df.copy();d["score"]=[truth[cands.index(c)]+rl[r]+rng.normal(0,.5) for c,r in zip(d.cand,d.rater)]
    c_,_,bq,covq,s2q,dq,_,_=fit(d)
    # compare candidate - mean(candidates) so the constraint-free level cancels
    est=bq[:6]-bq[:6].mean();tr=truth-truth.mean();V=np.eye(6)-1/6;cv=V@covq[:6,:6]@V.T
    hw=stats.t.ppf(.975,dq)*np.sqrt(np.diag(cv));hit+=np.sum(np.abs(est-tr)<=hw);tot+=6
print("coverage of 95% intervals over 4000 simulated panels:",round(hit/tot,4))

# hiring-bar view: P(adjusted score above a bar), same simulation draws
bar=7.4
pbar={cs[i]:round(float((draws[:,i]>bar).mean()),3) for i in range(6)}
print("bar",bar,"raw pass",[c for c in cands if raw[c]>=bar],"adjusted pass",[c for c in cs if adj[c]>=bar])
print("P(adjusted > bar)",pbar)
