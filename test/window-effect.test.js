'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
test('window effects play once per cue entry, not per output revision',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/renderer/projector.js'),'utf8');
 let starts=0,cancels=0;
 const animation=()=>({cancel(){cancels++;}});
 const context={windowEffect:{},positionWindow(){},effectKey:undefined,effectAnimations:[],goldDustLayer:null,dimmer:{style:{},animate:animation},sprinkleGoldDust(){},panes:[0,1].map(()=>({style:{},animate(){starts++;return animation();}}))};
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('function renderWindow('),source.indexOf('new ResizeObserver(positionWindow)')),context);
 const send=(id,effect,revision,extra={})=>context.renderWindow({state:{hidden:false},output:{revision,scene:{id:'scene-0',window:{}},cue:{id,effect,...extra}}},'bedroom.png');
 send(2,'window-open',1);assert.equal(starts,2);
 for(let revision=2;revision<8;revision++)send(2,'window-open',revision);
 assert.equal(starts,2);assert.equal(cancels,0);
 send(3,undefined,8);send(2,'window-open',9);assert.equal(starts,4);
 send(10,'window-close',10);assert.equal(starts,6);
 send(10,'window-close',11);assert.equal(starts,6);
 send(11,undefined,12,{blackout:true});assert.equal(context.windowEffect.hidden,true);assert.equal(context.effectAnimations.length,0);
 send(2,'window-open',13);assert.equal(starts,8);
 // Changing the effect on the same cue intentionally invalidates its animation.
 send(2,'window-close',14);assert.equal(starts,10);
});
