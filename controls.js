(() => {
  const R=window.Refract;
  const paths={
    import:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
    compare:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 3v18M6 9h3m-3 3h3m-3 3h3m6-5h3m-3 4h3"/>',
    play:'<path d="M8 5.3 19 12 8 18.7z"/>',
    pause:'<path d="M9 5v14m6-14v14"/>',
    glyph:'<path d="m4 19 5-14 5 14M6 14h6m4-3h4m-2-2v4m-3 4h6"/>',
    adjust:'<path d="M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    export:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
    brush:'<circle cx="12" cy="12" r="7" stroke-dasharray="2 3"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    expand:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
    split:'<path d="M12 3v18m-3-12-3 3 3 3m6-6 3 3-3 3"/>',
    minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14m-7-7v14"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    camera:'<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
    screen:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/>',
    clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 4h6v4H9z"/>',
    stop:'<rect x="6" y="6" width="12" height="12" rx="1"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    file:'<path d="M6 3h8l4 4v14H6zm8 0v5h4"/>'
  };
  R.icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||''}</svg>`;
  R.decorate=element=>{
    element.querySelectorAll('[data-icon]').forEach(node=>{
      node.querySelector(':scope > svg')?.remove();
      node.insertAdjacentHTML('afterbegin',R.icon(node.dataset.icon));
    });
  };

  const e=R.escape;
  const control=(name,label,type,value,inner)=>`<label class="control ${type}"><span>${label}</span>${inner}</label>`;
  const range=(name,label,value,min,max,step)=>control(name,label,'range',value,
    `<input data-bind="${name}" type="range" value="${value}" min="${min}" max="${max}" step="${step}"><output>${value}</output>`);
  const number=(name,label,value,min,max,step)=>control(name,label,'number',value,
    `<input data-bind="${name}" type="number" value="${value}" min="${min}" max="${max}" step="${step}">`);
  const toggle=(name,label,value)=>control(name,label,'toggle',value,`<input data-bind="${name}" type="checkbox"${value?' checked':''}>`);
  const color=(name,label,value)=>control(name,label,'color',value,`<input data-bind="${name}" type="color" value="${value}">`);
  const select=(name,label,value,choices)=>control(name,label,'select',value,`<select data-bind="${name}">${Object.entries(choices)
    .map(([key,title])=>`<option value="${e(key)}"${key===value?' selected':''}>${e(title)}</option>`).join('')}</select>`);
  const input=(name,label,value,max)=>control(name,label,'text',value,`<input data-bind="${name}" type="text" value="${e(value)}" maxlength="${max}">`);
  const action=(name,label,icon='',disabled=false,className='')=>`<button type="button" data-action="${name}"${icon?` data-icon="${icon}"`:''}${disabled?' disabled':''}${className?` class="${className}"`:''}>${label}</button>`;
  const actions=(...items)=>`<div class="panel-actions">${items.join('')}</div>`;
  const choices=items=>Object.fromEntries(items.map(item=>[item,item]));
  const note=text=>`<p class="control-note">${text}</p>`;
  const options=(key,label,contents,open=false)=>`<details class="panel-section" data-options="${key}"${open?' open':''}><summary>${label}</summary><div>${contents}</div></details>`;

  R.controls={
    glyphs:{
      columns:[112,16,260,1],rows:[0,0,320,1],density:[1,.4,1.35,.01],aspect:[1,.5,2,.01],
      scale:[1,.55,2,.05],lineHeight:[1,.7,1.75,.01],letterSpacing:[0,-3,8,.25]
    },
    process:{
      brightness:[0,-.65,.65,.01],contrast:[1.12,0,3,.01],gamma:[1.06,.2,3,.01],exposure:[0,-3,3,.05],
      threshold:[0,0,1,.01],dither:[0,0,1,.01],edge:[0,0,1,.01],sharpness:[.18,0,2,.01]
    }
  };

  const mediaColors={grayscale:'Black and white',mono:'Single ink color',full:'Original colors',palette:'Small set of colors',duotone:'Two colors'};
  const characterStyles={Minimal:'Simple punctuation',Dense:'Letters and symbols',Binary:'Zeros and ones',
    Braille:'Braille dots',Blocks:'Shaded blocks',Geometry:'Geometric shapes',Custom:'My own characters'};
  const processing=(s,keys)=>Object.entries(keys).map(([key,label])=>range(key,label,s[key],...R.controls.process[key].slice(1))).join('');
 
  R.panels={
    import({kind}) {
      const camera=!!navigator.mediaDevices?.getUserMedia;
      const screen=!!navigator.mediaDevices?.getDisplayMedia;
      return actions(action('browse','Browse files','file'),action('clipboard','Paste an image','clipboard'),
        ...(camera?[action('camera','Use camera','camera')]:[]),...(screen?[action('screen','Share screen','screen')]:[]))
        +note('Photos, GIFs, and videos stay in your browser.')
        +(camera&&screen?'':note('Camera and screen sharing depend on your browser and its permissions.'))
        +options('sources','Sample and saved settings',
          actions(action('demo',kind==='live'?'Stop live capture':'Show sample'),action('load-preset','Open saved settings')),kind==='live');
    },
    view({view:v,settings:s,nativeZoom,lowOptics}) {
      const position=range('v.split',v.axis==='horizontal'?'Height (%)':'Position (%)',Math.round(v.split*100),0,100,1);
      return select('v.mode','Show',v.mode,{split:'Original and text art',original:'Original only',ascii:'Text art only',overlay:'Text over original'})
        +(v.mode==='split'?note('Drag the divider to reveal more of either side.')
          +select('v.axis','Divider',v.axis,{vertical:'Left and right',horizontal:'Top and bottom',circle:'Round window'})
          +options('divider','Set the divider by number',position
            +(v.axis==='circle'?range('v.circleY','Height (%)',Math.round(v.circleY*100),0,100,1)+range('v.radius','Window size',v.radius,.07,.45,.01):'')):'')
        +(v.mode==='overlay'?range('v.opacity','Text visibility',v.opacity,0,1,.01):'')
        +actions(action('fit','Fit to screen'),action('native','Actual size'))
        +options('viewport','Zoom, position, and display',
          number('v.zoom','Zoom (%)',Math.round(v.zoom*100),10,nativeZoom,1)
          +number('v.panX','Move left/right (px)',Math.round(v.panX),-50000,50000,1)
          +number('v.panY','Move up/down (px)',Math.round(v.panY),-50000,50000,1)
          +toggle('solid','Use a solid background',s.solid)
          +toggle('low-optics','Reduce glass effects',lowOptics)
          +actions(action('presentation','Hide controls'),action('fullscreen','Full screen','expand')));
    },
    playback({kind,play:p}) {
      if (kind==='live') return actions(action('play',p.playing?'Freeze preview':'Resume preview'),action('frame','Save this frame'))
        +actions(action('demo','Stop live capture'));
      return actions(action('play',p.playing?'Pause':'Play'),action('frame','Save this frame'),
        action('prev','Previous frame'),action('next','Next frame'))
        +range('p.speed','Speed',p.speed,.25,3,.05)
        +toggle('p.loop','Repeat video or GIF',p.loop)
        +(kind==='video'?toggle('p.mute','Mute sound',p.mute):'')
        +options('playback','Trim and preview settings',
          number('p.start','Start at (seconds)',Number(p.start.toFixed(3)),0,p.duration,.001)
          +number('p.end','End at (seconds)',Number(p.end.toFixed(3)),0,p.duration,.001)
          +range('p.fps','Preview frames per second',p.fps,6,60,1));
    },
    glyphs({settings:s}) {
      return select('preset','Character style',s.preset,characterStyles)
        +`<div class="specimen"><div id="specimen-glyphs" role="img" aria-label="Sample characters in this style"></div></div>`
        +range('columns','Detail',s.columns,16,260,1)
        +note('More detail uses more characters across the artwork.')
        +options('alphabet','Choose your own characters',
          input('ramp','Characters from light to dark',s.ramp,180)
          +select('encoding','Allowed characters',s.encoding,{ascii:'Basic ASCII',unicode:'Include Unicode symbols'})
          +toggle('calibrate','Sort by how much ink each character uses',s.calibrate))
        +options('spacing','Font, size, and spacing',
          select('font','Font',s.font,{Console:'Console',Typewriter:'Typewriter',System:'System monospace'})
          +number('rows','Rows (0 = automatic)',s.rows,0,320,1)
          +range('density','Character density',s.density,.4,1.35,.01)
          +range('aspect','Width-to-height correction',s.aspect,.5,2,.01)
          +range('scale','Character size',s.scale,.55,2,.05)
          +range('lineHeight','Space between lines',s.lineHeight,.7,1.75,.01)
          +range('letterSpacing','Space between characters',s.letterSpacing,-3,8,.25));
    },
    process({settings:s}) {
      const ink=['grayscale','mono','duotone'].includes(s.color);
      return select('color','Colors',s.color,mediaColors)
        +(s.color==='palette'?select('palette','Color set',s.palette,choices(Object.keys(R.palettes))):'')
        +(ink?color('foreground',s.color==='duotone'?'Highlight color':'Text color',s.foreground):'')
        +(s.color==='duotone'?color('secondary','Shadow color',s.secondary):'')
        +processing(s,{brightness:'Brightness',contrast:'Contrast'})
        +options('background','Background and advanced adjustments',
          color('background','Background color',s.background)+toggle('solid','Use a solid background',s.solid)
          +processing(s,{gamma:'Midtone brightness',exposure:'Exposure',threshold:'Hide dark details below',dither:'Patterned shading',edge:'Emphasize outlines',sharpness:'Sharpness'})
          +toggle('invert','Swap light and dark',s.invert))
        +actions(action('reset-process','Reset light and color'));
    },
    field({brush:b}) {
      return note('Drag on the artwork to paint. Hold Space while dragging to move the view.')
        +select('b.mode','Brush effect',b.mode,{density:'Add or remove detail',erase:'Erase characters',contrast:'Change contrast',replace:'Replace characters',color:'Change color',invert:'Swap light and dark',sharp:'Sharpen'})
        +range('b.radius','Brush size (%)',Math.round(b.radius*100),1,30,1)
        +range('b.intensity','Strength',b.intensity,.05,1,.05)
        +(b.mode==='density'||b.mode==='contrast'?toggle('b.reverse','Reduce instead of increasing',b.reverse):'')
        +(b.mode==='replace'?input('b.char','Replacement character',b.char,12):'')
        +(b.mode==='color'?color('b.color','Brush color',b.color):'')
        +actions(action('undo','Undo','',!b.history.length),action('redo','Redo','',!b.redo.length))
        +actions(action('clear-brush','Clear brush changes','',!b.history.length),action('close-panel','Done painting'));
    },
    export({out,kind,job}) {
      const animated=['video','gif','demo'].includes(kind);
      const types=R.videoTypes();
      const format=(id,name,primary=false,icon='')=>action('export-'+id,name,icon,!!job,primary?'primary-action':'');
      const video=types.mp4?'mp4':types.webm?'webm':null;
      return actions(format('png','Download PNG',true,'export'),format('copy','Copy text',false,'clipboard'))
        +(animated?actions(video?format(video,`Download video (${video.toUpperCase()})`):format('gif','Download GIF')):'')
        +(job?`<div class="export-progress"><progress id="export-progress" value="${job.progress}" max="1" aria-label="Export progress"></progress><span id="export-percent">${Math.round(job.progress*100)}%</span>${action('cancel-export','Cancel')}</div>`:'')
        +options('filetypes','More file types',
          `<div class="formats">${format('txt','Text file')}${format('transparent','Transparent PNG')}${format('html','HTML')}${format('svg','SVG')}${format('json','Save settings')}${animated?(video?format('gif','GIF'):'')+format('zip','PNG sequence'):''}${animated&&types.webm&&video!=='webm'?format('webm','WebM'):''}</div>`)
        +options('save-settings','Size and other download settings',
          select('o.font','Download font',out.font,{current:'Use artwork font',...choices(Object.keys(R.fonts))})
          +select('o.color','Download colors',out.color,{current:'Use artwork colors',...mediaColors})
          +number('o.resolution','Longest side (px)',out.resolution,0,8192,1)
          +range('o.scale','Scale',out.scale,.25,4,.25)
          +note('Set longest side to 0 to use the scale.')
          +toggle('o.transparent','Transparent background',out.transparent)
          +(animated?range('o.fps','Download frames per second',out.fps,1,30,1)+number('o.duration','Length (seconds)',out.duration,0,60,.1)
            +note('Set length to 0 to use the selected clip. Video downloads contain the artwork without audio.')
            +(video?range('o.quality','Video quality',out.quality,.05,1,.05):''):''));
    }
  };

  R.panelNames={import:'Open media',view:'Compare views',playback:'Playback',glyphs:'Characters',process:'Light and color',field:'Paint on the artwork',export:'Save your artwork'};
})();