const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async ({app,getController,getProjector,snapshot}) => {
  const pause = () => new Promise(resolve => setTimeout(resolve,50));
  const timeout = setTimeout(()=>app.exit(1),30000 + snapshot().data.cues.length * 150);
  try {
    while (!snapshot().status.projectorReady || !snapshot().status.projectorPresented) await pause();
    const command = payload => getController().webContents.executeJavaScript(`window.stage.command(${JSON.stringify(payload)})`);
    const inspect = () => getProjector().webContents.executeJavaScript(`['projectorChinese','projectorSubtitle'].map(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return {text:e.textContent,width:e.clientWidth,scroll:e.scrollWidth,top:r.top,bottom:r.bottom,whiteSpace:getComputedStyle(e).whiteSpace};})`);
    for (const cue of snapshot().data.cues) {
      await command({type:'jump',id:cue.id}); await command({type:'send'}); await pause();
      const lines = await inspect();
      assert.deepEqual(lines.map(l=>l.text),cue.blackout?['','']:[cue.chinese,cue.subtitle].map(t=>(t||'').replace(/\s+/g,' ').trim()));
      for (const line of lines) {assert.equal(line.whiteSpace,'nowrap');assert.ok(line.scroll<=line.width+1,`Cue ${cue.id} overflow`);}
      if (!cue.blackout && lines.every(l=>l.text)) assert.ok(lines[0].bottom<=lines[1].top+1);
    }
    const room=snapshot().data.cues.filter(c=>c.scene==='scene-1');
    const dim=room.find(c=>c.backgroundBrightness===.3);
    const closed=room.find(c=>c.windowPhase==='closed');
    const opened=room.find(c=>c.windowPhase==='enter');
    const roomBlackout=room.find(c=>c.blackout);
    const arrival=snapshot().data.cues.find(c=>c.scene==='scene-2');
    for (const cue of [room[0],dim,closed,opened,roomBlackout,arrival,dim,room[0]]) {
      const id=cue.id, brightness=cue.backgroundBrightness ?? 1;
      await command({type:'jump',id});await command({type:'send'});
      await getProjector().webContents.executeJavaScript('document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())');
      assert.equal(await getProjector().webContents.executeJavaScript("getComputedStyle(document.getElementById('backgroundLayer')).filter"), `brightness(${brightness})`);
      assert.equal(await getProjector().webContents.executeJavaScript("getComputedStyle(document.getElementById('portalLayer')).opacity"), cue.effect==='portal' ? '1' : '0');
      assert.equal(await getProjector().webContents.executeJavaScript("getComputedStyle(document.getElementById('portalLayer')).backgroundColor"), 'rgba(0, 0, 0, 0)');
      if(cue===closed) await new Promise(resolve=>setTimeout(resolve,2900));
      if ([dim,closed].includes(cue) && process.env.STAGE_CUE_CAPTURE_DIR) {fs.mkdirSync(process.env.STAGE_CUE_CAPTURE_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.STAGE_CUE_CAPTURE_DIR,cue===closed ? 'white-portal.png' : 'dim-room.png'),(await getProjector().webContents.capturePage()).toPNG());}
    }
    const key = async name => {
      await getController().webContents.executeJavaScript(`document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(name)},bubbles:true}))`);
      await pause();
    };
    await command({type:'jump',id:1});await command({type:'send'});
    await key('ArrowDown');assert.equal(snapshot().state.selectedId,2);assert.equal(snapshot().output.cue.id,1);
    await key('ArrowDown');assert.equal(snapshot().state.selectedId,3);assert.equal(snapshot().output.cue.id,1);
    await key('ArrowRight');assert.equal(snapshot().state.selectedId,2);assert.equal(snapshot().output.cue.id,2);
    await key('ArrowUp');assert.equal(snapshot().state.selectedId,1);assert.equal(snapshot().output.cue.id,2);
    await key('ArrowLeft');assert.equal(snapshot().output.cue.id,1);
    await getController().webContents.executeJavaScript("document.getElementById('editButton').click()");
    await key('ArrowRight');assert.equal(snapshot().output.cue.id,1);
    await getController().webContents.executeJavaScript("document.getElementById('cancelEditButton').click()");
    const longest = snapshot().data.cues.filter(c=>!c.blackout).sort((a,b)=>(b.subtitle.length+b.chinese.length)-(a.subtitle.length+a.chinese.length))[0];
    await command({type:'jump',id:longest.id}); await command({type:'send'});
    for (const [w,h] of [[960,540],[1400,900]]) {
      getProjector().setSize(w,h); await new Promise(r=>setTimeout(r,200));
      for(const line of await inspect()) {assert.ok(line.scroll<=line.width+1);assert.ok(line.bottom<=h*.2+1);}
    }
    await command({type:'hide'}); await pause();assert.deepEqual((await inspect()).map(l=>l.text),['','']);
    await command({type:'hide'}); await pause();assert.ok((await inspect()).every(l=>l.text));
    await command({type:'jump',id:snapshot().data.cues.find(c=>!c.blackout && c.scene==='scene-1').id});await command({type:'send'});await new Promise(r=>setTimeout(r,500));
    getController().show();getController().focus();
    await new Promise(r=>setTimeout(r,1000));
    const previewState=()=>getController().webContents.executeJavaScript("({visible:!document.getElementById('livePreview').hidden,loaded:document.getElementById('livePreviewImage').naturalWidth>0,backgroundHidden:document.getElementById('scenePreview').hidden})");
    assert.deepEqual(await previewState(),{visible:true,loaded:true,backgroundHidden:true});
    await getController().webContents.executeJavaScript("document.getElementById('editButton').click()");
    assert.equal((await previewState()).visible,false);assert.equal((await previewState()).backgroundHidden,false);
    await getController().webContents.executeJavaScript("document.getElementById('cancelEditButton').click()");
    await new Promise(r=>setTimeout(r,500));
    const dir=process.env.STAGE_CUE_CAPTURE_DIR;
    if(dir){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'controller-preview.png'),(await getController().webContents.capturePage()).toPNG());fs.writeFileSync(path.join(dir,'bilingual.png'),(await getProjector().webContents.capturePage()).toPNG());}
    clearTimeout(timeout);fs.rmSync(app.getPath('userData'),{recursive:true,force:true});
    console.log('PASS: all cues bilingual, no wrapping/overflow, blackout, B, resize and longest dialogue');app.exit(0);
  }catch(error){clearTimeout(timeout);console.error(error);app.exit(1);}
};
