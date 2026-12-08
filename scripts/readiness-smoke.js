const assert = require('node:assert/strict');
module.exports = async ({app,getController,getProjector,snapshot}) => {
 const pause = () => new Promise(r=>setTimeout(r,50));
 const waitReady = async () => { const until=Date.now()+6000; while(!snapshot().status.projectorReady || !snapshot().status.projectorPresented) {if(Date.now()>until) throw Error('Readiness did not recover');await pause();} };
 const command = c => getController().webContents.executeJavaScript(`window.stage.command(${JSON.stringify(c)})`);
 try {
  await waitReady();
  for(let i=0;i<3;i++) {
   const s=snapshot();
   await command({type:'edit-save',baseFingerprint:s.fingerprint,data:s.data});
   await waitReady();await command({type:'send'});
  }
  const s=snapshot(), edited=JSON.parse(JSON.stringify(s.data));edited.cues[0].action+=' test';
  await command({type:'edit-save',baseFingerprint:s.fingerprint,data:edited});await waitReady();await command({type:'send'});
  getProjector().close();await pause();assert.equal(snapshot().status.projectorReady,false);
  await command({type:'open-projector'});await waitReady();await command({type:'send'});
  console.log('PASS: repeated unchanged saves, changed save, projector reopen remain ready');app.exit(0);
 } catch(e) {console.error(e);app.exit(1);}
};
