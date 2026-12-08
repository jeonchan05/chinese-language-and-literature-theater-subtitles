const portalFrameUrl = new URL('../../assets/effects/portal-frame.png', location.href).href;
const backgroundImages = new Map();
const backgroundLoads = new Map();
let latestSnapshot;
let activeBackgroundUrl = null;
let stopPortal = null;
let stopBeach = null;
let beachBackgroundUrl = null;
let portalKey = null;
let loadingRevision = null;
let readyRevision = null;
const backgroundLayer = document.getElementById('backgroundLayer');
const subtitle = document.getElementById('projectorSubtitle');
const chinese = document.getElementById('projectorChinese');
const subtitleLayer = document.querySelector('.subtitle-layer');
const campfireEmbers = document.getElementById('campfireEmbers');
const beachEffect = document.getElementById('beachEffect');
const beachTime = beachEffect.querySelector('.beach-time');
const festivalEffect = document.getElementById('festivalEffect');
const stageAtmosphere = createStageAtmosphere(document.getElementById('sceneAtmosphere'));
const lines = [chinese, subtitle];
let campfireEmbersActive = false;
let campfireEmberTimer = null;
let campfireSmokeTimer = null;
const campfireAtmosphere = document.getElementById('campfireAtmosphere');
const campfireMeteors = document.getElementById('campfireMeteors');
const meteorReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let campfireMeteorTimer = null;

function spawnCampfireMeteor() {
  const width = campfireMeteors.clientWidth, height = campfireMeteors.clientHeight;
  if (!width || !height) return;
  const meteor = document.createElement('i');
  meteor.className = 'campfire-meteor';
  const travelX = width * (.28 + Math.random() * .14);
  const travelY = height * (.35 + Math.random() * .20);
  const angle = -Math.atan2(travelY, travelX) * 180 / Math.PI;
  Object.assign(meteor.style, {
    left: `${58 + Math.random() * 32}%`,
    top: `${5 + Math.random() * 20}%`
  });
  campfireMeteors.append(meteor);
  const animation = meteor.animate([
    { offset: 0, opacity: 0, transform: `translate3d(0, 0, 0) rotate(${angle}deg) scaleX(.35)` },
    { offset: .12, opacity: .95 },
    { offset: .65, opacity: .85 },
    { offset: 1, opacity: 0, transform: `translate3d(${-travelX}px, ${travelY}px, 0) rotate(${angle}deg) scaleX(1)` }
  ], { duration: 900 + Math.random() * 300, easing: 'linear', fill: 'both' });
  animation.onfinish = () => meteor.remove();
}

function resetCampfireMeteors() {
  clearTimeout(campfireMeteorTimer);
  campfireMeteorTimer = null;
  campfireMeteors.querySelectorAll('i').forEach(meteor => {
    meteor.getAnimations().forEach(animation => animation.cancel());
    meteor.remove();
  });
  if (!campfireEmbersActive || document.hidden || meteorReducedMotion.matches) return;
  const emit = () => {
    spawnCampfireMeteor();
    campfireMeteorTimer = setTimeout(emit, 4000 + Math.random() * 3000);
  };
  campfireMeteorTimer = setTimeout(emit, 1200);
}
document.addEventListener('visibilitychange', resetCampfireMeteors);
meteorReducedMotion.addEventListener('change', resetCampfireMeteors);

