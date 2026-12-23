// Run with node --test tests/reading-place.test.cjs. Exercise the actual reader
// with deterministic pagination and a manual clock, without loading book data.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const html = require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
function source(start,end) {
  const a=html.indexOf(start), b=html.indexOf(end,a);
  assert.ok(a>=0 && b>a);
  return html.slice(a,b);
}
function reader() {
  const elements={}, timers=new Set();
  const $=id=>elements[id]??={classList:{toggle(){},add(){},remove(){}},addEventListener(k,f){this[k]=f;}};
  const c=vm.createContext({$, S:{progress:{}},curBook:'test',cur:0,view:'read',spread:false,
    pageStart:[-1,0,10,20,30,40,50,60],pageEnd:[-1,9,19,29,39,49,59,69],
    pageEls:Array.from({length:8},(_,i)=>$(i)),document:{hidden:false},SR:{},
    closePop(){},hideSelBtn(){},endSearch(){},saveLocal(){},scheduleState(){},pctAt:(_,r)=>r/70,
    clamp:(i,a,b)=>Math.max(a,Math.min(i,b)),setTimeout(fn,ms){assert.equal(ms,6000);timers.add(fn);return fn},clearTimeout(fn){timers.delete(fn)}});
  const run=s=>vm.runInContext(s,c);
  run(source('function setProgress(','function notesOf(')+source('function pageForBlock(','function relayout(')+
    source('function show(idx,','function updateUI()')+'function updateUI(){updatePlace()}');
  return {c,run,$,tick(){for(const f of [...timers]){timers.delete(f);f()}},pos:()=>c.S.progress.test.a};
}
test('back, chapter jumps and repeated turns retain the original place',()=>{
  const {run,$,pos,tick}=reader();
  run('show(4); prev(); prev(); show(7); prev()'); tick();
  assert.equal(pos(),30); assert.equal($('#place-actions').hidden,false);
  $('#place-back').click(); assert.equal(run('cur'),4); assert.equal($('#place-actions').hidden,true);
  run('next(); next()'); tick(); assert.equal(pos(),30);
  $('#place-here').click(); assert.equal(pos(),50); assert.equal($('#place-actions').hidden,true);
});
test('normal turn advances after dwell, direct jumps and hidden pages do not',()=>{
  const {run,tick,pos,c}=reader();
  run('show(1); next()');assert.equal(pos(),0);tick();assert.equal(pos(),10);
  run('show(3)');tick();assert.equal(pos(),10);
  run('show(2); next()');c.document.hidden=true;tick();assert.equal(pos(),10);
  run('show(2); next()');c.curBook='other';tick();assert.equal(c.S.progress.other,undefined);
});
test('return follows a block after resizing and remembers a split paragraph',()=>{
  const {run,$,c,pos}=reader();
  run('show(4); show(1)'); c.pageStart=[-1,0,5,10,15,20,25,30];c.spread=true;
  $('#place-back').click();assert.equal(c.cur,6);assert.equal(pos(),30);
  c.spread=false;c.pageStart=[-1,0,10,10,10,20,30,40];
  run('show(3)');$('#place-here').click();run('show(1)');
  $('#place-back').click();assert.equal(c.cur,3);
});
