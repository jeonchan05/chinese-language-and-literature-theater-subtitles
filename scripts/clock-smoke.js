'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async ({ app, getController, getProjector, snapshot }) => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const timer = setTimeout(() => app.exit(1), 30000);
  try {
    while (!snapshot().status.projectorReady) await pause(50);
    getProjector().webContents.setBackgroundThrottling(false);
    getProjector().showInactive();
    const run = code => getProjector().webContents.executeJavaScript(code);
    const command = payload => getController().webContents.executeJavaScript(`window.stage.command(${JSON.stringify(payload)})`);
    const send = async id => { await command({ type: 'jump', id }); await command({ type: 'send' }); await pause(80); };
    const capture = async name => {
      const dir = process.env.STAGE_CUE_ARTIFACTS;
      if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${name}.png`), (await getProjector().webContents.capturePage()).toPNG()); }
    };
    await send(58);
    assert.equal(await run("document.getElementById('towerClockLayer').hidden"), false);
    assert.equal(await run("document.getElementById('towerHourHand').style.transform"), 'rotate(295deg)');
    await capture('clock-950am');
    await send(67);
    assert.equal(await run("document.getElementById('towerMinuteHand').style.transform"), 'rotate(3600deg)');
    await capture('clock-10am');
    await send(68);
    const handTurns = await run(`(() => {
      const animation = document.getElementById('towerMinuteHand').getAnimations()[0];
      return animation?.effect.getKeyframes().map(frame => Number.parseFloat(frame.transform.slice(7)));
    })()`);
    assert.ok(handTurns?.length === 2 && handTurns[1] > handTurns[0], 'Sequential playback must animate the hand forward');
    await command({type:'hide'}); await pause(80);
    assert.equal(await run("document.getElementById('towerClockLayer').hidden"), false);
    assert.equal(await run("document.getElementById('towerMinuteHand').getAnimations().length"), 1);
    await send(104); await capture('clock-11am');
    assert.equal(await run("document.getElementById('festivalEffect').hidden"), false);
    assert.equal(await run("document.querySelector('#festivalEffect .beach-time-number').textContent"), '49');
    assert.equal(await run("document.getElementById('towerHourHand').style.transform"), 'rotate(330deg)');
    await send(153);
    assert.equal(await run("document.getElementById('towerMinuteHand').getAnimations().length"), 0);
    assert.equal(await run("document.getElementById('towerHourHand').style.transform"), 'rotate(540deg)');
    await send(154);
    assert.equal(await run("document.getElementById('festivalEffect').hidden"), true);
    assert.equal(await run("document.getElementById('towerClockLayer').hidden"), true);
    await send(156); await capture('clock-6pm');
    assert.equal(await run("document.getElementById('towerHourHand').style.transform"), 'rotate(540deg)');
    // Cover cropping must preserve the image-space center after resize.
    getProjector().setSize(1000, 800); await pause(120);
    assert.ok(await run(`(() => {
      const face=document.getElementById('towerClock').getBoundingClientRect();
      const b=document.getElementById('backgroundLayer').getBoundingClientRect();
      const image=document.querySelector('#backgroundLayer img');
      const s=Math.max(b.width/image.naturalWidth,b.height/image.naturalHeight);
      return Math.abs(face.x+face.width/2-(b.x+(b.width-image.naturalWidth*s)/2+image.naturalWidth*s*938/1880)) < 1;
    })()`));
    await send(168);
    assert.equal(await run("document.getElementById('towerClockLayer').hidden"), true);
    const sceneSixCues = snapshot().data.cues.filter(cue => cue.scene === 'scene-6' && !cue.blackout);
    for (const cue of sceneSixCues.slice(0, 5)) {
      await send(cue.id);
      assert.equal(await run("document.getElementById('festivalEffect').hidden"), false);
      assert.equal(await run("document.querySelector('#festivalEffect .beach-time-number').textContent"), '17');
    }
    await capture('campfire-17-hours');
    await send(sceneSixCues[5].id);
    assert.equal(await run("document.getElementById('festivalEffect').hidden"), true);
    await send(sceneSixCues.at(-1).id);
    assert.equal(await run("document.getElementById('festivalEffect').hidden"), true);
    await send(104);
    assert.equal(await run("document.querySelector('#festivalEffect .beach-time-number').textContent"), '49');
    assert.equal(await run("document.getElementById('festivalEffect').classList.contains('campfire-time-effect')"), false);
    clearTimeout(timer); console.log('PASS: script clock anchors, continuous hands, hide, jump, blackout, scene reset, cover resize'); app.exit(0);
  } catch (error) { clearTimeout(timer); console.error(error); app.exit(1); }
};
