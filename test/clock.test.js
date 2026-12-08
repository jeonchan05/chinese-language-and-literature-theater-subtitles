const { test } = require('node:test');
const assert = require('node:assert/strict');
const { towerClockMinutes, towerClockDuration } = require('../src/renderer/clock');
const { transition } = require('../src/core');
const data = require('../scripts/fixtures/effects-show');
const at = (id, cue) => towerClockMinutes(data.scenes.find(s => s.id === id).clock, data.cues.filter(c => c.scene === id), cue);
test('clock holds exact anchor times across scenes', () => {
  assert.equal(at('scene-2', 58), 590);
  assert.ok(at('scene-2', 65) > 590 && at('scene-2', 65) < 600);
  assert.equal(at('scene-2', 67), 600);
  assert.equal(at('scene-2', 101), 660);
  assert.equal(at('scene-3', 104), 660);
  assert.equal(at('scene-3', 153), 1080);
  assert.equal(at('scene-3-1', 156), 1080);
  assert.equal(at('scene-3-1', 165), 1080);
});
test('clock advances monotonically between anchors', () => {
  assert.ok(at('scene-3', 129) > 660 && at('scene-3', 129) < 1080);
  for (const id of ['scene-2', 'scene-3']) {
    const cues = data.cues.filter(c => c.scene === id && !c.blackout);
    const times = cues.map(c => at(id, c.id));
    assert.ok(times.every((t, i) => !i || t >= times[i - 1]));
  }
  // 7 story hours require seven minute-hand turns, never the shortest angular path.
  assert.equal((at('scene-3', 153) - at('scene-3', 104)) * 6, 2520);
});

test('fast cue advances cannot accelerate the minute hand beyond one turn in 100 seconds', () => {
  for (const delta of [1, 6.4, 60, 180]) {
    const duration = towerClockDuration(600, 600 + delta);
    assert.ok(duration >= 10000);
    assert.ok(delta * 6 / (duration / 1000) <= 3.6 + 1e-9);
  }
});

test('scene 7 starts at 11am and reaches noon at the farewell chime', () => {
  const cues = data.cues.filter(c => c.scene === 'scene-7' && !c.blackout);
  assert.equal(at('scene-7', cues[0].id), 660);
  assert.equal(at('scene-7', 354), 660);
  assert.ok(at('scene-7', 379) > 660 && at('scene-7', 379) < 720);
  assert.equal(at('scene-7', 381), 720);
  const times = cues.map(c => at('scene-7', c.id));
  assert.ok(times.every((t, i) => t >= 660 && t <= 720 && (!i || t >= times[i - 1])));
  assert.ok(cues.slice(cues.findIndex(c => c.id === 381)).every(c => at('scene-7', c.id) === 720));
});

test('bell pages require a separate advance before dialogue and hold the exact hour on both pages', () => {
  for (const [sceneId, minutes] of [['scene-2', 600], ['scene-7', 660], ['scene-7', 720]]) {
    const scene = data.scenes.find(scene => scene.id === sceneId);
    const anchor = scene.clock.anchors.find(anchor => anchor.minutes === minutes);
    const index = data.cues.findIndex(cue => cue.id === anchor.cueId);
    const previous = data.cues[index - 1], bell = data.cues[index], dialogue = data.cues[index + 1];
    assert.equal(bell.backgroundOnly, true);
    assert.ok(!bell.blackout && !bell.effect);
    for (const field of ['subtitle', 'chinese', 'pronunciation']) assert.equal(bell[field], '');
    assert.equal(dialogue.scene, sceneId);
    assert.ok(dialogue.subtitle && dialogue.chinese);
    assert.equal(at(sceneId, bell.id), minutes);
    assert.equal(at(sceneId, dialogue.id), minutes);
    for (const command of [{ type: 'advance' }, { type: 'step', delta: 1 }]) {
      let state = { selectedId: previous.id, liveId: previous.id, hidden: false };
      state = transition(data, state, command);
      assert.equal(state.liveId, bell.id);
      assert.equal(state.hidden, false);
      state = transition(data, state, command);
      assert.equal(state.liveId, dialogue.id);
    }
  }
});

test('act 7 bell, following dialogue and window cues hold both rendered hands at noon without animation', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const running = new Set();
  const hand = () => ({ style: {}, animate() {
    const animation = { cancel() { running.delete(animation); } };
    running.add(animation); return animation;
  } });
  const hour = hand(), minute = hand();
  const elements = {
    towerClockLayer: { style: {} }, towerClock: { style: {} },
    towerHourHand: hour, towerMinuteHand: minute,
    backgroundLayer: { clientWidth: 1920, clientHeight: 864 }
  };
  let now = 0;
  const context = {
    window: {}, document: { getElementById: id => elements[id] },
    performance: { now: () => now }, ResizeObserver: class { observe() {} }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/renderer/clock.js'), 'utf8'), context);
  const scene = data.scenes.find(s => s.id === 'scene-7');
  const image = { naturalWidth: 1916, naturalHeight: 821 };
  for (const cue of data.cues.filter(c => c.scene === scene.id && !c.blackout)) {
    now += 50;
    context.window.renderTowerClock({ data, output: { scene, cue } }, image);
    if (at(scene.id, cue.id) === 720) {
      assert.equal(hour.style.transform, 'rotate(360deg)');
      assert.equal(minute.style.transform, 'rotate(4320deg)');
      assert.equal(running.size, 0);
    }
  }
});
