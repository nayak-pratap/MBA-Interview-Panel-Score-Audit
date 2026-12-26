'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../calc.js');
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
const parse=(s)=>{const p=P.parseData(s);assert.equal(p.ok,true,JSON.stringify(p.errors));return p;};
const run=(s,opt={})=>{const p=parse(s);return P.analyse(p.rows,{...opt,has:p.has});};

// Independent dense full-design normal equations, rather than within-candidate elimination.
function dense(rows) {
  const cs=[...new Set(rows.map(r=>r.c))], rs=[...new Set(rows.map(r=>r.i))];
  const q=cs.length+rs.length-1;
  const X=rows.map(r=>Array.from({length:q},(_,j)=>j<cs.length ? +(cs[j]===r.c) : r.i===rs.at(-1)?-1:+(rs[j-cs.length]===r.i)));
  const A=Array.from({length:q},(_,i)=>Array.from({length:2*q+1},(_,j)=>j<q?X.reduce((s,x)=>s+x[i]*x[j],0):j<2*q?+(j-q===i):X.reduce((s,x,k)=>s+x[i]*rows[k].y,0)));
  for(let i=0;i<q;i++){
    let k=i;for(let j=i+1;j<q;j++)if(Math.abs(A[j][i])>Math.abs(A[k][i]))k=j;
    [A[i],A[k]]=[A[k],A[i]];const d=A[i][i];assert.ok(Math.abs(d)>1e-12);
    A[i]=A[i].map(v=>v/d);
    for(let j=0;j<q;j++)if(j!==i){const f=A[j][i];A[j]=A[j].map((v,l)=>v-f*A[i][l]);}
  }
  const b=A.map(a=>a[2*q]), inv=A.map(a=>a.slice(q,2*q));
  const sse=X.reduce((s,x,k)=>s+(rows[k].y-x.reduce((v,w,j)=>v+w*b[j],0))**2,0);
  return {b,inv,sse,df:rows.length-q,cs,rs};
}
test('200 independent dense OLS comparisons (estimates, residual variance, SEs and contrasts)',()=>{
  const rng=P.mulberry32(71291);
  for(let z=0;z<200;z++){
    const nc=4+Math.floor(rng()*7), nr=2+Math.floor(rng()*5), rows=[];
    for(let c=0;c<nc;c++)for(let i=0;i<nr;i++)if(c===0||i===0||rng()<.7)rows.push({c:'C'+c,i:'I'+i,y:1+9*rng()});
    const ref=dense(rows), fit=P.fitLinked(P.indexRows(rows));
    assert.equal(fit.df,ref.df);near(fit.sse,ref.sse);
    const out=P.analyse(rows,{});
    for(let c=0;c<nc;c++){
      near(out.adjusted[c],ref.b[c]);
      if(ref.df>0){
        near(out.se[c],Math.sqrt(ref.sse/ref.df*ref.inv[c][c]));
        for(let d=c+1;d<nc;d++)near(out.compare(c,d).se,Math.sqrt(ref.sse/ref.df*(ref.inv[c][c]+ref.inv[d][d]-2*ref.inv[c][d])));
      }
    }
    for(let j=0;j<nr-1;j++){
      near(out.leniency[j].effect,ref.b[nc+j]);
      if(ref.df>0)near(out.leniency[j].se,Math.sqrt(ref.sse/ref.df*ref.inv[nc+j][nc+j]));
    }
    near(out.leniency.reduce((s,r)=>s+r.effect,0),0);
    if(ref.df>0){
      let v=0;for(let i=nc;i<nc+nr-1;i++)for(let j=nc;j<nc+nr-1;j++)v+=ref.inv[i][j];
      near(out.leniency[nr-1].se,Math.sqrt(ref.sse/ref.df*v));
    }
  }
});
test('reference t and F values',()=>{
  near(P.tCritical(.95,1),12.7062047364,1e-7);
  near(P.tCritical(.95,4),2.7764451052,1e-7);
  near(P.tCritical(.95,30),2.0422724563,1e-7);
  near(P.fUpperP(1,1,1),.5);near(P.fUpperP(4,2,10),Math.pow(10/18,5));
});
test('hand-checkable example, pass probability and fixed-capacity probability mass',()=>{
  const r=run(P.EXAMPLE_TEXT,{N:3,bar:7.4,draws:20000});
  assert.equal(r.df,4);[49/6,22/3,7.5,20/3,6,47/6].forEach((v,c)=>near(r.adjusted[c],v));
  assert.equal(r.selection.changed,1);near(r.pTop.reduce((s,v)=>s+v,0),3);
  near(r.pAbove[0],.9563483951318563);near(r.compare(0,0).se,0);near(r.compare(0,0).p,1);
});
test('boundary ties, anchored competition ranks and invalid capacity',()=>{
  const r=run('candidate,interviewer,score\nA,X,5\nA,Y,7\nB,X,7\nB,Y,5\nC,X,3\nC,Y,4',{N:1,bar:6,draws:2000});
  assert.equal(r.selection.ambiguous,true);assert.equal(r.selection.changed,null);
  assert.equal(r.selection.rawTie,2);assert.equal(r.selection.adjTie,2);
  assert.equal(r.verdict.level,'check');near(r.pAbove[0],.5);near(r.pTop.reduce((s,v)=>s+v,0),1);
  assert.deepEqual(P.rankDesc([1,1-0.75e-9,1-1.5e-9]),[1,1,3]);
  assert.deepEqual(P.topSet([3,2,2,1],2).set,[0,1,2]);
  assert.deepEqual(P.topSet([3,2,2,1],2.5).set,[]);
});
test('exact and saturated fits do not imply perfect certainty',()=>{
  const r=run('candidate,interviewer,score\nA,X,6\nA,Y,8\nB,X,7\nB,Y,9',{N:1,bar:8});
  assert.equal(r.exact,true);assert.equal(r.df,1);assert.equal(r.pTop,null);assert.equal(r.pAbove,null);assert.equal(r.lo[0],null);assert.equal(r.compare(0,1),null);
  const s=run('candidate,interviewer,score\nA,X,6\nA,Y,8\nB,X,7',{N:1,bar:8});
  assert.equal(s.df,0);assert.equal(s.pTop,null);
});
test('disconnected graph rank and residual df',()=>{
  const r=run('candidate,interviewer,score\nA,X,6\nB,Y,8',{N:1,bar:7});
  assert.equal(r.linked,false);assert.equal(r.design.p,2);assert.equal(r.df,0);assert.equal(r.adjusted,undefined);
});
test('allocation ANOVA excludes pseudoreplication and propagates candidate screen scores',()=>{
  const overlap=run('candidate,interviewer,score,screen\nA,X,5,1\nA,Y,6,\nB,X,6,2\nB,Y,7,\nC,X,7,3\nC,Y,9,');
  assert.equal(overlap.design.allocation,null);
  const exclusive=run('candidate,interviewer,score,loop,screen\nA,X,5,L1,1\nA,Y,6,L1,\nB,X,6,L1,2\nB,Y,7,L1,\nC,X,7,L2,8\nC,Y,9,L2,\nD,X,8,L2,9\nD,Y,9,L2,');
  assert.equal(exclusive.design.allocation.by,'loop');near(exclusive.design.allocation.p,P.anova([[1,2],[8,9]]).p);near(P.anova([[1,2],[8,9]]).F,98);
  assert.equal(P.anova([[1,1],[1,1]]),null);
});
test('prototype-like IDs, finite data and partially supplied loops',()=>{
  const r=run('candidate,interviewer,score,loop\n__proto__,constructor,6,L1\nB,constructor,8,');
  assert.equal(r.nc,2);assert.equal(r.nr,1);assert.equal(r.zBy,'interviewer');
  assert.equal(P.parseData('candidate,interviewer,score\nA,X,'+'9'.repeat(400)).ok,false);
});
test('row order invariance, affine change and balanced raw ranks',()=>{
  const rows=parse(P.EXAMPLE_TEXT).rows;
  const a=P.analyse(rows,{}), b=P.analyse(rows.slice().reverse(),{}), c=P.analyse(rows.map(r=>({...r,y:2*r.y+7})),{});
  a.candidates.forEach((name,i)=>{near(a.adjusted[i],b.adjusted[b.candidates.indexOf(name)]);near(c.adjusted[i],2*a.adjusted[i]+7);near(c.se[i],2*a.se[i]);});
  const bal=run('candidate,interviewer,score\nA,X,4\nA,Y,8\nB,X,7\nB,Y,9\nC,X,7\nC,Y,6');
  assert.deepEqual(bal.rankAdj,bal.rankRaw);
});
