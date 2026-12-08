'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { loadShow, transition } = require('../src/core');

test('act 7 farewell shows the closed window; one advance opens it before blackout and act 8', () => {
  const data = require('../scripts/fixtures/effects-show');
  let state = { selectedId: 397, liveId: 397, hidden: false };
  const current = () => data.cues.find(cue => cue.id === state.liveId);
  assert.equal(current().windowPhase, 'closed');
  assert.match(current().subtitle, /안녕히 가세요/);
  state = transition(data, state, { type: 'advance' });
  assert.equal(state.liveId, 398);
  assert.equal(current().windowPhase, 'enter');
  assert.equal(current().portalDestinationScene, 'scene-8');
  for (const field of ['chinese', 'subtitle', 'pronunciation']) assert.equal(current()[field], '');
  state = transition(data, state, { type: 'advance' });
  assert.equal(current().blackout, true);
  state = transition(data, state, { type: 'advance' });
  assert.equal(current().scene, 'scene-8');
  assert.equal(current().backgroundOnly, true);
});

test('portal target validation rejects nonexistent scenes and targets on ordinary cues', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-portal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'bg.svg'), '<svg/>');
  const show = {
    title: 'portal', scenes: [{ id: 'room', name: 'room', background: 'bg.svg' }],
    cues: [{ id: 1, scene: 'room', actor: '', chinese: '', subtitle: '', pronunciation: '', action: '', effect: 'portal', portalDestinationScene: 'room' }]
  };
  const file = path.join(dir, 'cues.json');
  const write = () => fs.writeFileSync(file, JSON.stringify(show));
  write(); assert.doesNotThrow(() => loadShow(file));
  show.cues[0].portalDestinationScene = 'missing'; write();
  assert.throws(() => loadShow(file), /창문 이동 대상/);
  show.cues[0].portalDestinationScene = 'room'; delete show.cues[0].effect; write();
  assert.throws(() => loadShow(file), /창문 이동 대상/);
});

test('portal keeps a phase running, but switches destination between acts and cleans up on blackout', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/renderer/projector.js'), 'utf8');
  const portal = { style: {} }, canvas = {}, backdrop = {}, frame = {}, plaza = {}, room = {};
  const starts = []; let stops = 0;
  const context = {
    portalKey: null, stopPortal: null, backgroundLayer: backdrop, portalFrameUrl: 'frame',
    backgroundImages: new Map([['frame', frame], ['plaza', plaza], ['room', room]]),
    document: { getElementById: id => id === 'portalLayer' ? portal : canvas },
    startWindowLight(target, image, options) { starts.push({ target, image, ...options }); return () => { stops++; }; }
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('function renderPortal('), source.indexOf('function render(snapshot)')), context);
  const scenes = [{ id: 'scene-2', backgroundUrl: 'plaza' }, { id: 'scene-8', backgroundUrl: 'room' }];
  const send = (scene, cue) => context.renderPortal({ data: { scenes }, output: { scene: { id: scene, ...(scene === 'scene-7' ? { clock: {} } : {}) }, cue } });
  const outbound = { effect: 'portal', windowPhase: 'closed', portalDestinationScene: 'scene-2' };
  const inbound = { effect: 'portal', windowPhase: 'closed', portalDestinationScene: 'scene-8' };
  send('scene-1', outbound); send('scene-1', outbound);
  assert.equal(starts.length, 1); assert.equal(starts[0].destination, plaza);
  assert.equal(starts[0].backdrop, backdrop, 'Act 1 keeps its original background pull-in');
  send('scene-7', inbound);
  assert.equal(stops, 1); assert.equal(starts.at(-1).destination, room);
  assert.equal(starts.at(-1).opening, false);
  assert.equal(starts.at(-1).backdrop, null, 'The clock tower stays stationary behind the closed window');
  send('scene-7', { ...inbound, windowPhase: 'enter' });
  assert.equal(starts.at(-1).opening, true); assert.equal(starts.at(-1).destination, room);
  assert.equal(starts.at(-1).backdrop, null, 'Opening the window cannot scale the clock face away from its hands');
  send('scene-7', inbound);
  assert.equal(starts.at(-1).opening, false);
  send('scene-7', { blackout: true });
  assert.equal(stops, 4); assert.equal(context.stopPortal, null); assert.equal(portal.style.opacity, '0');
});
