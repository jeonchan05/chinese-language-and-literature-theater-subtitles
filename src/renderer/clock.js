'use strict';
// Story minutes are unwrapped: the minute hand must complete every full hour.
function towerClockMinutes(clock, cues, cueId) {
  const anchors = clock.anchors;
  const index = cues.findIndex(cue => cue.id === cueId);
  const position = anchor => cues.findIndex(cue => cue.id === anchor.cueId);
  if (index <= position(anchors[0])) return anchors[0].minutes;
  for (let i = 1; i < anchors.length; i++) {
    if (index <= position(anchors[i])) {
      const start = anchors[i - 1], end = anchors[i];
      const progress = (index - position(start)) / (position(end) - position(start));
      return start.minutes + (end.minutes - start.minutes) * progress;
    }
  }
  return anchors.at(-1).minutes;
}
// Cap the visible speed even when quick cue advances accumulate story minutes.
function towerClockDuration(from, to) {
  return Math.max(12000, Math.abs(to - from) * 2000) / 1.2;
}
if (typeof module !== 'undefined') module.exports = { towerClockMinutes, towerClockDuration };

if (typeof document !== 'undefined') {
  const layer = document.getElementById('towerClockLayer');
  const face = document.getElementById('towerClock');
  const hour = document.getElementById('towerHourHand');
  const minute = document.getElementById('towerMinuteHand');
  let active = null;
  let animations = [];
  let motion = null;
  const rotation = (minutes, factor) => `rotate(${minutes * factor}deg)`;
  function position() {
    if (!active) return;
    const { clock, image, fit } = active;
    const bounds = document.getElementById('backgroundLayer');
    const width = bounds.clientWidth, height = bounds.clientHeight;
    const scale = (fit === 'contain' ? Math.min : Math.max)(width / image.naturalWidth, height / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    Object.assign(face.style, {
      left: `${(width - w) / 2 + (clock.x - clock.radiusX) * w}px`,
      top: `${(height - h) / 2 + (clock.y - clock.radiusY) * h}px`,
      width: `${clock.radiusX * 2 * w}px`, height: `${clock.radiusY * 2 * h}px`
    });
  }
  function stop() {
    animations.forEach(animation => animation.cancel());
    animations = [];
    motion = null;
  }
  window.renderTowerClock = (snapshot, image) => {
    const scene = snapshot.output?.scene, cue = snapshot.output?.cue;
    const clock = scene?.clock;
    layer.hidden = !clock || !image || Boolean(cue?.blackout);
    if (layer.hidden) { stop(); active = null; return; }
    layer.style.filter = `brightness(${cue.backgroundBrightness ?? 1})`;
    const cues = snapshot.data.cues.filter(c => c.scene === scene.id);
    const index = cues.findIndex(c => c.id === cue.id);
    const target = towerClockMinutes(clock, cues, cue.id);
    const previous = active;
    active = { clock, image, fit: scene.backgroundFit || 'cover', sceneId: scene.id, cueId: cue.id, index };
    position();
    // Selecting/editing/hiding subtitles must not restart the running hands.
    if (previous?.sceneId === scene.id && previous.cueId === cue.id && motion?.to === target) return;
    const now = performance.now();
    const from = motion ? motion.from + (motion.to - motion.from) * Math.min(1, (now - motion.start) / motion.duration) : target;
    const sequential = previous?.sceneId === scene.id && index === previous.index + 1;
    stop();
    // Jumps, rewind, reopening, and scene changes show the correct story time immediately.
    const exactAnchor = clock.anchors.some(anchor => anchor.cueId === cue.id);
    const duration = sequential && !exactAnchor && target !== from ? towerClockDuration(from, target) : 0;
    motion = { from: duration ? from : target, to: target, start: now, duration: duration || 1 };
    for (const [hand, factor] of [[hour, .5], [minute, 6]]) {
      hand.style.transform = rotation(target, factor);
      if (duration) animations.push(hand.animate([
        { transform: rotation(from, factor) }, { transform: rotation(target, factor) }
      ], { duration, easing: 'linear', fill: 'forwards' }));
    }
  };
  new ResizeObserver(position).observe(document.getElementById('backgroundLayer'));
}
