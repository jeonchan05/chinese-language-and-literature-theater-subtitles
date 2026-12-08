/* Animate only the photographed water; all coordinates follow the source image. */
function startBeachWaves(canvas, image, { fit = 'cover' } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const width = 1870, height = 841;
  const mask = document.createElement('canvas');
  mask.width = canvas.width = width;
  mask.height = canvas.height = height;
  const m = mask.getContext('2d');
  m.scale(width, height);
  m.beginPath();
  m.moveTo(.175, .600);
  m.bezierCurveTo(.28, .580, .44, .576, .565, .552);
  m.lineTo(.635, .561);
  m.lineTo(.646, .592);
  m.bezierCurveTo(.75, .609, .89, .628, 1, .625);
  m.lineTo(1, .958);
  m.bezierCurveTo(.82, .926, .55, .839, .35, .776);
  m.bezierCurveTo(.27, .722, .22, .718, .175, .680);
  m.closePath();
  m.fillStyle = '#fff';
  m.fill();
  // Keep foreground rocks, boats and the distant islands anchored in place.
  m.globalCompositeOperation = 'destination-out';
  const rocks = [
    [.208,.677,.049,.035], [.294,.667,.029,.029], [.400,.660,.025,.024],
    [.325,.743,.034,.043], [.393,.746,.040,.046],
    [.525,.585,.037,.028], [.645,.589,.041,.028],
    [.860,.792,.035,.033], [.911,.785,.061,.049]
  ];
  for (const [x,y,rx,ry] of rocks) { m.beginPath(); m.ellipse(x,y,rx,ry,0,0,Math.PI*2); m.fill(); }
  m.setTransform(1,0,0,1,0,0);
  // A feathered edge avoids a visible cutout where moving water meets the still image.
  const softMask = document.createElement('canvas');
  softMask.width = width; softMask.height = height;
  const sm = softMask.getContext('2d');
  sm.filter = 'blur(3px)'; sm.drawImage(mask,0,0);
  const position = () => {
    const box = canvas.parentElement.getBoundingClientRect();
    const scale = (fit === 'contain' ? Math.min : Math.max)(box.width / width, box.height / height);
    Object.assign(canvas.style, {
      width: `${width * scale}px`, height: `${height * scale}px`,
      left: `${(box.width - width * scale) / 2}px`, top: `${(box.height - height * scale) / 2}px`
    });
  };
  const observer = new ResizeObserver(position);
  observer.observe(canvas.parentElement);
  position();
  let frame, last = -Infinity, start = performance.now();
  const paint = now => {
    frame = requestAnimationFrame(paint);
    if (document.hidden || now - last < 32) return;
    last = now;
    const time = (now - start) / 1000;
    ctx.clearRect(0,0,width,height);
    ctx.globalCompositeOperation = 'source-over';
    // Stronger travelling swells preserve the original water's colour and texture.
    for (let y = 458; y < 825; y += 3) {
      const depth = Math.max(0, (y - 458) / 367);
      const swell = Math.sin(y * .042 - time * 2.35);
      const dx = (Math.sin(y * .053 - time * 1.25) + .45 * Math.sin(y * .113 + time * .8)) * (3 + depth * 11);
      const dy = swell * (2 + depth * 9);
      ctx.drawImage(image, 0, y + dy, width, 3, dx, y, width, 3);
    }
    // Broken, curling foam fronts drift into shore and dissolve without a hard loop.
    for (let wave = 0; wave < 4; wave++) {
      const phase = (time / 4.4 + wave / 4) % 1;
      const travel = phase * phase * (3 - 2 * phase);
      const opacity = Math.sin(Math.PI * phase) ** 1.1;
      ctx.beginPath();
      for (let x = 670; x <= width + 4; x += 5) {
        const shore = 549 + x * .143;
        const y = shore - 108 + travel * 106 + Math.sin(x * .022 + wave * 2.1 + time * .3) * 5.8 + Math.sin(x * .071 + wave) * 2.2;
        if (x === 670) ctx.moveTo(x,y); else ctx.lineTo(x,y);
      }
      ctx.lineCap = 'round';
      ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(190,239,240,${opacity * .30})`;
      ctx.lineWidth = 18 + travel * 15; ctx.stroke();
      ctx.strokeStyle = `rgba(247,255,248,${opacity * .44})`;
      ctx.lineWidth = 3.2 + travel * 4.2;
      ctx.setLineDash([]);
      ctx.stroke();
      // Small irregular foam patches behind the crest make the wave break and recede.
      ctx.setLineDash([]);
      for (let x = 680; x < width; x += 13) {
        const variation = Math.sin(x * .79 + wave * 8.1);
        const shore = 549 + x * .143;
        const y = shore - 108 + travel * 106 + Math.sin(x * .022 + wave * 2.1 + time * .3) * 5.8 + Math.sin(x * .071 + wave) * 2.2;
        ctx.fillStyle = `rgba(245,255,251,${opacity * (.26 + (variation + 1) * .24)})`;
        ctx.beginPath();
        ctx.ellipse(x, y - 1 - (variation + 1) * 3, 5 + (variation + 1) * 7, 1 + travel * 2.4, variation * .16, 0, Math.PI * 2);
        ctx.fill();
        // Scattered wash trails the breaking crest, then thins as it recedes.
        const wash = Math.sin(Math.PI * travel) * opacity;
        ctx.fillStyle = `rgba(240,255,251,${wash * (.10 + (variation + 1) * .10)})`;
        ctx.beginPath();
        ctx.ellipse(x - variation * 8, y - 10 - (variation + 1) * 7,
          7 + travel * 10, 1.2 + travel * 2, variation * .12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(softMask,0,0);
    ctx.globalCompositeOperation = 'source-over';
  };
  frame = requestAnimationFrame(paint);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    ctx.clearRect(0,0,width,height);
  };
}
