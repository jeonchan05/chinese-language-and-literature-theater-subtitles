const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async ({app,getController,getProjector,snapshot}) => {
 const pause = ms=>new Promise(r=>setTimeout(r,ms));
 const timer=setTimeout(()=>app.exit(1),30000);
 try {
  while(!snapshot().status.projectorReady) await pause(50);
  const cues=snapshot().data.cues;
  const openingCue=cues.find(c=>c.effect==='window-open');
  const closingCue=cues.find(c=>c.effect==='window-close');
  const blackoutCue=cues[cues.indexOf(closingCue)+1];
  const roomCue=cues.find(c=>c.scene==='scene-1');
  const run=s=>getProjector().webContents.executeJavaScript(s);
  const send=async id=>{await getController().webContents.executeJavaScript(`window.stage.command({type:'jump',id:${id}}).then(()=>window.stage.command({type:'send'}))`);await pause(100);};
  const capture=async name=>{fs.mkdirSync('/tmp/stage-window-qa',{recursive:true});fs.writeFileSync(`/tmp/stage-window-qa/${name}.png`,(await getProjector().webContents.capturePage()).toPNG());};
  await send(openingCue.id);
  assert.equal(await run("document.querySelectorAll('#goldDust i').length"),56);
  await run("document.getAnimations().forEach(a=>{a.pause();a.currentTime=0});document.getElementById('sceneDimmer').getAnimations().forEach(a=>a.cancel());document.getElementById('sceneDimmer').style.opacity='0'");
  assert.ok(await run("[...document.querySelectorAll('.window-pane')].every(p=>{const i=p.querySelector('img').getBoundingClientRect(),b=p.getBoundingClientRect();return i.left<b.left && i.right>b.right && i.top<b.top && i.bottom>b.bottom})"), 'Transparent artwork margins must be outside the sash bounds');
  await capture('fitted-closed');
  await run('document.getAnimations().forEach(a=>a.play())');
  const first=await run("getComputedStyle(document.querySelector('.right-pane')).transform");
  await pause(200);
  const offsets = await run("[...document.querySelectorAll('.window-pane')].map(p=>new DOMMatrix(getComputedStyle(p).transform).m13)");
  assert.ok(offsets[0]<0 && offsets[1]>0, 'Both free edges must rotate away from the viewer toward outdoors');
  assert.notEqual(await run("getComputedStyle(document.querySelector('.right-pane')).transform"),first);
  await capture('opening');
  await run('document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())');await pause(100);await capture('open');
  assert.ok(await run("[...document.querySelectorAll('.window-pane')].every(p=>Math.abs(new DOMMatrix(getComputedStyle(p).transform).m11) < .001 && new DOMMatrix(getComputedStyle(p).transform).m41 === 0)"), 'Both sashes swing outward to 90 degrees without sliding');
  await send(closingCue.id);
  assert.equal(await run("document.getElementById('goldDust')"),null);
  await run('document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())');await pause(100);
  assert.equal(await run("getComputedStyle(document.getElementById('sceneDimmer')).opacity"),'1');
  await capture('closed');
  const frame = await getProjector().webContents.capturePage();
  const {width,height} = frame.getSize(), pixels = frame.toBitmap();
  for (let y=Math.floor(height*.3); y<height*.8; y++) {
   for (let x=Math.floor(width*.2); x<width*.8; x++) {
    const i=(y*width+x)*4;
    assert.equal(pixels[i]+pixels[i+1]+pixels[i+2],0,'Closing must leave every backdrop pixel black, including window sashes');
   }
  }
  await send(blackoutCue.id);
  assert.equal(await run("document.getElementById('backgroundLayer').children.length"),0);
  await send(openingCue.id);
  assert.ok(await run('document.getAnimations().some(a=>a.playState==="running")'));
  await send(roomCue.id);
  assert.equal(await run("document.getElementById('windowEffect').hidden"),true);
  assert.equal(await run("getComputedStyle(document.getElementById('sceneDimmer')).opacity"),'0');
  await capture('common-room');
  clearTimeout(timer);console.log('PASS: timed opening, closing fade, blackout, replay and scene reset');app.exit(0);
 }catch(e){clearTimeout(timer);console.error(e);app.exit(1);}
};
