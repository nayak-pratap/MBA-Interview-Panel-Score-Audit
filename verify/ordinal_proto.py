"""Prototype: cumulative-probit model with candidate random effects, interviewer fixed effects.
Questions: can it be fitted reliably, how much data does it need, and does it change conclusions vs the linear model (view C)?"""
import numpy as np
from scipy import stats, optimize
rng=np.random.default_rng(20261021)
GH_x,GH_w=np.polynomial.hermite_e.hermegauss(21);GH_w=GH_w/np.sqrt(2*np.pi)   # N(0,1) weights
def simulate(nc,nr,k_per,sd_a=1.0,K=7,seed=0):
    r=np.random.default_rng(seed)
    a=r.normal(0,sd_a,nc);rl=np.linspace(-1,1,nr)*0.8;rl-=rl.mean()
    thr=np.linspace(-1.8,1.8,K-1)
    rows=[]
    for c in range(nc):
        for i in r.choice(nr,k_per,replace=False):
            y=a[c]+rl[i]+r.normal();rows.append((c,i,int(np.searchsorted(thr,y))))
    return np.array(rows),a,rl
def nll(theta,rows,nc,nr,K):
    # theta: nr-1 rater effects (last = -sum), K-1 thresholds (first, then log gaps), log sd_a
    rb=theta[:nr-1];rl=np.r_[rb,-rb.sum()]
    t0=theta[nr-1];gaps=np.exp(theta[nr:nr+K-2]);thr=np.r_[t0,t0+np.cumsum(gaps)]
    sa=np.exp(theta[-1]);ll=0.0
    cand=rows[:,0];ri=rows[:,1];yk=rows[:,2]
    tt=np.r_[-np.inf,thr,np.inf]
    for c in range(nc):
        m=cand==c;eta=sa*GH_x[:,None]+rl[ri[m]][None,:]
        p=stats.norm.cdf(tt[yk[m]+1][None,:]-eta)-stats.norm.cdf(tt[yk[m]][None,:]-eta)
        ll+=np.log(GH_w@np.prod(np.clip(p,1e-300,None),axis=1))
    return -ll
def fit(rows,nc,nr,K):
    th0=np.r_[np.zeros(nr-1),-1.5,np.log(np.full(K-2,0.6)),0.0]
    res=optimize.minimize(nll,th0,args=(rows,nc,nr,K),method="L-BFGS-B")
    return res
def eap(theta,rows,nc,nr,K):
    rb=theta[:nr-1];rl=np.r_[rb,-rb.sum()];t0=theta[nr-1];gaps=np.exp(theta[nr:nr+K-2]);thr=np.r_[t0,t0+np.cumsum(gaps)];sa=np.exp(theta[-1])
    tt=np.r_[-np.inf,thr,np.inf];out=np.zeros(nc)
    grid=np.linspace(-4,4,161)*1.0
    for c in range(nc):
        m=rows[:,0]==c;eta=sa*grid[:,None]+rl[rows[m,1]][None,:]
        p=np.prod(stats.norm.cdf(tt[rows[m,2]+1][None,:]-eta)-stats.norm.cdf(tt[rows[m,2]][None,:]-eta),axis=1)*stats.norm.pdf(grid)
        out[c]=sa*(grid*p).sum()/p.sum()
    return out
def linear(rows,nc,nr):
    X=np.zeros((len(rows),nc+nr-1))
    for j,(c,i,y) in enumerate(rows):
        X[j,c]=1
        if i<nr-1:X[j,nc+i]=1
        else:X[j,nc:]=-1
    b=np.linalg.lstsq(X,rows[:,2].astype(float),rcond=None)[0];return b[:nc],np.r_[b[nc:],-b[nc:].sum()]
import time
for nc,nr,kp in [(12,3,2),(30,4,2),(60,5,3),(150,6,3)]:
    rows,a,rl=simulate(nc,nr,kp,seed=nc);K=7
    t=time.time();res=fit(rows,nc,nr,K);dt=time.time()-t
    sa=np.exp(res.x[-1]);rhat=np.r_[res.x[:nr-1],-res.x[:nr-1].sum()]
    ea=eap(res.x,rows,nc,nr,K);la,lr=linear(rows,nc,nr)
    sp=lambda x,y:stats.spearmanr(x,y)[0]
    print(f"nc={nc} nr={nr} obs={len(rows)} converged={res.success} sec={dt:.1f} sd_a_hat={sa:.2f}(true1.0) "
          f"rater corr(est,true)={np.corrcoef(rhat,rl)[0,1]:.2f} | cand rank corr with truth: ordinal={sp(ea,a):.2f} linear={sp(la,a):.2f} raw-mean={sp(np.array([rows[rows[:,0]==c,2].mean() for c in range(nc)]),a):.2f} | ordinal vs linear {sp(ea,la):.2f}")
