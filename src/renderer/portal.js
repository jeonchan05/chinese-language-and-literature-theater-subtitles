// Rear-wall casement: appear closed, swing outward, then draw light into its center.
function windowMotion(elapsed, opening) {
  const smooth = value => { const t = Math.max(0, Math.min(1, value)); return t*t*(3-2*t); };
  return {
    opacity: opening ? 1 : smooth(elapsed / 2800),
    open: opening ? smooth((elapsed - 200) / 1400) : 0,
    pull: opening ? smooth((elapsed - 1600) / 2600) : 0
  };
}
function startWindowLight(canvas, image, { opening = false, backdrop = null, destination = null } = {}) {
  const ctx = canvas.getContext('2d');
  const started = performance.now();
  let frame, stopped=false, lastDraw=-Infinity;
  // Paint rich light ribbons once; animation only rotates/scales this small texture.
  const ribbon=document.createElement('canvas');ribbon.width=ribbon.height=512;
  const ink=ribbon.getContext('2d');ink.translate(256,256);ink.lineCap='round';
  for(let arm=0;arm<5;arm++) {
    for(let layer=0;layer<3;layer++) {
      for(let n=0;n<100;n++) {
        const t=n/100,u=(n+1)/100;
        const point=v=>{const r=230*Math.pow(1-v,1.15),a=arm*Math.PI*2/5+v*5.2;return [Math.cos(a)*r,Math.sin(a)*r];};
        const [x1,y1]=point(t),[x2,y2]=point(u);
        const fade=Math.sin(Math.PI*t)**.6;
        ink.beginPath();ink.moveTo(x1,y1);ink.lineTo(x2,y2);
        ink.lineWidth=[28,12,3][layer]*fade;
        ink.strokeStyle=layer===0?`rgba(255,191,100,${fade*.09})`:layer===1?`rgba(255,226,172,${fade*.24})`:`rgba(255,255,236,${fade*.8})`;
        ink.stroke();
      }
    }
  }
  const resizeObserver=new ResizeObserver(()=>{if(!stopped){cancelAnimationFrame(frame);lastDraw=-Infinity;frame=requestAnimationFrame(draw);}});
  resizeObserver.observe(canvas);
  function draw(now) {
    if(stopped)return;
    if(now-lastDraw<1000/30){frame=requestAnimationFrame(draw);return;}
    lastDraw=now;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if(!width || !height)return;
    const ratio = Math.min(devicePixelRatio, 1.5, Math.sqrt(1920*1080/(width*height)));
    if (canvas.width !== Math.round(width*ratio) || canvas.height !== Math.round(height*ratio)) {
      canvas.width = Math.round(width*ratio); canvas.height = Math.round(height*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    const motion = windowMotion(now-started, opening);
    const { opacity, open, pull } = motion;
    if (backdrop) {
      backdrop.style.transformOrigin = '65% 55%';
      backdrop.style.transform = `scale(${1+pull*.12})`;
    }
    const x = width*(.65 + pull*.10), y = height*.55;
    const h = height*.51, w = h*image.naturalWidth/image.naturalHeight;
    // Enlarge toward the right half of the stage. The open aperture reaches
    // from the screen midpoint to its right edge; the vortex shares this scale.
    const portalScale = 1 + pull*(Math.max(1.12, width*.50/(w*.728)) - 1);
    ctx.save(); ctx.globalAlpha = opacity;
    const glow = ctx.createRadialGradient(x,y,0,x,y,w*(.9+pull));
    glow.addColorStop(0,`rgba(255,246,221,${.32+open*.25})`);
    glow.addColorStop(.5,'rgba(255,246,221,.09)');glow.addColorStop(1,'rgba(255,246,221,0)');
    ctx.fillStyle=glow;ctx.fillRect(x-w*2,y-w*2,w*4,w*4);
    ctx.translate(x,y);ctx.scale(portalScale,portalScale);
    const left=.137, top=.086, right=.865, bottom=.895;
    const iw=(right-left)*w, ih=(bottom-top)*h;
    const ix=(left-.5)*w, iy=(top-.5)*h;
    function scenery(dx,dy,dw,dh) {
      if (!destination) return;
      const scale=Math.max(dw/destination.naturalWidth,dh/destination.naturalHeight);
      const sw=dw/scale,sh=dh/scale;
      ctx.drawImage(destination,(destination.naturalWidth-sw)/2,(destination.naturalHeight-sh)/2,sw,sh,dx,dy,dw,dh);
    }
    scenery(ix,iy,iw,ih);
    if (!open) ctx.drawImage(image,-w/2,-h/2,w,h);
    else {
      const light=ctx.createRadialGradient(0,iy+ih/2,0,0,iy+ih/2,ih*.8);
      light.addColorStop(0,'#fffef4');light.addColorStop(.65,'#f8ecd1');light.addColorStop(1,'#cdbfa5');
      if (!destination) {ctx.fillStyle=light;ctx.fillRect(ix,iy,iw,ih);}
      // Keep the surround stationary; only the leaves rotate about their outside hinges.
      function patch(sx,sy,sw,sh) {ctx.drawImage(image,sx*image.naturalWidth,sy*image.naturalHeight,sw*image.naturalWidth,sh*image.naturalHeight,(sx-.5)*w,(sy-.5)*h,sw*w,sh*h);}
      patch(0,0,1,top);patch(0,bottom,1,1-bottom);patch(0,top,left,bottom-top);patch(right,top,1-right,bottom-top);
      const angle=open*Math.PI*.49;
      for (let side=0;side<2;side++) {
        const direction=side ? -1 : 1;
        const hinge=side ? ix+iw : ix;
        const leaf=iw/2, strips=24;
        for(let n=0;n<strips;n++) {
          const u=n/strips, v=(n+1)/strips;
          const depth=t=>1/(1+Math.sin(angle)*t*.35);
          const a=depth(u),b=depth(v);
          const xa=hinge+direction*leaf*u*Math.cos(angle)*a;
          const xb=hinge+direction*leaf*v*Math.cos(angle)*b;
          const sourceX=side ? (.5+(1-v)*(right-.5)) : (left+u*(.5-left));
          const dx=Math.min(xa,xb),dw=Math.abs(xb-xa)+.5;
          const scale=(a+b)/2;
          ctx.drawImage(image,sourceX*image.naturalWidth,top*image.naturalHeight,(right-left)/2/strips*image.naturalWidth,(bottom-top)*image.naturalHeight,dx,iy+ih*(1-scale)/2,dw,ih*scale);
        }
      }
    }
    ctx.restore();
    if (pull>0) {
      // Keep the spiral and white core inside the open aperture.
      ctx.save();ctx.translate(x,y);ctx.scale(portalScale,portalScale);
      ctx.beginPath();ctx.rect(ix,iy,iw,ih);ctx.clip();
      const cy=iy+ih/2;
      const radius=Math.max(iw,ih)*.58;
      ctx.globalCompositeOperation='screen';
      if (pull>0) {
        const rotation=(now-started-1600)/1000;
        ctx.globalAlpha=Math.min(1,pull*3)*.8;
        const size=radius*2.1*(1-pull*.48);
        ctx.save();ctx.translate(0,cy);ctx.rotate(rotation*.85);
        ctx.drawImage(ribbon,-size/2,-size/2,size,size);
        ctx.rotate(-rotation*.3+.7);ctx.globalAlpha*=.45;
        ctx.drawImage(ribbon,-size*.43,-size*.43,size*.86,size*.86);
        ctx.restore();
      }
      ctx.globalAlpha=1;
      const coreRadius=iw*(.22+.25*pull);
      const core=ctx.createRadialGradient(0,cy,0,0,cy,coreRadius);
      core.addColorStop(0,`rgba(255,255,255,${pull})`);
      core.addColorStop(.25,`rgba(255,255,255,${pull*.98})`);
      core.addColorStop(.65,`rgba(255,250,236,${pull*.7})`);
      core.addColorStop(1,'rgba(255,250,236,0)');
      ctx.fillStyle=core;ctx.fillRect(ix,iy,iw,ih);ctx.restore();
    }
    // Hold the open window in the room until the operator sends the blackout cue.
    canvas.dataset.phase=pull>=1?'open':pull>0?'pulling':open>0?'opening':'closed';
    if(opening || opacity<1)frame=requestAnimationFrame(draw);
  }
  frame=requestAnimationFrame(draw);
  return () => {stopped=true;resizeObserver.disconnect();cancelAnimationFrame(frame);ctx.clearRect(0,0,canvas.width,canvas.height);delete canvas.dataset.phase;if(backdrop){backdrop.style.removeProperty('transform');backdrop.style.removeProperty('transform-origin');}};
}