function positionCampfire() {
  const image = backgroundImages.get(activeBackgroundUrl);
  if (!campfireEmbersActive || !image) return;
  const width = backgroundLayer.clientWidth, height = backgroundLayer.clientHeight;
  const fit = latestSnapshot?.output?.scene?.backgroundFit || 'cover';
  const scale = (fit === 'contain' ? Math.min : Math.max)(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  // Follow the actual image crop so particles stay over the logs on any screen.
  Object.assign(campfireAtmosphere.style, {
    left: `${(width - w) / 2}px`, top: `${(height - h) / 2}px`, width: `${w}px`, height: `${h}px`
  });
  campfireAtmosphere.style.setProperty('--fire-width', `${w}px`);
  campfireAtmosphere.style.setProperty('--fire-height', `${h}px`);
}
new ResizeObserver(positionCampfire).observe(backgroundLayer);

function spawnCampfireParticle(smoke = false, warmStart = false) {
  const particle = document.createElement('i');
  particle.className = smoke ? 'campfire-smoke' : 'campfire-spark';
  const duration = smoke ? 9000 + Math.random() * 5000 : 3800 + Math.random() * 3800;
  const drift = (Math.random() - .42) * (smoke ? .12 : .16);
  const rise = smoke ? .48 + Math.random() * .22 : .26 + Math.random() * .40;
  const sway = (smoke ? .014 : .009) + Math.random() * .012;
  const phase = Math.random() * Math.PI * 2;
  const strength = smoke ? .32 + Math.random() * .14 : .82 + Math.random() * .18;
  const size = smoke ? .08 + Math.random() * .06 : .0024 + Math.random() ** 2 * .0036;
  Object.assign(particle.style, {
    left: `${(smoke ? 48 : 45) + Math.random() * (smoke ? 4 : 10)}%`,
    top: `${(smoke ? 55 : 72) + Math.random() * (smoke ? 9 : 12)}%`,
    width: `calc(var(--fire-width) * ${size})`,
    height: `calc(var(--fire-width) * ${size * (smoke ? .8 : 2.6 + Math.random() * 1.8)})`
  });
  // Sample a smooth, meandering updraft. Each ember cools and each wisp expands.
  const frames = Array.from({ length: 25 }, (_, index) => {
    const t = index / 24;
    const x = drift * t + sway * (Math.sin(phase + t * 5.4) - Math.sin(phase)) * t;
    const y = -rise * (t * .85 + t * t * .15);
    const dx = drift + sway * (Math.sin(phase + t * 5.4) - Math.sin(phase) + t * 5.4 * Math.cos(phase + t * 5.4));
    const angle = smoke ? Math.sin(phase + t * 3) * 18 : Math.atan2(dx * 2, rise) * 180 / Math.PI;
    const scale = smoke ? .65 + t * 2.1 : 1.05 - t * .65;
    const fadeIn = Math.min(1, t / (smoke ? .22 : .10));
    const fadeOut = Math.pow(1 - t, smoke ? 1.05 : .55);
    return {
      offset: t, opacity: strength * fadeIn * fadeOut,
      transform: `translate3d(calc(var(--fire-width) * ${x}), calc(var(--fire-height) * ${y}), 0) rotate(${angle}deg) scale(${scale})`
    };
  });
  campfireAtmosphere.append(particle);
  const animation = particle.animate(frames, { duration, easing: 'linear', fill: 'both' });
  if (warmStart) animation.currentTime = Math.random() * duration;
  animation.onfinish = () => particle.remove();
}

function setCampfireEmbers(enabled) {
  campfireEmbers.style.opacity = String(latestSnapshot?.output?.cue?.backgroundBrightness ?? 1);
  if (enabled === campfireEmbersActive) return;
  campfireEmbersActive = enabled;
  campfireEmbers.hidden = !enabled;
  resetCampfireMeteors();
  if (!enabled) {
    clearTimeout(campfireEmberTimer);
    clearTimeout(campfireSmokeTimer);
    campfireEmberTimer = campfireSmokeTimer = null;
    campfireAtmosphere.querySelectorAll('i').forEach(particle => {
      particle.getAnimations().forEach(animation => animation.cancel());
      particle.remove();
    });
    return;
  }
  positionCampfire();
  for (let i = 0; i < 38; i++) spawnCampfireParticle(false, true);
  for (let i = 0; i < 16; i++) spawnCampfireParticle(true, true);
  const emitEmber = () => {
    spawnCampfireParticle();
    campfireEmberTimer = setTimeout(emitEmber, 100 + Math.random() * 130);
  };
  const emitSmoke = () => {
    spawnCampfireParticle(true);
    campfireSmokeTimer = setTimeout(emitSmoke, 550 + Math.random() * 300);
  };
  emitEmber();
  emitSmoke();
}

function fitSubtitles() {
  const scale = (latestSnapshot?.output?.cue?.fontSizePercent ?? 100) / 100;
  const style = getComputedStyle(subtitleLayer);
  const height = subtitleLayer.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  // Both languages share a size; the longer line sets the upper limit.
  const preferred = Math.min(innerWidth * .04, innerHeight * .07) * scale;
  let size = Math.min(preferred, height / 2.4);
  for (const line of lines) line.style.fontSize = `${size}px`;
  const ratio = Math.min(1, ...lines.filter(line => line.textContent).map(line => line.clientWidth / Math.max(1, line.scrollWidth)));
  if (ratio < 1) size *= ratio * .995;
  for (const line of lines) line.style.fontSize = `${size}px`;
}
new ResizeObserver(fitSubtitles).observe(subtitleLayer);
document.fonts.ready.then(fitSubtitles);

function loadImage(url) {
  if (!backgroundLoads.has(url)) {
    const image = new Image();
    image.alt = '';
    image.src = url;
    backgroundLoads.set(url, image.decode().then(() => backgroundImages.set(url, image)).catch(error => {
      backgroundLoads.delete(url);
      throw error;
    }));
  }
  return backgroundLoads.get(url);
}
function renderPortal(snapshot) {
  const cue = snapshot.output?.cue;
  const portal = document.getElementById('portalLayer');
  const showPortal = cue?.effect === 'portal' && !cue.blackout;
  portal.style.transition = 'none';
  portal.style.opacity = showPortal ? '1' : '0';
  const phase = showPortal ? (cue.windowPhase || 'closed') : null;
  const destinationId = cue?.portalDestinationScene;
  const destinationUrl = snapshot.data.scenes.find(scene => scene.id === destinationId)?.backgroundUrl;
  const key = showPortal ? JSON.stringify([snapshot.output.scene?.id, phase, destinationUrl]) : null;
  if (key === portalKey) return;
  if (stopPortal) stopPortal();
  stopPortal = showPortal ? startWindowLight(document.getElementById('goldenPortal'), backgroundImages.get(portalFrameUrl), {
    // Keep a clock tower and its separate hand overlay stationary during the portal.
    opening: phase === 'enter', backdrop: snapshot.output.scene?.clock ? null : backgroundLayer, destination: backgroundImages.get(destinationUrl)
  }) : null;
  portalKey = key;
}
function render(snapshot) {
  if (!snapshot) return;
  document.getElementById('projectorFullscreenButton').hidden = Boolean(snapshot.status.projectorFullscreen);
  const cue = snapshot.output?.cue;
  const scene = snapshot.output?.scene;
  const url = cue?.blackout ? null : (scene?.backgroundUrl || null);
  // A saved draft never changes the output. Only send/advance replaces snapshot.output.
  if (url && !backgroundImages.has(url)) return;
  if (cue?.effect === 'portal' && !backgroundImages.has(portalFrameUrl)) return;
  const sameBackground = activeBackgroundUrl === url;
  backgroundLayer.style.transition = sameBackground ? 'filter 1.5s ease-in-out' : 'none';
  backgroundLayer.style.filter = `brightness(${cue?.backgroundBrightness ?? 1})`;
  if (url) backgroundImages.get(url).style.objectFit = scene?.backgroundFit || 'cover';
  if (activeBackgroundUrl !== url) {
    activeBackgroundUrl = url;
    backgroundLayer.replaceChildren(...(url ? [backgroundImages.get(url)] : []));
  }
  renderTowerClock(snapshot, url ? backgroundImages.get(url) : null);
  stageAtmosphere.render(snapshot, url ? backgroundImages.get(url) : null);
  setCampfireEmbers(scene?.campfire === true && Boolean(url));
  const beachUrl = scene?.beachWaves === true ? url : null;
  const hours = cue?.remainingHours ?? scene?.remainingHours;
  festivalEffect.hidden = !url || Boolean(beachUrl) || hours === undefined;
  festivalEffect.classList.toggle('campfire-time-effect', scene?.campfire === true);
  festivalEffect.style.filter = `brightness(${cue?.backgroundBrightness ?? 1})`;
  beachTime.hidden = hours === undefined;
  if (hours !== undefined) {
    const time = beachUrl ? beachTime : festivalEffect.querySelector('[role="img"]');
    time.querySelector('.beach-time-number').textContent = String(hours);
    time.setAttribute('aria-label', `남은 시간 ${hours}시간`);
  }
  beachEffect.hidden = !beachUrl;
  beachEffect.style.filter = `brightness(${cue?.backgroundBrightness ?? 1})`;
  if (beachUrl !== beachBackgroundUrl) {
    if (stopBeach) stopBeach();
    stopBeach = beachUrl ? startBeachWaves(document.getElementById('beachWaves'), backgroundImages.get(beachUrl), { fit: scene.backgroundFit || 'cover' }) : null;
    beachBackgroundUrl = beachUrl;
  }
  const hidden = snapshot.state.hidden || cue?.blackout;
  chinese.textContent = hidden ? '' : (cue?.chinese || '').replace(/\s+/g, ' ').trim();
  subtitle.textContent = hidden ? '' : (cue?.subtitle || '').replace(/\s+/g, ' ').trim();
  renderPortal(snapshot);
  renderWindow(snapshot, url);
  fitSubtitles();
}
async function receive(snapshot) {
  latestSnapshot = snapshot;
  render(snapshot);
  const revision = snapshot.fingerprint;
  if (revision === readyRevision || revision === loadingRevision) return;
  loadingRevision = revision;
  try {
    const urls = new Set(snapshot.data.scenes.map(scene => scene.backgroundUrl));
    if (snapshot.data.cues.some(cue => cue.effect === 'portal') || snapshot.output?.cue?.effect === 'portal') urls.add(portalFrameUrl);
    if (snapshot.output?.scene?.backgroundUrl) urls.add(snapshot.output.scene.backgroundUrl);
    if (snapshot.data.scenes.some(scene => scene.window)) urls.add(new URL('../../assets/effects/window-sash.png', location.href).href);
    await Promise.all([...urls].filter(Boolean).map(loadImage));
    if (latestSnapshot.fingerprint !== revision) return;
    readyRevision = revision;
    render(latestSnapshot);
    await window.stage.ready({ ok: true, revision });
  } catch (error) {
    if (latestSnapshot.fingerprint === revision) {
      readyRevision = revision;
      await window.stage.ready({ ok: false, revision, error: error.message || String(error) });
    }
  } finally {
    if (loadingRevision === revision) loadingRevision = null;
  }
}
function fullscreen(enabled) {
  window.stage.command({ type: 'fullscreen', ...(typeof enabled === 'boolean' ? { enabled } : {}) }).catch(console.error);
}
document.addEventListener('keydown', event => {
  if (event.repeat) return;
  if (event.key === 'Escape') { event.preventDefault(); fullscreen(false); }
  else if (event.code === 'KeyF' || event.key.toLowerCase() === 'f') { event.preventDefault(); fullscreen(); }
});
document.getElementById('projectorFullscreenButton').addEventListener('click', () => fullscreen(true));
document.addEventListener('dblclick', event => {
  if (!event.target.closest('button')) fullscreen();
});
window.stage.onSnapshot(receive);
window.stage.getSnapshot().then(snapshot => { if (!latestSnapshot) receive(snapshot); }).catch(console.error);

const windowEffect = document.getElementById('windowEffect');
const windowFrame = document.getElementById('windowFrame');
const panes = [...document.querySelectorAll('.window-pane')];
const dimmer = document.getElementById('sceneDimmer');
let effectKey;
let effectAnimations = [];
let goldDustLayer;
function sprinkleGoldDust() {
  const layer=document.createElement('div');layer.id='goldDust';
  Object.assign(layer.style,{position:'absolute',inset:'0',pointerEvents:'none',overflow:'hidden'});
  windowEffect.append(layer);goldDustLayer=layer;
  const frame=windowFrame.getBoundingClientRect(),bounds=windowEffect.getBoundingClientRect();
  if(!bounds.width || !bounds.height)return;
  const x=(frame.left-bounds.left)/bounds.width*100,y=(frame.top-bounds.top)/bounds.height*100;
  const w=frame.width/bounds.width*100,h=frame.height/bounds.height*100;
  const animations=[];
  // Small compositor-animated sprites: no per-frame blur or full-screen canvas.
  for(let i=0;i<56;i++) {
    const particle=document.createElement('i');
    const size=6+Math.random()**1.5*11;
    Object.assign(particle.style,{position:'absolute',width:size+'px',height:size+'px',borderRadius:'50%',background:'radial-gradient(circle,#fffef0 0%,#fff4ba 22%,#ffd35c 42%,rgba(255,190,45,.6) 60%,rgba(255,190,45,0) 78%)',left:(x+w*(.03+Math.random()*.94))+'%',top:(y+h*(.04+Math.random()*.92))+'%',opacity:'0'});
    layer.append(particle);
    const animation=particle.animate([
      {opacity:.08+Math.random()*.22,transform:'scale(.8)'},
      {opacity:.75+Math.random()*.25,offset:.35+Math.random()*.3,transform:'scale(1.2)'},
      {opacity:.4,transform:'scale(.9)'}
    ],{duration:2200+Math.random()*2800,delay:-Math.random()*5000,iterations:Infinity,direction:'alternate',fill:'both',easing:'ease-in-out'});
    animations.push(animation);effectAnimations.push(animation);
  }
  Promise.allSettled(animations.map(a=>a.finished)).then(()=>layer.remove());
}

function positionWindow() {
  const region = latestSnapshot?.output?.scene?.window;
  const image = backgroundImages.get(activeBackgroundUrl);
  if (!region || !image) return;
  const width = backgroundLayer.clientWidth, height = backgroundLayer.clientHeight;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  Object.assign(windowFrame.style, {
    left: `${(width-w)/2 + region.x*w}px`, top: `${(height-h)/2 + region.y*h}px`,
    width: `${region.width*w}px`, height: `${region.height*h}px`
  });
}
function renderWindow(snapshot, url) {
  const cue = snapshot.output?.cue;
  const enabled = Boolean(url && snapshot.output?.scene?.window && !cue?.blackout);
  windowEffect.hidden = !enabled;
  positionWindow();
  // Output revisions also change on keepalives, subtitle hiding and UI updates.
  // Only entering a different cue/effect should replay this one-shot animation.
  const key = JSON.stringify([enabled, url, snapshot.output?.scene?.id, cue?.id, cue?.effect]);
  if (key === effectKey) return;
  effectKey = key;
  for (const animation of effectAnimations) animation.cancel();
  effectAnimations = [];
  goldDustLayer?.remove();goldDustLayer=null;
  dimmer.style.opacity = '0';
  if (!enabled) return;
  panes.forEach((pane, i) => { pane.style.transform = i ? 'rotateY(-90deg)' : 'rotateY(90deg)'; });
  if (!cue.effect) return;
  const closing = cue.effect === 'window-close';
  if(cue.effect === 'window-open')sprinkleGoldDust();
  panes.forEach((pane, i) => {
    const open = i ? 'rotateY(-90deg)' : 'rotateY(90deg)';
    effectAnimations.push(pane.animate([
      {transform: closing ? open : 'rotateY(0deg)'},
      {transform: closing ? 'rotateY(0deg)' : open}
    ], {duration: closing ? 800 : 2000, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards'}));
  });
  // The script fades the whole backdrop after the closing movement.
  effectAnimations.push(dimmer.animate(closing ? [
    {opacity:0,offset:0},{opacity:0,offset:.4},{opacity:1,offset:1}
  ] : [{opacity:1},{opacity:0,offset:.2},{opacity:0}], {duration:2000,fill:'forwards'}));
}
new ResizeObserver(positionWindow).observe(backgroundLayer);
