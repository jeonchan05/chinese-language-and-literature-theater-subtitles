'use strict';

// Find isolated bright points in the actual sky, rather than thresholding
// guessed positions. Downsampled stars can be dimmer than the surrounding nebula.
function findAtmosphereStars({ width, height, data }) {
  const light = (x, y) => {
    const at = (y * width + x) * 4;
    return Math.min(data[at], data[at + 1], data[at + 2]);
  };
  const candidates = [];
  for (let y = Math.max(4, Math.ceil(height * .045)); y < Math.min(height - 4, height * .51); y++) {
    for (let x = Math.max(4, Math.ceil(width * .07)); x < Math.min(width - 4, width * .94); x++) {
      const value = light(x, y);
      if (value < 65) continue;
      const surrounding = (light(x - 4, y) + light(x + 4, y) + light(x, y - 4) + light(x, y + 4)) / 4;
      const contrast = value - surrounding;
      if (contrast > 22) candidates.push({ x: x / width, y: y / height, score: contrast + value * .25 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const stars = [];
  for (const candidate of candidates) {
    if (stars.every(star => Math.hypot((star.x - candidate.x) * 2, star.y - candidate.y) > .09)) stars.push(candidate);
    if (stars.length === 14) break;
  }
  return stars;
}

// These overlays use photograph coordinates, so they follow cover/contain crops
// without moving the scenery or the clock's separate hands.
function createStageAtmosphere(layer) {
  const canvas = layer.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const supported = new Set(['clouds', 'water', 'dim', 'firelight', 'gull', 'stars', 'chime']);
  const cache = new WeakMap();
  let active = null, frame = null, lastPaint = -Infinity, started = 0;
  let cueKey = null, chimeStarted = null;
  const clamp = value => Math.max(0, Math.min(1, value));
  const fraction = value => value - Math.floor(value);
  const noise = seed => fraction(Math.sin(seed * 127.1 + 311.7) * 43758.5453);

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }

  function position() {
    if (!active) return;
    const { image, scene } = active;
    const scale = (scene.backgroundFit === 'contain' ? Math.min : Math.max)(
      layer.clientWidth / image.naturalWidth, layer.clientHeight / image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    Object.assign(canvas.style, {
      width: `${width}px`, height: `${height}px`,
      left: `${(layer.clientWidth - width) / 2}px`, top: `${(layer.clientHeight - height) / 2}px`
    });
  }

  function photograph(image) {
    if (cache.has(image)) return cache.get(image);
    const source = document.createElement('canvas');
    source.width = 768;
    source.height = Math.round(source.width * image.naturalHeight / image.naturalWidth);
    const context = source.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, source.width, source.height);
    const pixels = context.getImageData(0, 0, source.width, source.height);
    const result = { source, pixels, masks: new Map(), stars: null };
    cache.set(image, result);
    return result;
  }

  // The broad bounds locate the subject; alpha comes from the photograph's
  // actual sky/water/warm surfaces, protecting roofs, trees and window frames.
  function surfaceMask(kind) {
    const photo = photograph(active.image);
    if (photo.masks.has(kind)) return photo.masks.get(kind);
    const { width, height, data } = photo.pixels;
    const mask = document.createElement('canvas');
    mask.width = width; mask.height = height;
    const context = mask.getContext('2d');
    const pixels = context.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = x / width, v = y / height, index = (y * width + x) * 4;
        const r = data[index], g = data[index + 1], b = data[index + 2];
        let strength = 0;
        if (kind === 'sky' && u > .335 && u < .698 && v > .134 && v < .32) {
          const edge = clamp(Math.min(u - .335, .698 - u, v - .134, .32 - v) * 140);
          strength = edge * clamp((b - r - 8) / 15) * clamp((Math.min(r, g, b) - 135) / 35);
        } else if (kind === 'water') {
          const inBay = (u > .215 && u < .441 && v > .441 && v < .498)
            || (u > .569 && u < .655 && v > .45 && v < .506)
            || (u > .65 && u < .79 && v > .493 && v < .573);
          if (inBay) strength = clamp((b - r - 15) / 25) * clamp((g - r - 10) / 20) * clamp((b - g + 15) / 15);
        } else if (kind === 'fire') {
          strength = clamp((r - b - 18) / 32) * clamp((r - g - 8) / 24) * clamp((r - 38) / 80);
        }
        pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = 255;
        pixels.data[index + 3] = strength * 255;
      }
    }
    context.putImageData(pixels, 0, 0);
    photo.masks.set(kind, mask);
    return mask;
  }

  function applyMask(kind) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(surfaceMask(kind), 0, 0, 1, 1);
    ctx.globalCompositeOperation = 'source-over';
  }

  function glow(x, y, rx, ry, color, alpha) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(rx, ry);
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, `rgba(${color},${alpha})`);
    light.addColorStop(.42, `rgba(${color},${alpha * .46})`);
    light.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = light; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function clouds(time) {
    for (let cloud = 0; cloud < 3; cloud++) {
      const phase = fraction(time / (42 + cloud * 9) + cloud * .34);
      const x = .25 + phase * .52;
      const y = .163 + cloud * .044;
      for (let puff = 0; puff < 4; puff++) {
        glow(x + puff * .026, y + Math.sin(puff * 2.7) * .006,
          .066, .018 + noise(puff + cloud) * .012, '243,248,255', .34);
      }
    }
    applyMask('sky');
  }

  function water(time) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 260; i++) {
      const x = .21 + noise(i + 1) * .59 + Math.sin(time * .8 + i) * .003;
      const y = .442 + noise(i + 301) * .13;
      const shimmer = Math.max(0, Math.sin(time * (1.1 + noise(i + 70)) + i * 2.4)) ** 4;
      ctx.strokeStyle = `rgba(235,255,252,${.04 + shimmer * .88})`;
      ctx.lineWidth = .0014;
      ctx.beginPath();
      ctx.moveTo(x, y + Math.sin(time * .7 + i) * .0013);
      ctx.lineTo(x + .004 + noise(i + 500) * .015, y);
      ctx.stroke();
    }
    applyMask('water');
  }

  function firelight(time) {
    const warmth = .38 + Math.sin(time * 1.8) * .17 + Math.sin(time * 3.3 + 1) * .055;
    glow(.075, .62, .28, .49, '255,158,62', warmth);
    glow(.94, .67, .28, .47, '255,165,70', warmth * .94);
    glow(.5, .97, .58, .21, '255,174,80', warmth * .85);
    applyMask('fire');
  }

  function gull(time) {
    for (let bird = 0; bird < 2; bird++) {
      const phase = (time + 17 - bird * 1.6) % 18;
      if (phase > 10) continue;
      const p = phase / 10;
      const x = -.025 + p * 1.05, y = .21 - Math.sin(p * Math.PI) * .075 - bird * .035;
      const flap = Math.sin(time * 3.1 + bird) * .005;
      const fade = Math.min(1, p * 8, (1 - p) * 8);
      ctx.strokeStyle = `rgba(248,251,252,${fade})`;
      ctx.lineWidth = .0021; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - .011, y - .002 - flap);
      ctx.quadraticCurveTo(x - .005, y - .007, x, y);
      ctx.quadraticCurveTo(x + .005, y - .007, x + .011, y - .002 - flap);
      ctx.stroke();
      ctx.strokeStyle = `rgba(53,80,100,${fade * .85})`;
      ctx.lineWidth = .00065; ctx.stroke();
    }
  }

  function stars(time) {
    const photo = photograph(active.image);
    if (!photo.stars) photo.stars = findAtmosphereStars(photo.pixels);
    photo.stars.forEach((star, i) => {
      const brightness = .08 + ((Math.sin(time * (Math.PI * 2 / (3.2 + (i % 5) * .55)) + i * 1.7) + 1) / 2) ** 2 * .82;
      glow(star.x, star.y, .0055, .011, '213,229,255', brightness);
      glow(star.x, star.y, .0011, .0022, '248,252,255', brightness);
      ctx.strokeStyle = `rgba(230,243,255,${brightness * .65})`;
      ctx.lineWidth = .0005;
      ctx.beginPath();
      ctx.moveTo(star.x - .0025 * brightness, star.y); ctx.lineTo(star.x + .0025 * brightness, star.y);
      ctx.moveTo(star.x, star.y - .005 * brightness); ctx.lineTo(star.x, star.y + .005 * brightness);
      ctx.stroke();
    });
  }

  function paint(now) {
    lastPaint = now;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!active) return;
    ctx.save(); ctx.scale(canvas.width, canvas.height);
    const time = motion.matches ? 0 : (now - started) / 1000;
    switch (active.scene.atmosphere) {
      case 'clouds': clouds(time); break;
      case 'water': water(time); break;
      case 'firelight': firelight(time); break;
      case 'gull': if (!motion.matches) gull(time); break;
      case 'stars': stars(time); break;
      case 'chime': {
        const progress = chimeStarted === null ? 1 : (now - chimeStarted) / 4200;
        const strength = motion.matches ? (active.cue.id === active.chimeCueId ? .075 : 0)
          : progress < 1 ? Math.sin(Math.PI * clamp(progress)) ** 1.5 * .52 : 0;
        if (strength) {
          glow(active.scene.clock.x, active.scene.clock.y, .15, .34, '255,222,143', strength);
          glow(active.scene.clock.x, active.scene.clock.y, .034, .083, '255,248,214', strength * .7);
        }
        break;
      }
    }
    ctx.restore();
  }

  function needsFrames(now) {
    return active && !document.hidden && !motion.matches && active.scene.atmosphere !== 'dim'
      && (active.scene.atmosphere !== 'chime' || (chimeStarted !== null && now - chimeStarted <= 4200));
  }

  function tick(now) {
    frame = null;
    if (now - lastPaint >= 1000 / 24) paint(now);
    if (needsFrames(now)) frame = requestAnimationFrame(tick);
    else if (active?.scene.atmosphere === 'chime') paint(now); // Clear the last light frame at the end of the chime.
  }

  function refresh() {
    stop();
    if (!active || document.hidden) return;
    paint(performance.now());
    if (needsFrames(performance.now())) frame = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', refresh);
  motion.addEventListener('change', refresh);
  const observer = new ResizeObserver(position);
  observer.observe(layer);

  return {
    render(snapshot, image) {
      const { scene, cue } = snapshot.output || {};
      if (!ctx || !image || !cue || cue.blackout || !supported.has(scene?.atmosphere) || (scene.atmosphere === 'chime' && !scene.clock)) {
        stop(); layer.hidden = true; active = null; cueKey = null; chimeStarted = null;
        return;
      }
      const changed = active?.scene.id !== scene.id || active?.scene.atmosphere !== scene.atmosphere || active?.image !== image;
      // The bell-only page reaches the final hour before the dialogue holds it.
      const chimeCueId = scene.clock?.anchors.find(anchor => anchor.minutes === scene.clock.anchors.at(-1).minutes)?.cueId;
      active = { scene, cue, image, chimeCueId };
      layer.hidden = false;
      layer.dataset.effect = scene.atmosphere;
      layer.style.filter = `brightness(${cue.backgroundBrightness ?? 1})`;
      if (changed) {
        stop(); started = performance.now(); chimeStarted = null;
        const scale = Math.min(1, 1600 / image.naturalWidth);
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        position();
      }
      const key = `${scene.id}:${cue.id}`;
      const newChime = scene.atmosphere === 'chime' && cue.id === chimeCueId && key !== cueKey;
      if (newChime) chimeStarted = performance.now();
      cueKey = key;
      // Heartbeats, text edits and subtitle hiding never restart ambient motion.
      if (changed || newChime || motion.matches) refresh();
    },
    destroy() {
      stop(); observer.disconnect(); active = null; layer.hidden = true;
      document.removeEventListener('visibilitychange', refresh);
      motion.removeEventListener('change', refresh);
    }
  };
}
if (typeof module !== 'undefined') module.exports = { createStageAtmosphere, findAtmosphereStars };
