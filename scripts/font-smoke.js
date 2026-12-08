const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async ({app, getController, getProjector, snapshot, dataFile}) => {
  const pause = () => new Promise(resolve => setTimeout(resolve, 120));
  const timeout = setTimeout(() => app.exit(1), 20000);
  try {
    while (!snapshot().status.projectorReady || !snapshot().status.projectorPresented) await pause();
    const run = code => getController().webContents.executeJavaScript(code);
    const command = payload => run(`window.stage.command(${JSON.stringify(payload)})`);
    const size = () => getProjector().webContents.executeJavaScript("parseFloat(getComputedStyle(document.getElementById('projectorSubtitle')).fontSize)");
    const [first, second] = snapshot().data.cues.filter(cue => !cue.blackout && cue.subtitle && cue.chinese);
    const savedSize = () => JSON.parse(fs.readFileSync(dataFile)).cues.find(c => c.id === first.id).fontSizePercent;
    await command({type:'jump',id:first.id}); await command({type:'send'}); await pause();
    const original = await size();
    const edit = "document.getElementById('editButton').click(); document.getElementById('cueFontSize').value=75; document.getElementById('cueFontSize').dispatchEvent(new Event('input',{bubbles:true}));";
    await run(edit + "document.getElementById('cancelEditButton').click()");
    assert.equal(savedSize(),undefined);
    assert.equal(await size(),original);
    await run(edit + "document.getElementById('saveEditButton').click()");
    while (!await run("document.getElementById('saveEditButton').hidden") || !snapshot().status.projectorReady) await pause();
    assert.equal(savedSize(),75);
    assert.equal(await size(),original);
    await command({type:'send'}); await pause();
    assert.ok(Math.abs(await size()-original*.75)<1);
    await command({type:'jump',id:second.id}); await command({type:'send'}); await pause();
    assert.ok(Math.abs(await size()-original)<1);
    await command({type:'jump',id:first.id}); await pause();
    await run("document.getElementById('editButton').click()");
    assert.equal(await run("document.getElementById('cueFontSize').value"),'75');
    await new Promise(resolve => setTimeout(resolve, 700));
    const dir = process.env.STAGE_CUE_CAPTURE_DIR;
    if (dir) {
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(path.join(dir,'editor.png'),(await getController().webContents.capturePage()).toPNG());
    }
    await run("document.getElementById('resetFontSize').click()");
    assert.equal(await run("document.getElementById('cueFontSize').value"),'100');
    await run("document.getElementById('cancelEditButton').click()");
    assert.equal(savedSize(),75);
    clearTimeout(timeout);
    fs.rmSync(app.getPath('userData'),{recursive:true,force:true});
    console.log('PASS: per-card size, save, cancel, default reset, frozen live output and next-send font scaling');
    app.exit(0);
  } catch(error) {clearTimeout(timeout);console.error(error);app.exit(1);}
};
