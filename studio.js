(() => {
  const R=window.Refract, $=id=>document.getElementById(id), clamp=R.clamp;
  const studio=$('studio'), field=$('field'), panel=$('tool-panel'), surface=$('surface');
  const ctx=surface.getContext('2d'), prism=$('prism'), handle=$('prism-handle');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const compact=matchMedia('(max-width:670px)');
  const allowClip=new Set(['gif','video','demo']);
  const converter=new R.Converter();
  let front=R.canvas(), back=R.canvas();
  const texture=R.canvas(), textureContext=texture.getContext('2d');
  let source=R.openDemo(), grid=null, tool=null, job=null, noticeTimer=0, fileTicket=0;
  let time=0, lastClock=0, lastConversion=-Infinity, transition=0, seekSession=null;
  let needsFrame=true, needsPaint=true, building=false, seeking=false, draggingControl=false;
  let isLowOptics=motion.matches||navigator.hardwareConcurrency<=2;
  let frameCost=0, rect=null, width=1,height=1,pixelRatio=1,space=false,gesture=null,prismPointer=null;
  let thumbnailSession=null, restoreFocus=null, beforePainting=null;
  let compared=false, announceArtwork=false;
  const pointers=new Map();
  let settings={...R.defaults}, marks=null;
  const view={mode:'split',axis:'vertical',split:.46,circleY:.5,radius:.22,opacity:.8,zoom:1,panX:0,panY:0};
  const play={playing:!motion.matches,speed:1,fps:24,start:0,end:source.duration,duration:source.duration,loop:true,mute:true};
  const brush={enabled:false,mode:'density',radius:.06,intensity:.75,reverse:false,char:'#',color:'#a7dbe0',history:[],redo:[],active:null};
  const out={font:'current',color:'current',resolution:0,scale:1,transparent:false,fps:12,duration:4,quality:.65};

  R.decorate(studio);

  function notify(message,error=false,persistent=false) {
    const notice=$('notice');
    clearTimeout(noticeTimer);
    notice.textContent=message;
    notice.dataset.error=error;
    notice.hidden=false;
    if (!persistent) noticeTimer=setTimeout(()=>{notice.hidden=true;},error?6800:3200);
  }

  function playIcons() {
    function update(button,icon,label) {
      button.dataset.icon=icon;
      button.innerHTML=R.icon(icon);
      button.setAttribute('aria-label',label);
      button.title=label;
    }
    const icon=play.playing?'pause':'play';
    update($('timeline').querySelector('button'),icon,play.playing?'Pause playback':'Play playback');
    const sourceAction=$('sample-play');
    const live=source.kind==='live';
    sourceAction.hidden=!live&&source.kind!=='demo';
    sourceAction.dataset.action=live?'demo':'play';
    update(sourceAction,live?'stop':icon,live?'Stop live capture':play.playing?'Pause sample':'Play sample');
  }

  const clock=time=>{
    const total=Math.max(0,Math.floor((time+1e-6)*100));
    return `${String(Math.floor(total/6000)).padStart(2,'0')}:${String(Math.floor(total/100)%60).padStart(2,'0')}.${String(total%100).padStart(2,'0')}`;
  };

  function timeline() {
    const visible=allowClip.has(source.kind)&&source.kind!=='demo';
    $('timeline').hidden=!visible;
    if (!visible) return;
    const scrub=$('scrub');
    scrub.min=play.start;
    scrub.max=play.end;
    scrub.value=time;
    $('time-now').textContent=clock(time);
    $('time-end').textContent=clock(play.end);
  }

  function updateCaption() {
    const sample=source.kind==='demo', live=source.kind==='live';
    $('source-name').textContent=sample?'Sample artwork':source.name;
    $('source-name').title=sample?'Sample artwork':source.name;
    $('open-label').textContent=sample?'Open a file':'Open another file';
    $('source-detail').textContent=sample?'Drop a photo, GIF, or video to make text art.':
      `${source.width} × ${source.height} px${live?' · Live':''}`;
    const playback=$('playback-tool');
    playback.hidden=!live&&(sample||!allowClip.has(source.kind));
    playback.querySelector('span').textContent=live?'Live preview':'Playback';
    studio.classList.toggle('has-source',!sample);
  }

  function positionPanel() {
    if (!tool||panel.hidden) return;
    const button=studio.querySelector(`[data-tool="${tool}"]`);
    if (!button||button.hidden) return;
    const frame=studio.getBoundingClientRect(), anchor=button.getBoundingClientRect();
    const margin=panel.offsetWidth/2+(compact.matches?10:17);
    const center=clamp(anchor.left+anchor.width/2-frame.left,margin,frame.width-margin);
    panel.style.setProperty('--panel-left',`${center}px`);
    panel.style.setProperty('--panel-bottom',`${frame.bottom-anchor.top+10}px`);
    panel.style.setProperty('--panel-height',`${Math.max(120,anchor.top-frame.top-25)}px`);
  }

  function specimen() {
    const sample=$('specimen-glyphs');
    if (!sample) return;
    const glyphs=Array.from(settings.ramp).slice(0,44);
    sample.replaceChildren(...glyphs.map((glyph,i)=>{
      const span=document.createElement('span');
      span.style.opacity=.3+.7*i/Math.max(1,glyphs.length-1);
      span.textContent=glyph===' '?'␣':glyph;
      return span;
    }));
    sample.style.fontFamily=R.fonts[settings.font];
  }

  function updatePanel(preserve=true) {
    panel.hidden=!tool;
    for (const button of studio.querySelectorAll('[data-tool]')) button.setAttribute('aria-expanded',button.dataset.tool===tool);
    if (!tool) return;
    const old=panel.contains(document.activeElement)?document.activeElement:null;
    const selector=old?.dataset.bind?`[data-bind="${old.dataset.bind}"]`:
      old?.dataset.action?`[data-action="${old.dataset.action}"]`:old?.id?'#'+old.id:null;
    const scroll=preserve?panel.scrollTop:0;
    const disclosures=new Map(preserve?Array.from(panel.querySelectorAll('details'),item=>[item.dataset.options,item.open]):[]);
    panel.innerHTML=`<div class="panel-top"><h2 id="tool-heading" tabindex="-1">${R.panelNames[tool]}</h2><button type="button" class="icon-button" data-action="close-panel" data-icon="close" aria-label="Close panel"></button></div><div class="panel-body">${R.panels[tool]({settings,view,play,brush,out,kind:source.kind,job,lowOptics:isLowOptics,nativeZoom:Math.max(800,Math.ceil(100/viewport().fitScale))})}</div>`;
    R.decorate(panel);
    specimen();
    for (const item of panel.querySelectorAll('details')) {
      if (disclosures.has(item.dataset.options)) item.open=disclosures.get(item.dataset.options);
    }
    panel.scrollTop=scroll;
    positionPanel();
    if (old&&preserve) {
      const target=selector&&panel.querySelector(selector);
      (target&&!target.disabled?target:$('tool-heading')).focus({preventScroll:true});
    }
  }

  function selectTool(name,from=null) {
    const next=name===tool?null:name;
    const wasPainting=tool==='field';
    tool=next;
    if (wasPainting) {
      finishBrush();
      brush.enabled=false;
      view.mode=beforePainting;
      beforePainting=null;
      updateBrush();
    }
    if (!tool) {
      updatePanel();
      if (from===null&&restoreFocus?.isConnected&&!restoreFocus.hidden) restoreFocus.focus({preventScroll:true});
      restoreFocus=null;
      return;
    }
    if (from) restoreFocus=from;
    if (tool==='field') {
      beforePainting=view.mode;
      view.mode='ascii';
      brush.enabled=true;
      updateBrush(false);
    }
    updatePanel(false);
    $('tool-heading').focus({preventScroll:true});
  }

  function opticalMode() {
    studio.classList.toggle('low-optics',isLowOptics);
    needsPaint=true;
  }

  function layout() {
    const box=field.getBoundingClientRect();
    width=Math.max(1,field.clientWidth);
    height=Math.max(1,field.clientHeight);
    pixelRatio=Math.min(devicePixelRatio||1,isLowOptics?1.5:2);
    surface.width=Math.ceil(width*pixelRatio);
    surface.height=Math.ceil(height*pixelRatio);
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    if (box.width) positionPanel();
    needsPaint=true;
  }

  function viewport() {
    const {mode,zoom,panX,panY}=view;
    const original=mode==='original';
    const targetWidth=original?source.width:grid?.width??source.width;
    const targetHeight=original?source.height:grid?.height??source.height;
    const presenting=studio.classList.contains('presenting');
    const padX=presenting?0:compact.matches?12:35;
    const padTop=presenting?0:48;
    const hasTimeline=allowClip.has(source.kind)&&source.kind!=='demo';
    const padBottom=presenting?0:Math.min(height*.28,hasTimeline?172:119);
    const fitScale=Math.min((width-padX*2)/targetWidth,(height-padTop-padBottom)/targetHeight);
    const w=targetWidth*Math.max(.01,fitScale)*zoom, h=targetHeight*Math.max(.01,fitScale)*zoom;
    return {x:(width-w)/2+panX,y:(height-h+padTop-padBottom)/2+panY,w,h,fitScale};
  }

  function paneLabel() {
    const {mode,axis}=view;
    field.dataset.comparison=mode==='split'?axis:'single';
    const labels={
      split:axis==='circle'?['Text art','Original in circle']:['Original','Text art'],
      original:['Original',''],ascii:['Text art',''],overlay:['Text over original','']
    };
    const [left,right]=labels[mode];
    $('left-label').textContent=left;
    $('right-label').textContent=right;
    $('left-label').parentElement.hidden=!left;
    $('right-label').parentElement.hidden=!right;
  }

  function lens() {
    prism.hidden=view.mode!=='split';
    prism.dataset.axis=view.axis;
    $('prism-hint').hidden=compared;
    prism.style.setProperty('--split',`${view.split*100}%`);
    prism.style.setProperty('--lens-y',`${view.circleY*100}%`);
    prism.style.setProperty('--lens-diameter',`${2*Math.min(width,height)*view.radius}px`);
    handle.setAttribute('aria-valuenow',Math.round(view.split*100));
    handle.setAttribute('aria-orientation',view.axis==='horizontal'?'vertical':'horizontal');
  }

  function setCursor(position) {
    const cursor=$('brush-cursor');
    if (!position||!brush.enabled||!rect||view.mode==='original') { cursor.hidden=true;return; }
    cursor.hidden=false;
    cursor.style.left=`${position.x}px`;
    cursor.style.top=`${position.y}px`;
    const diameter=2*rect.h*brush.radius;
    cursor.style.width=`${diameter}px`;
    cursor.style.height=`${diameter}px`;
  }

  function stagePaint(now) {
    needsPaint=false;
    rect=viewport();
    ctx.clearRect(0,0,width,height);
    lens();
    if (!grid) return;
    const {x,y,w,h}=rect;
    const {mode,axis,split,opacity}=view;
    const entered=transition?clamp((now-transition)/460):1;
    if (entered<1) needsPaint=true;
    else transition=0;
    const presence=Math.min(1,entered*2.8);
    const angle=axis==='horizontal';
    const boundary=split*(angle?height:width);
    const lensX=width*split, lensY=height*view.circleY, radius=Math.min(width,height)*view.radius;
    const image=(source.kind==='image'&&mode==='original')?source.frame(time):front;
    ctx.imageSmoothingEnabled=view.zoom<1.8;
    ctx.globalAlpha=presence;
    const original=()=>ctx.drawImage(image,x,y,w,h);
    const ascii=(alpha=1,solid=settings.solid)=>{
      ctx.save();
      if (entered<1) {
        ctx.beginPath();
        ctx.rect(0,y,width,h*Math.min(1,entered*1.35));
        ctx.clip();
      }
      ctx.globalAlpha=alpha*presence;
      if (solid) {
        ctx.fillStyle=settings.background;
        ctx.fillRect(x,y,w,h);
      }
      ctx.drawImage(texture,x,y,w,h);
      ctx.restore();
    };
    const clipped=(left,top,w,h,draw)=>{
      ctx.save();
      ctx.beginPath();
      ctx.rect(left,top,w,h);
      ctx.clip();
      draw();
      ctx.restore();
    };
    if (mode==='original') original();
    if (mode==='ascii') ascii();
    if (mode==='overlay') {
      original();
      ascii(opacity,false);
    }
    if (mode==='split') {
      if (axis==='circle') {
        ascii();
        ctx.save();
        ctx.beginPath();
        ctx.arc(lensX,lensY,radius,0,Math.PI*2);
        ctx.clip();
        ctx.clearRect(lensX-radius,lensY-radius,radius*2,radius*2);
        original();
        ctx.restore();
      } else {
        if (angle) {
          clipped(0,0,width,boundary,original);
          clipped(0,boundary,width,height-boundary,ascii);
        } else {
          clipped(0,0,boundary,height,original);
          clipped(boundary,0,width-boundary,height,ascii);
        }
        if (!isLowOptics) {
          ctx.globalAlpha=.25*presence;
          if (angle) {
            clipped(0,boundary-3,width,6,()=>ctx.drawImage(image,x,y+4,w,h));
          } else {
            clipped(boundary-3,0,6,height,()=>ctx.drawImage(image,x+4,y,w,h));
          }
        }
      }
    }
    ctx.globalAlpha=1;
  }

  function invalidate(frame=true) {
    if (frame) needsFrame=true;
    needsPaint=true;
  }

  function strokes() {
    marks??=brush.active?brush.history.flat().concat(brush.active):brush.history.flat();
    return marks;
  }

  async function buildFrame(now) {
    if (building||seeking||job?.animated) return;
    building=true;
    needsFrame=false;
    lastConversion=now;
    const started=performance.now(), current=source, opt=settings;
    try {
      const image=current.frame(time);
      const ratio=Math.min(1,2048/Math.max(current.width,current.height));
      const w=Math.max(1,Math.round(current.width*ratio)), h=Math.max(1,Math.round(current.height*ratio));
      if (back.width!==w||back.height!==h) {
        back.width=w;
        back.height=h;
      }
      const backCtx=back.getContext('2d');
      backCtx.clearRect(0,0,w,h);
      backCtx.drawImage(image,0,0,w,h);
      const motionPreview=play.playing&&current.kind!=='image';
      const factor=draggingControl?.72:(motionPreview&&frameCost>47?Math.max(.58,47/frameCost):1);
      const next=await converter.convert({image:back,width:current.width,height:current.height},opt,strokes(),factor,!!converter.worker&&opt.columns>120);
      if (source!==current) return;
      if (settings!==opt) { needsFrame=true;return; }
      grid=next;
      [front,back]=[back,front];
      if (texture.width!==grid.width||texture.height!==grid.height) {
        texture.width=grid.width;
        texture.height=grid.height;
      }
      R.paint(textureContext,grid,settings,{background:false,fast:true});
      $('grid-readout').textContent=`${grid.columns} × ${grid.rows} characters`;
      if (announceArtwork) {
        announceArtwork=false;
        if (!job) notify('Text art ready. Select Save artwork to download it.');
      }
      frameCost=frameCost*.85+(performance.now()-started)*.15;
      needsPaint=true;
    } catch (error) {
      if (source!==current) return;
      notify(error.message||'Unable to convert this source.',true);
      setPlaying(false);
    } finally { building=false; }
  }

  function animationFrame(now) {
    requestAnimationFrame(animationFrame);
    const delta=lastClock?Math.min(.12,(now-lastClock)/1000):0;
    lastClock=now;
    if (play.playing&&!seeking&&!job?.animated) {
      if (source.kind==='video') {
        time=source.video.currentTime;
        if (time>=play.end-.003||source.video.ended) {
          if (play.loop) void seek(play.start,true);
          else { setPlaying(false);void seek(play.end,false); }
        }
      } else if (allowClip.has(source.kind)) {
        time+=delta*play.speed;
        if (time>=play.end) {
          if (play.loop) time=play.start+(time-play.start)%(play.end-play.start);
          else { time=play.end-.001;setPlaying(false); }
        }
      }
      timeline();
    }
    const active=play.playing&&source.kind!=='image', liveFps=isLowOptics?Math.min(play.fps,24):play.fps;
    const interval=1000/(source.kind==='demo'?Math.min(liveFps,24):liveFps);
    if (needsFrame||(active&&now-lastConversion>=interval)) void buildFrame(now);
    if (needsPaint) stagePaint(now);
  }

  function setPlaying(value,refresh=true) {
    play.playing=value&&source.kind!=='image';
    if (source.kind==='video') {
      const video=source.video;
      video.muted=play.mute;
      video.playbackRate=play.speed;
      if (play.playing&&!seeking) {
        video.play().catch(error=>{
          if (source.video!==video||error.name==='AbortError'||seeking||!play.playing) return;
          setPlaying(false);
          notify('Playback requires a browser interaction. Open Playback and select Play.',true);
        });
      } else video.pause();
    }
    lastClock=performance.now();
    playIcons();
    if (refresh&&tool==='playback') updatePanel();
    invalidate();
  }

  async function seek(value,resume=play.playing) {
    if (!allowClip.has(source.kind)||job?.animated) return;
    const current=source;
    const target=clamp(value,play.start,play.end);
    if (seekSession?.source===current) {
      seekSession.target=target;
      seekSession.resume=resume;
      return seekSession.promise;
    }
    const state={source:current,target,resume,aborter:new AbortController()};
    seekSession=state;
    seeking=true;
    current.video?.pause();
    state.promise=(async ()=>{
      try {
        do {
          const next=state.target;
          const bounded=Math.min(next,Math.max(0,play.duration-.001));
          await current.seek?.(bounded,state.aborter.signal);
          if (source!==current||seekSession!==state) return;
          time=current.video?.currentTime??bounded;
          if (state.target===next) break;
        } while (!state.aborter.signal.aborted);
      } catch (error) {
        if (error.name!=='AbortError'&&source===current) {
          state.resume=false;
          notify(error.message,true);
        }
      } finally {
        if (seekSession===state) {
          seekSession=null;
          seeking=false;
          timeline();
          setPlaying(state.resume,false);
        }
      }
    })();
    return state.promise;
  }

  async function thumbnails(clip) {
    const strip=$('film-frames');
    strip.replaceChildren();
    thumbnailSession?.abort();
    if (!(clip.kind==='video'||clip.kind==='gif')) return;
    const aborter=new AbortController();
    thumbnailSession=aborter;
    let clone;
    try {
      clone=await R.openMedia(clip.file);
      for (let i=0;i<7;i++) {
        if (aborter.signal.aborted) return;
        const t=clone.duration*(i+.35)/7;
        await clone.seek(t,aborter.signal);
        if (aborter.signal.aborted||source!==clip) return;
        const frame=R.canvas(72,43);
        frame.getContext('2d').drawImage(clone.frame(t),0,0,frame.width,frame.height);
        strip.append(frame);
        await new Promise(resolve=>setTimeout(resolve,16));
      }
    } catch { /* The timeline can still scrub if thumbnail decoding fails. */ }
    finally { clone?.dispose?.(); }
  }

  function fit() {
    view.zoom=1;
    view.panX=0;
    view.panY=0;
    syncView();
  }

  function syncView(refresh=false) {
    $('zoom-readout').textContent=`${Math.round(view.zoom*100)}%`;
    paneLabel();
    if (refresh&&tool==='view') updatePanel();
    if (!refresh&&tool==='view') {
      const values={split:Math.round(view.split*100),circleY:Math.round(view.circleY*100),zoom:Math.round(view.zoom*100),
        panX:Math.round(view.panX),panY:Math.round(view.panY)};
      for (const [key,value] of Object.entries(values)) {
        const control=panel.querySelector(`[data-bind="v.${key}"]`);
        if (control&&document.activeElement!==control) {
          control.value=value;
          const output=control.parentElement.querySelector('output');
          if (output) output.value=value;
        }
      }
    }
    needsPaint=true;
  }

  function adopt(next) {
    if (source!==next) source.dispose?.();
    seekSession?.aborter.abort();
    seekSession=null;
    seeking=false;
    source=next;
    announceArtwork=next.kind!=='demo';
    grid=null;
    time=0;
    play.duration=play.end=next.duration;
    play.start=0;
    out.duration=next.kind==='demo'?4:0;
    brush.history=[];
    brush.redo=[];
    brush.active=null;
    marks=null;
    fit();
    updateCaption();
    setPlaying(!motion.matches||next.kind==='live',false);
    timeline();
    if (tool==='playback'&&$('playback-tool').hidden) selectTool(null);
    void thumbnails(next);
    transition=motion.matches?0:performance.now();
    updatePanel();
    invalidate();
  }

  async function acquire(loader,{name='Opening your file…',close=true}={}) {
    if (job) { notify('Cancel or finish the current export before changing the source.',true);return; }
    const ticket=++fileTicket;
    notify(name,false,true);
    try {
      const next=await loader();
      if (ticket!==fileTicket) { next.dispose?.();return; }
      adopt(next);
      if (close&&tool) selectTool(null);
      if (next.kind==='demo') notify('Sample opened.');
      if (next.kind==='live') {
        next.stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{
          if (source!==next) return;
          if (job) job.controller.abort();
          adopt(R.openDemo());
          notify('Capture ended.');
        },{once:true}));
      }
    } catch (error) {
      if (ticket!==fileTicket) return;
      notify(error.name==='NotAllowedError'?'Capture permission was declined or unavailable.':error.message||'This file or input could not be opened.',true);
    }
  }

  function importFile(file) {
    if (!file) return;
    void acquire(async ()=>{
      const clip=await R.openMedia(file);
      clip.file=file;
      return clip;
    });
  }

  async function readClipboard() {
    if (!navigator.clipboard?.read) { notify('Paste an image using Ctrl+V or Command+V.');return; }
    try {
      const entries=await navigator.clipboard.read();
      for (const entry of entries) {
        const type=entry.types.find(type=>type.startsWith('image/'));
        if (!type) continue;
        const blob=await entry.getType(type);
        importFile(new File([blob],`Clipboard image.${type.split('/')[1]}`,{type}));
        return;
      }
      notify('The clipboard does not contain an image.',true);
    } catch { notify('Use Ctrl+V or Command+V to paste a copied image.',true); }
  }

  const enumeration={
    preset:R.ramps,font:R.fonts,encoding:{ascii:1,unicode:1},palette:R.palettes,
    color:{grayscale:1,mono:1,full:1,palette:1,duotone:1}
  };
  function validatedSettings(data) {
    const next={...R.defaults}, ranges={...R.controls.glyphs,...R.controls.process};
    for (const key of Object.keys(next)) {
      if (!Object.hasOwn(data,key)) continue;
      const value=data[key];
      if (typeof next[key]!==typeof value) continue;
      if (ranges[key]&&Number.isFinite(value)) {
        const [,min,max,step]=ranges[key];
        next[key]=step===1?Math.round(clamp(value,min,max)):clamp(value,min,max);
      } else if (enumeration[key]&&Object.hasOwn(enumeration[key],value)) next[key]=value;
      else if (typeof value==='boolean') next[key]=value;
      else if (key==='ramp') next[key]=value.slice(0,180);
      else if (['foreground','background','secondary'].includes(key)&&/^#[\da-f]{6}$/i.test(value)) next[key]=value;
    }
    return next;
  }

  async function loadPreset(file) {
    if (!file) return;
    try {
      if (file.size>128_000) throw Error('This preset is too large.');
      const data=JSON.parse(await file.text());
      if (!['ASCII Converter','GLYPH / REFRACT'].includes(data?.studio)||data.version!==1||!data.settings||typeof data.settings!=='object') throw Error('Choose a saved ASCII Converter settings file.');
      settings=validatedSettings(data.settings);
      updatePanel();
      invalidate();
      notify('Preset applied.');
    } catch (error) {notify(error.message,true);}
  }

  async function performExport(type) {
    if (job) return;
    const current=source;
    const paused=play.playing, animation=['gif','webm','mp4','zip'].includes(type);
    const snapshot={...settings};
    if (type!=='json'&&out.font!=='current') snapshot.font=out.font;
    if (type!=='json'&&out.color!=='current') snapshot.color=out.color;
    const opt={...out}, marks=strokes(), state={controller:new AbortController(),animated:animation,progress:0};
    job=state;
    if (animation) setPlaying(false,false);
    if (tool==='export') updatePanel();
    const name=(current.kind==='demo'?'procedural-study':current.name.replace(/\.[^.]+$/,'')).replace(/[^\p{L}\p{N}_.-]+/gu,'-')||'artwork';
    const progress=value=>{
      state.progress=value;
      if ($('export-progress')) $('export-progress').value=value;
      if ($('export-percent')) $('export-percent').textContent=`${Math.round(value*100)}%`;
    };
    try {
      const extension=type==='transparent'?'png':type;
      let blob;
      if (animation) {
        blob=await R.animatedExport(type,current,snapshot,marks,opt,{start:play.start,end:play.end},progress,state.controller.signal);
      } else if (type==='json') {
        blob=await R.staticExport(type,null,snapshot,opt);
      } else {
        const image=grid?front:current.frame(time);
        const frame=await converter.convert({image,width:current.width,height:current.height},snapshot,marks);
        if (type==='copy') {
          const text=R.asText(frame);
          try { await navigator.clipboard.writeText(text); }
          catch {
            const input=document.createElement('textarea');
            input.className='clipboard-fallback';
            input.value=text;
            document.body.append(input);
            input.select();
            const success=document.execCommand('copy');
            input.remove();
            if (!success) throw Error('Clipboard access is unavailable. Export Text to save the artwork.');
          }
          notify('Text copied.');
          return;
        }
        blob=await R.staticExport(type,frame,snapshot,opt);
      }
      if (state.controller.signal.aborted) throw new DOMException('Cancelled','AbortError');
      R.download(blob,`${name}-ascii${type==='transparent'?'-alpha':''}.${extension}`);
      notify(`${extension.toUpperCase()} download started.`);
    } catch (error) {
      if (error.name==='AbortError') notify('Export cancelled.');
      else notify(error.message||'The export failed.',true);
    } finally {
      job=null;
      if (animation&&source===current) setPlaying(paused,false);
      if (tool==='export') updatePanel();
      invalidate();
    }
  }

  function presentation() {
    const enter=!studio.classList.contains('presenting');
    studio.classList.toggle('presenting',enter);
    $('present-exit').hidden=!enter;
    if (enter) {
      if (tool) selectTool(null);
      $('present-exit').focus({preventScroll:true});
    } else {
      studio.querySelector('[data-tool="view"]')?.focus({preventScroll:true});
    }
    layout();
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (studio.requestFullscreen) await studio.requestFullscreen();
      else presentation();
    } catch { presentation(); }
  }

  function zoom(value,anchor={x:width/2,y:height/2}) {
    const next=clamp(value,.10,Math.max(8,1/viewport().fitScale)), ratio=next/view.zoom;
    view.panX=(view.panX+width/2-anchor.x)*ratio+anchor.x-width/2;
    const layoutRect=viewport();
    const centerY=layoutRect.y+layoutRect.h/2-view.panY;
    view.panY=(view.panY+centerY-anchor.y)*ratio+anchor.y-centerY;
    view.zoom=next;
    syncView();
  }

  function updateBrush(refresh=true) {
    marks=null;
    $('field-tool').classList.toggle('editing',brush.enabled);
    field.classList.toggle('editing',brush.enabled);
    if (!brush.enabled) setCursor(null);
    syncView();
    if (refresh&&tool==='field') updatePanel();
    invalidate();
  }

  function action(name) {
    if (name.startsWith('export-')) { void performExport(name.slice(7));return; }
    switch (name) {
      case 'browse': $('file-input').click(); break;
      case 'load-preset': $('preset-input').click(); break;
      case 'clipboard': void readClipboard(); break;
      case 'demo': void acquire(()=>R.openDemo(),{name:'Opening sample…'}); break;
      case 'camera':
      case 'screen': void acquire(()=>R.openCapture(name),{name:'Waiting for capture permission…'}); break;
      case 'close-panel': selectTool(null); break;
      case 'fullscreen': void fullscreen(); break;
      case 'presentation': presentation(); break;
      case 'zoom-in': zoom(view.zoom*1.2); break;
      case 'zoom-out': zoom(view.zoom/1.2); break;
      case 'fit': fit(); break;
      case 'native': fit();zoom(1/viewport().fitScale);break;
      case 'play':
        if (!job?.animated) {
          if (!play.playing&&allowClip.has(source.kind)&&time>=play.end-.004) void seek(play.start,true);
          else setPlaying(!play.playing);
        }
        break;
      case 'prev':
      case 'next': {
        const shift=name==='prev'?-1:1;
        setPlaying(false,false);
        void seek(source.step?source.step(time+.0005,shift):time+shift/play.fps,false);
        if (tool==='playback') updatePanel();
        break;
      }
      case 'frame': void performExport('png');break;
      case 'cancel-export': job?.controller.abort();break;
      case 'reset-process': {
        const keys=[...Object.keys(R.controls.process),'color','palette','foreground','secondary','background','solid','invert'];
        settings={...settings,...Object.fromEntries(keys.map(key=>[key,R.defaults[key]]))};
        updatePanel();
        invalidate();
        break;
      }
      case 'undo':
        if (brush.history.length) brush.redo.push(brush.history.pop());
        updateBrush();
        break;
      case 'redo':
        if (brush.redo.length) brush.history.push(brush.redo.pop());
        updateBrush();
        break;
      case 'clear-brush':
        brush.history=[];
        brush.redo=[];
        updateBrush();
        break;
    }
  }

  function toolInput(event) {
    const input=event.target, binding=input.dataset.bind;
    if (!binding) return;
    const numberInput=['range','number'].includes(input.type);
    if (numberInput&&input.value==='') return;
    const value=input.type==='checkbox'?input.checked:numberInput?
      clamp(Number(input.value),Number(input.min),Number(input.max)):input.value;
    if (typeof value==='number'&&!Number.isFinite(value)) return;
    const output=input.parentElement.querySelector('output');
    if (output) output.value=value;
    if (input.type==='number'&&event.type==='change') input.value=value;
    const [group,key]=binding.split('.');
    if (binding==='low-optics') {
      isLowOptics=value;
      opticalMode();
      layout();
      return;
    }
    if (key&&group==='v') {
      if (key==='zoom') zoom(value/100);
      else {
        view[key]=['split','circleY'].includes(key)?value/100:value;
        syncView(key==='mode'||key==='axis');
      }
      return;
    }
    if (key&&group==='b') {
      brush[key]=key==='radius'?value/100:value;
      if (key==='mode') updateBrush();
      return;
    }
    if (key&&group==='o') {
      out[key]=value;
      return;
    }
    if (key&&group==='p') {
      if (key==='start'||key==='end') {
        if (event.type==='input') return;
        play[key]=key==='start'?Math.min(value,play.end-.001):Math.max(value,play.start+.001);
        input.value=Number(play[key].toFixed(3));
        if (time<play.start||time>play.end) void seek(clamp(time,play.start,play.end));
        timeline();
      } else {
        play[key]=value;
        if (key==='speed'&&source.kind==='video') source.video.playbackRate=value;
        if (key==='mute'&&source.kind==='video') source.video.muted=value;
      }
      return;
    }
    if (!Object.hasOwn(settings,binding)) return;
    settings={...settings,[binding]:value};
    if (binding==='background') {
      settings.solid=true;
      const toggle=panel.querySelector('[data-bind="solid"]');
      if (toggle) toggle.checked=true;
    }
    if (binding==='preset'&&value!=='Custom') {
      settings.ramp=R.ramps[value];
      settings.encoding=['Braille','Blocks','Geometry','Dense'].includes(value)?'unicode':'ascii';
    }
    if (binding==='ramp') {
      settings.preset='Custom';
      const preset=panel.querySelector('[data-bind="preset"]');
      if (preset) preset.value='Custom';
      specimen();
    } else if (binding==='font') specimen();
    else if (binding==='preset'||binding==='color') updatePanel();
    invalidate();
  }

  studio.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button||button.disabled) return;
    if (button.dataset.tool) selectTool(button.dataset.tool,button);
    else if (button.dataset.action) action(button.dataset.action);
  });
  panel.addEventListener('input',toolInput);
  panel.addEventListener('change',event=>{
    if (event.target.type==='number') toolInput(event);
  });
  panel.addEventListener('pointerdown',event=>{
    if (event.target.type==='range') draggingControl=true;
  });
  const stopSlider=()=>{if (draggingControl) {draggingControl=false;invalidate();}};
  document.addEventListener('pointerup',stopSlider);
  document.addEventListener('pointercancel',stopSlider);
  document.addEventListener('visibilitychange',stopSlider);
  $('file-input').addEventListener('change',event=>{importFile(event.target.files[0]);event.target.value='';});
  $('preset-input').addEventListener('change',event=>{void loadPreset(event.target.files[0]);event.target.value='';});
  let resumeScrub=null;
  $('scrub').addEventListener('pointerdown',()=>{resumeScrub=play.playing;setPlaying(false,false);});
  $('scrub').addEventListener('input',event=>void seek(Number(event.target.value),resumeScrub===null?play.playing:false));
  const finishScrub=()=>{
    if (resumeScrub===null) return;
    const resume=resumeScrub;
    resumeScrub=null;
    if (seekSession) seekSession.resume=resume;
    else setPlaying(resume,false);
  };
  $('scrub').addEventListener('pointerup',finishScrub);
  $('scrub').addEventListener('pointercancel',finishScrub);

  let drops=0;
  const fileDrag=event=>Array.from(event.dataTransfer?.types??[]).includes('Files');
  studio.addEventListener('dragenter',event=>{
    if (!fileDrag(event)) return;
    event.preventDefault();
    drops++;
    $('drop-overlay').hidden=false;
  });
  studio.addEventListener('dragover',event=>{
    if (!fileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect='copy';
  });
  studio.addEventListener('dragleave',event=>{
    if (!fileDrag(event)) return;
    if (--drops<=0) { drops=0;$('drop-overlay').hidden=true; }
  });
  studio.addEventListener('drop',event=>{
    if (!fileDrag(event)) return;
    event.preventDefault();
    drops=0;
    $('drop-overlay').hidden=true;
    importFile(event.dataTransfer.files[0]);
  });
  document.addEventListener('paste',event=>{
    if (event.target.closest('input,textarea,[contenteditable]')) return;
    const file=Array.from(event.clipboardData?.files??[]).find(item=>/^(image|video)\//.test(item.type));
    if (file) { event.preventDefault();importFile(file); }
  });

  const point=event=>{
    const box=field.getBoundingClientRect();
    return {x:event.clientX-box.left-field.clientLeft,y:event.clientY-box.top-field.clientTop};
  };

  function shiftPrism(pos) {
    compared=true;
    view.split=clamp(view.axis==='horizontal'?pos.y/height:pos.x/width,.004,.996);
    if (view.axis==='circle') view.circleY=clamp(pos.y/height,.004,.996);
    syncView();
  }
  prism.addEventListener('pointerdown',event=>{
    if (event.button!==0) return;
    event.stopPropagation();
    prismPointer=event.pointerId;
    prism.setPointerCapture(event.pointerId);
    prism.classList.add('dragging');
    if (view.axis!=='circle') shiftPrism(point(event));
  });
  prism.addEventListener('pointermove',event=>{
    if (event.pointerId===prismPointer) shiftPrism(point(event));
  });
  function releasePrism(event) {
    if (prismPointer!==event.pointerId) return;
    prismPointer=null;
    prism.classList.remove('dragging');
  }
  prism.addEventListener('lostpointercapture',releasePrism);
  prism.addEventListener('pointerup',releasePrism);
  handle.addEventListener('keydown',event=>{
    const keys={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1};
    if (!Object.hasOwn(keys,event.key)&&event.key!=='Home'&&event.key!=='End') return;
    event.preventDefault();
    compared=true;
    const direction=keys[event.key]||0;
    const value=event.key==='Home'?0:event.key==='End'?1:view.split+direction*(event.shiftKey?.1:.015);
    if (view.axis==='circle'&&['ArrowDown','ArrowUp'].includes(event.key)) view.circleY=clamp(view.circleY-direction*.015);
    else view.split=clamp(value);
    syncView();
  });

  function stamp(position) {
    if (!rect||!brush.active||brush.active.length>=600) return;
    const x=(position.x-rect.x)/rect.w, y=(position.y-rect.y)/rect.h, radius=brush.radius;
    if (x<0||x>1||y<0||y>1) return;
    const char=Array.from(brush.char).find(c=>c.codePointAt(0)>=32&&!/[\p{Mark}\p{Cf}]/u.test(c))||'#';
    marks=null;
    brush.active.push({x,y,radius,intensity:brush.intensity,mode:brush.mode,char,color:brush.color,reverse:brush.reverse});
  }
  function finishBrush() {
    if (!brush.active) return;
    if (brush.active.length) {
      brush.history.push(brush.active);
      if (brush.history.length>40) brush.history.shift();
      brush.redo=[];
      if (tool==='field') {
        panel.querySelector('[data-action="undo"]').disabled=false;
        panel.querySelector('[data-action="redo"]').disabled=true;
        panel.querySelector('[data-action="clear-brush"]').disabled=false;
      }
    }
    brush.active=null;
    marks=null;
    invalidate();
  }

  const pointerGap=()=>{
    const [a,b]=pointers.values();
    return {distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
  };
  field.addEventListener('pointerdown',event=>{
    if (event.target.closest('a,button,input,.timeline,.prism')||event.button>1) return;
    if (tool&&tool!=='field') selectTool(null,field);
    const pos=point(event);
    field.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,pos);
    if (pointers.size>=2) {
      finishBrush();
      gesture={mode:'pinch',...pointerGap()};
      return;
    }
    const paint=brush.enabled&&!space&&event.button===0&&view.mode!=='original'&&!studio.classList.contains('presenting');
    gesture={mode:paint?'brush':'pan',pos};
    if (paint) { brush.active=[];stamp(pos);setCursor(pos);invalidate(); }
    else { field.classList.add('panning');setCursor(null); }
  });
  field.addEventListener('pointermove',event=>{
    if (event.target.closest('.prism,.timeline')) return;
    const pos=point(event);
    if (!pointers.has(event.pointerId)) {setCursor(pos);return;}
    pointers.set(event.pointerId,pos);
    if (!gesture) return;
    if (gesture.mode==='pinch'&&pointers.size>=2) {
      const metric=pointerGap();
      zoom(view.zoom*metric.distance/gesture.distance,gesture.center);
      view.panX+=metric.center.x-gesture.center.x;
      view.panY+=metric.center.y-gesture.center.y;
      gesture={mode:'pinch',...metric};
      syncView();
      return;
    }
    const prior=gesture.pos??pos, dx=pos.x-prior.x,dy=pos.y-prior.y;
    if (gesture.mode==='pan') {
      view.panX+=dx;
      view.panY+=dy;
      syncView();
    } else if (gesture.mode==='brush'&&rect) {
      const size=Math.max(3,brush.radius*rect.h*.45), n=Math.min(96,Math.ceil(Math.hypot(dx,dy)/size));
      if (n>0) for (let i=1;i<=n;i++) stamp({x:prior.x+dx*i/n,y:prior.y+dy*i/n});
      setCursor(pos);
      invalidate();
    }
    gesture.pos=pos;
  });
  function releaseField(event) {
    if (!pointers.delete(event.pointerId)) return;
    finishBrush();
    gesture=pointers.size===1?{mode:'pan',pos:pointers.values().next().value}:null;
    if (!pointers.size) field.classList.remove('panning');
    if (event.pointerType==='touch') setCursor(null);
  }
  field.addEventListener('lostpointercapture',releaseField);
  field.addEventListener('pointerup',releaseField);
  field.addEventListener('pointercancel',releaseField);
  field.addEventListener('pointerleave',()=>{if (!pointers.size) setCursor(null);});
  field.addEventListener('wheel',event=>{
    if (event.target.closest('.timeline')) return;
    event.preventDefault();
    const units=event.deltaMode===1?17:event.deltaMode===2?height:1;
    zoom(view.zoom*Math.exp(-event.deltaY*units*.0017),point(event));
  },{passive:false});

  studio.addEventListener('pointermove',event=>{
    if (isLowOptics) return;
    const glass=event.target.closest('.glass');
    if (!glass) return;
    const {left,top,width,height}=glass.getBoundingClientRect();
    glass.style.setProperty('--glare-x',`${100*(event.clientX-left)/width}%`);
    glass.style.setProperty('--glare-y',`${100*(event.clientY-top)/height}%`);
  });

  document.addEventListener('keydown',event=>{
    if (event.key==='Escape') {
      if (studio.classList.contains('presenting')) presentation();
      else if (tool) selectTool(null);
      return;
    }
    if (event.target.closest('input,select,textarea,[contenteditable]')) return;
    if (event.code==='Space'&&!event.target.closest('button')) {
      event.preventDefault();
      space=true;
      field.classList.add('panning');
      return;
    }
    if ((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'&&(brush.history.length||brush.redo.length)) {
      event.preventDefault();
      action(event.shiftKey?'redo':'undo');
    }
    if (!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key.toLowerCase()==='p') presentation();
  });
  document.addEventListener('keyup',event=>{
    if (event.code==='Space') { space=false;if (!pointers.size) field.classList.remove('panning'); }
  });
  window.addEventListener('blur',()=>{space=false;if (!pointers.size) field.classList.remove('panning');});
  window.addEventListener('pagehide',()=>{job?.controller.abort();source.dispose?.();});
  motion.addEventListener('change',event=>{
    if (event.matches) {isLowOptics=true;opticalMode();layout();if (source.kind==='demo') setPlaying(false);}
  });
  new ResizeObserver(layout).observe(field);

  opticalMode();
  layout();
  updateCaption();
  paneLabel();
  playIcons();
  timeline();
  requestAnimationFrame(animationFrame);
})();
