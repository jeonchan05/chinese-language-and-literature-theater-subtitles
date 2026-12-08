const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async ({app, getController, getProjector, snapshot}) => {
 const pause = () => new Promise(resolve => setTimeout(resolve, 100));
 const timeout = setTimeout(() => app.exit(1), 15000);
 try {
  while (!snapshot().status.projectorReady || !snapshot().status.projectorPresented) await pause();
  const command = payload => getController().webContents.executeJavaScript(`window.stage.command(${JSON.stringify(payload)})`);
  const output = () => getProjector().webContents.executeJavaScript(`({text:document.getElementById('projectorSubtitle').textContent, images:document.getElementById('backgroundLayer').childElementCount})`);
  const blackouts = snapshot().data.cues.filter(c => c.blackout);
  const cues=snapshot().data.cues;
  const visibleCue=cues.find(c=>!c.blackout && c.subtitle);
  assert.ok(blackouts.length>0);
  for (const cue of blackouts) {
   await command({type:'jump',id:visibleCue.id}); await command({type:'send'}); await pause();
   assert.equal((await output()).images,1);
   await command({type:'jump',id:cue.id}); await command({type:'send'}); await pause();
   assert.deepEqual(await output(),{text:'',images:0});
   await command({type:'hide'}); await pause();
   assert.deepEqual(await output(),{text:'',images:0});
  }
  const sceneEnd=blackouts.find(c=>cues.indexOf(c)>0 && cues.indexOf(c)<cues.length-1);
  const beforeEnd=cues[cues.indexOf(sceneEnd)-1],nextScene=cues[cues.indexOf(sceneEnd)+1];
  await command({type:'jump',id:beforeEnd.id}); await command({type:'send'});
  await command({type:'advance'}); assert.equal(snapshot().output.cue.blackout,true);
  await command({type:'advance'}); await pause(); assert.equal(snapshot().output.cue.id,nextScene.id); assert.equal((await output()).images,1);
  clearTimeout(timeout);fs.rmSync(app.getPath('userData'),{recursive:true,force:true});
  console.log('PASS: all blackout cues suppress subtitles and images; B cannot reveal them; Space restores next scene.');app.exit(0);
 } catch(error) {clearTimeout(timeout);console.error(error);app.exit(1);}
};
