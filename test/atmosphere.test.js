'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createStageAtmosphere, findAtmosphereStars } = require('../src/renderer/atmosphere');
const show = require('../scripts/fixtures/effects-show');

test('twinkle finds dim isolated stars and rejects smooth bright sky and duplicate pixels from one star', () => {
  const width = 160, height = 90, data = new Uint8ClampedArray(width * height * 4);
  const pixel = (x, y, value) => { const at = (y * width + x) * 4; data.fill(value, at, at + 3); data[at + 3] = 255; };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixel(x, y, 35);
  // A downsampled star below the old absolute brightness threshold.
  pixel(32, 20, 105); pixel(33, 20, 90);
  pixel(115, 30, 180);
  for (let y = 7; y < 40; y++) for (let x = 55; x < 90; x++) pixel(x, y, 155);
  pixel(125, 75, 240); // The campfire/ground is outside the sky.
  const stars = findAtmosphereStars({ width, height, data });
  assert.ok(stars.some(star => Math.abs(star.x - .2) < .01 && Math.abs(star.y - 20 / height) < .01));
  assert.equal(stars.filter(star => Math.abs(star.x - .2) < .03).length, 1);
  assert.ok(stars.every(star => star.y < .51));
  assert.ok(!stars.some(star => star.x > .37 && star.x < .53 && star.y > .12 && star.y < .4), 'smooth nebula is not a point source');
});

function harness(t) {
  let now = 0, nextFrame = 0, clears = 0;
  const pending = new Map(), listeners = new Map();
  const motion = { matches: false, addEventListener(type, fn) { this.changed = fn; }, removeEventListener() {} };
  const context = new Proxy({
    clearRect() { clears++; },
    createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) })
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const canvas = { style: {}, getContext: () => context };
  const layer = { style: {}, dataset: {}, clientWidth: 1000, clientHeight: 600, querySelector: () => canvas };
  const doc = { hidden: false, createElement: () => ({ getContext: () => context }),
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) };
  const previous = new Map();
  const globals = { document: doc, performance: { now: () => now }, matchMedia: () => motion,
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: fn => { pending.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: id => pending.delete(id) };
  for (const [key, value] of Object.entries(globals)) { previous.set(key, global[key]); global[key] = value; }
  t.after(() => { for (const [key, value] of previous) { if (value === undefined) delete global[key]; else global[key] = value; } });
  const renderer = createStageAtmosphere(layer);
  const image = { naturalWidth: 1870, naturalHeight: 841 };
  const send = (id, overrides = {}) => {
    const source = show.cues.find(cue => cue.id === id);
    assert.ok(source, `Cue ${id} exists in the effects fixture`);
    const cue = { ...source, ...overrides };
    renderer.render({ data: show, state: { hidden: false }, output: { scene: show.scenes.find(scene => scene.id === cue.scene), cue } }, image);
  };
  const advance = milliseconds => {
    now += milliseconds;
    const callbacks = [...pending.values()]; pending.clear();
    callbacks.forEach(fn => fn(now));
  };
  return { renderer, layer, canvas, send, advance, pending, motion, doc, listeners, get clears() { return clears; } };
}

test('ambient effects survive output refreshes, follow the image crop, and stop on blackout or an unselected act', t => {
  const h = harness(t);
  h.send(168);
  assert.equal(h.layer.hidden, false);
  assert.equal(h.layer.dataset.effect, 'firelight');
  const running = [...h.pending.keys()];
  h.send(168); h.send(169);
  assert.deepEqual([...h.pending.keys()], running, 'ordinary cues and heartbeats keep the current motion running');
  assert.ok(parseFloat(h.canvas.style.left) < 0, 'cover crops the wider photograph symmetrically');
  assert.equal(parseFloat(h.canvas.style.top), 0);
  h.send(246); assert.equal(h.layer.hidden, true); assert.equal(h.pending.size, 0);
  h.send(104); assert.equal(h.layer.hidden, true); assert.equal(h.pending.size, 0);
  h.send(248); assert.equal(h.layer.dataset.effect, 'gull'); assert.equal(h.pending.size, 1);
});

test('noon glow plays once per chime entry, finishes cleanly, and never changes clock or scenery transforms', t => {
  const h = harness(t);
  const scene = show.scenes.find(scene => scene.id === 'scene-7');
  const bellId = scene.clock.anchors.find(anchor => anchor.minutes === 720).cueId;
  const dialogueId = show.cues[show.cues.findIndex(cue => cue.id === bellId) + 1].id;
  h.send(bellId); assert.equal(h.pending.size, 1);
  h.advance(3000); h.send(bellId); h.send(dialogueId);
  assert.equal(h.layer.dataset.effect, 'chime');
  h.advance(1300);
  assert.equal(h.pending.size, 0, 'a repeated chime snapshot cannot restart the 4.2 second light cue');
  h.send(dialogueId);
  assert.equal(h.pending.size, 0, 'the following dialogue holds noon without starting another chime');
  assert.equal(h.layer.style.transform, undefined); assert.equal(h.canvas.style.transform, undefined);
  h.send(bellId); assert.equal(h.pending.size, 1, 'returning to the chime deliberately replays it');
  h.send(399); assert.equal(h.pending.size, 0); assert.equal(h.layer.hidden, true);
});

test('monologue keeps its 50 percent brightness; reduced motion and hidden tabs do not run ambient loops', t => {
  const h = harness(t);
  h.send(156); assert.equal(h.layer.style.filter, 'brightness(0.5)'); assert.equal(h.pending.size, 0);
  h.send(295); assert.equal(h.layer.dataset.effect, 'stars'); assert.equal(h.pending.size, 1);
  h.doc.hidden = true; h.listeners.get('visibilitychange')(); assert.equal(h.pending.size, 0);
  h.doc.hidden = false; h.listeners.get('visibilitychange')(); assert.equal(h.pending.size, 1);
  h.motion.matches = true; h.motion.changed(); assert.equal(h.pending.size, 0);
  h.send(248); assert.equal(h.pending.size, 0);
  h.motion.matches = false; h.motion.changed(); assert.equal(h.pending.size, 1);
  h.renderer.destroy(); assert.equal(h.pending.size, 0); assert.equal(h.layer.hidden, true);
});
