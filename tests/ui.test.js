'use strict';
// Dependency-free event wiring smoke tests. This is a minimal DOM double,
// not a browser/layout or accessibility test.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const PSA=require('../calc.js');
function setup(){
  class E {
    constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this.events={};this.dataset={};this.style={};this.value='';this.hidden=false;this.disabled=false;this.clientWidth=680;this.offsetWidth=100;this.offsetHeight=100;this.classList={add(){},remove(){}};}
    set textContent(v){this.txt=String(v);this.children=[];}
    get textContent(){return (this.txt||'')+this.children.map(c=>c.textContent||'').join('');}
    get childNodes(){return this.children;}
    appendChild(e){this.children.push(e);return e;}
    removeChild(e){this.children.splice(this.children.indexOf(e),1);}
    insertBefore(e){this.children.unshift(e);}
    setAttribute(k,v){this.attrs[k]=String(v);}
    getAttribute(k){return this.attrs[k]??null;}
    removeAttribute(k){delete this.attrs[k];}
    addEventListener(k,f){(this.events[k]??=[]).push(f);}
    querySelector(sel){return this[sel]??=new E();}
    querySelectorAll(tag){return this.children.flatMap(c=>[...(c.tag===tag?[c]:[]),...c.querySelectorAll(tag)]);}
    getBoundingClientRect(){return {top:0,height:200};}
    click(){if(!this.disabled)return this.fire('click');}
    fire(k){return Promise.all((this.events[k]||[]).map(f=>f.call(this,{preventDefault(){}})));}
    focus(){}
  }
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,'duplicate HTML IDs');
  const nodes=Object.fromEntries(ids.map(id=>[id,new E()]));
  for(const match of script.matchAll(/\$\('([^']+)'\)/g))assert.ok(nodes[match[1]],'missing node '+match[1]);
  const document={getElementById:id=>nodes[id],documentElement:new E(),body:new E(),createElement:t=>new E(t),createElementNS:(n,t)=>new E(t),createTextNode:t=>{const e=new E('#text');e.textContent=t;return e;},activeElement:null};
  let confirmed=true;
  const window={PSA,confirm:()=>confirmed,print(){}};
  const context={window,document,console,setTimeout:f=>{f();return 1;},clearTimeout(){},navigator:{},Blob,URL};
  vm.runInNewContext(script,context);
  return {nodes,document,window,deny:()=>{confirmed=false;}};
}
test('initial synthetic example, dashboard counts and export state',()=>{
  const {nodes:n}=setup();
  assert.equal(n['source-state'].textContent,'Synthetic example');
  assert.equal(n['metric-candidates'].textContent,'6');assert.equal(n['metric-interviewers'].textContent,'3');
  assert.equal(n['metric-scores'].textContent,'12');assert.equal(n['metric-df'].textContent,'4');
  assert.equal(n['hero-main'].textContent,'1 of 3');assert.equal(n.csv.disabled,false);assert.equal(n['empty-wrap'].hidden,true);
});
test('clear, sample restore, manual invalid state and no stale export',async()=>{
  const {nodes:n}=setup();
  await n.clear.click();assert.equal(n['empty-wrap'].hidden,false);assert.equal(n.csv.disabled,true);
  await n['empty-example'].click();assert.equal(n.csv.disabled,false);
  n.data.value='bad data';await n.data.fire('input');assert.equal(n.csv.disabled,true);assert.equal(n['err-summary'].hidden,false);
  n.data.value=PSA.EXAMPLE_TEXT;await n.data.fire('input');assert.equal(n.csv.disabled,false);assert.equal(n['source-state'].textContent,'Entered scores');
  n.n.value='999';await n.n.fire('input');assert.equal(n.csv.disabled,true);
});
test('local CSV import and appending scores preserves delimiter/header',async()=>{
  const {nodes:n}=setup();
  const t='candidate,interviewer,score\nA,X,5\nA,Y,6\nB,X,7\nB,Y,9\nC,X,4\nC,Y,8';
  n['upload-file'].files=[{size:t.length,text:async()=>t}];await n['upload-file'].fire('change');
  assert.equal(n['source-state'].textContent,'Imported file');assert.equal(n['metric-scores'].textContent,'6');
  n.addc.value='D';n.addi.value='Y';n.adds.value='5';await n.add.click();
  assert.ok(n.data.value.endsWith('D,Y,5\n'));assert.equal(n['metric-scores'].textContent,'7');
});
test('data replacement confirmation and theme toggle',async()=>{
  const {nodes:n,document,deny}=setup();
  n.data.value=PSA.EXAMPLE_TEXT+'\n';await n.data.fire('input');deny();await n.clear.click();assert.notEqual(n.data.value,'');
  await n.theme.click();assert.equal(document.documentElement.getAttribute('data-theme'),'light');
  await n.theme.click();assert.equal(document.documentElement.getAttribute('data-theme'),'dark');
});
