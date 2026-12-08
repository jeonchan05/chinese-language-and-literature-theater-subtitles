const assert=require('node:assert/strict');
const fs=require('node:fs');
module.exports=async({app,getController,getProjector,snapshot})=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const timeout=setTimeout(()=>app.exit(1),25000);
 try {
  while(!snapshot().status.projectorReady) await pause(50);
  const cues=snapshot().data.cues;
  const closedCue=cues.find(c=>c.scene==='scene-1' && c.windowPhase==='closed');
  const openingCue=cues.find(c=>c.scene==='scene-1' && c.windowPhase==='enter');
  const blackoutCue=cues.find(c=>c.scene==='scene-1' && c.blackout);
  const arrivalCue=cues.find(c=>c.scene==='scene-2');
  const command=c=>getController().webContents.executeJavaScript(`window.stage.command(${JSON.stringify(c)})`);
  const send=async id=>{await command({type:'jump',id});await command({type:'send'});await pause(100);};
  const phase=()=>getProjector().webContents.executeJavaScript("document.getElementById('goldenPortal').dataset.phase");
  const capture=async name=>{fs.mkdirSync('/tmp/stage-portal-qa',{recursive:true});fs.writeFileSync(`/tmp/stage-portal-qa/${name}.png`,(await getProjector().webContents.capturePage()).toPNG());};
  const glassAlpha=await getProjector().webContents.executeJavaScript(`(()=>{const i=backgroundImages.get(portalFrameUrl),c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(c.width*.3,c.height*.25,1,1).data[3]})()`);
  assert.ok(glassAlpha<30,'Glass must show the destination, not a baked checkerboard');
  await send(closedCue.id);await pause(2900);assert.equal(await phase(),'closed');await capture('closed');
  await send(openingCue.id);await pause(700);assert.equal(await phase(),'opening');await capture('opening');
  await pause(2000);assert.equal(await phase(),'pulling');await capture('pulling');
  await pause(2000);assert.equal(await phase(),'open');await capture('open');
  assert.equal(await getProjector().webContents.executeJavaScript("document.getElementById('projectorSubtitle').textContent"),openingCue.subtitle);
  const outsideAlpha=await getProjector().webContents.executeJavaScript(`(()=>{const c=document.getElementById('goldenPortal');return c.getContext('2d').getImageData(c.width*.05,c.height*.05,1,1).data[3]})()`);
  assert.equal(outsideAlpha,0,'Open window must not replace the room with a full-screen destination');
  await getProjector().webContents.executeJavaScript(`(()=>{const c=document.getElementById('goldenPortal'),x=c.getContext('2d'),original=x.clearRect.bind(x);window.idleDraws=0;x.clearRect=(...args)=>{window.idleDraws++;return original(...args)};})()`);
  await pause(300);
  assert.ok(await getProjector().webContents.executeJavaScript('window.idleDraws>0'),'Open vortex must keep rotating');
  getProjector().setSize(1100,720);await pause(300);
  assert.ok(await getProjector().webContents.executeJavaScript('window.idleDraws>0'),'Resize must repaint the settled effect');

  await send(blackoutCue.id);assert.equal(await phase(),undefined);
  assert.equal(await getProjector().webContents.executeJavaScript("document.getElementById('backgroundLayer').style.transform"),'');
  assert.equal(await getProjector().webContents.executeJavaScript("document.getElementById('backgroundLayer').children.length"),0);await capture('blackout');
  await send(openingCue.id);await pause(500);await send(closedCue.id);assert.equal(await phase(),'closed');
  await send(arrivalCue.id);assert.equal(await phase(),undefined);
  clearTimeout(timeout);console.log('PASS: closed → hinged open → pull → open window hold → manual blackout; subtitles, blackout, reverse navigation, cleanup');fs.rmSync(app.getPath('userData'),{recursive:true,force:true});app.exit(0);
 }catch(e){console.error(e);clearTimeout(timeout);app.exit(1);}
};
