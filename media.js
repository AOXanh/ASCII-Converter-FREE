(() => {
  const R=window.Refract;
  const clamp=R.clamp;
  const maxPixels=48_000_000;
  const maxGifBytes=96*1024*1024;
  const maxFile=512*1024*1024;

  function dimensions(width,height) {
    if (!width||!height||width*height>maxPixels) throw Error('Media is empty or exceeds 48 megapixels.');
    return {width,height};
  }

  function eventOf(element,success,failure='error',ms=12000) {
    return new Promise((resolve,reject)=>{
      const clear=()=>{
        clearTimeout(timer);
        element.removeEventListener(success,loaded);
        element.removeEventListener(failure,failed);
      };
      const loaded=()=>{ clear();resolve(); };
      const failed=()=>{ clear();reject(Error('The browser could not decode this media. Try PNG, GIF, MP4, or WebM.')); };
      const timer=setTimeout(()=>{clear();reject(Error('Media decoding timed out. Try a shorter or smaller file.'));},ms);
      element.addEventListener(success,loaded,{once:true});
      element.addEventListener(failure,failed,{once:true});
    });
  }

  async function rasterSvg(file) {
    if (file.size>8*1024*1024) throw Error('SVG files must be below 8 MB.');
    const doc=new DOMParser().parseFromString(await file.text(),'image/svg+xml');
    const root=doc.documentElement;
    if (root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg'||doc.doctype||doc.querySelector('parsererror')) {
      throw Error('This SVG is malformed or uses an unsupported document type.');
    }
    const allowed=new Set(('svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath '+
      'linearGradient radialGradient stop pattern clipPath mask marker title desc filter '+
      'feBlend feColorMatrix feComponentTransfer feFuncR feFuncG feFuncB feFuncA feComposite '+
      'feDropShadow feFlood feGaussianBlur feMerge feMergeNode feOffset feMorphology').split(' '));
    const attributes=new Set(('id viewBox preserveAspectRatio width height x y x1 y1 x2 y2 cx cy fx fy fr r rx ry d points transform '+
      'fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linejoin stroke-linecap stroke-dasharray stroke-dashoffset '+
      'stroke-miterlimit opacity stop-color stop-opacity offset gradientUnits gradientTransform spreadMethod patternUnits '+
      'patternContentUnits patternTransform clip-path clip-rule clipPathUnits mask maskUnits maskContentUnits markerWidth '+
      'markerHeight markerUnits marker-start marker-mid marker-end refX refY orient color vector-effect font-size font-family '+
      'font-weight font-style text-anchor dominant-baseline dx dy rotate textLength lengthAdjust href filter filterUnits primitiveUnits '+
      'in in2 result mode values type slope intercept amplitude exponent tableValues stdDeviation flood-color flood-opacity '+
      'operator k1 k2 k3 k4 radius').split(' '));
    const nodes=[root,...root.querySelectorAll('*')];
    if (nodes.length>35000) throw Error('This SVG contains too many elements. Export a PNG and try again.');
    for (const node of nodes) {
      if (!allowed.has(node.localName)||node.namespaceURI!==root.namespaceURI) { node.remove();continue; }
      for (const attribute of Array.from(node.attributes)) {
        const {name,localName,value,namespaceURI}=attribute;
        if (name==='xmlns'||name==='xmlns:xlink') continue;
        const badUrl=/url\s*\(/i.test(value)&&!/^(?:url\(\s*#[\w:.-]+\s*\))$/i.test(value.trim());
        if (!attributes.has(localName)||badUrl||(localName==='href'&&!/^#[\w:.-]+$/.test(value))||
          /[\\\x00-\x08\x0b\x0c]/.test(value)||
          (namespaceURI&&namespaceURI!=='http://www.w3.org/1999/xlink')) node.removeAttributeNode(attribute);
      }
    }
    const view=(root.getAttribute('viewBox')??'').trim().split(/[\s,]+/).map(Number);
    let w=Number.parseFloat(root.getAttribute('width')),h=Number.parseFloat(root.getAttribute('height'));
    if (!w || root.getAttribute('width')?.endsWith('%')) w=view[2]||1200;
    if (!h || root.getAttribute('height')?.endsWith('%')) h=view[3]||w*.67;
    if (!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0) throw Error('The SVG has invalid dimensions.');
    if (!root.hasAttribute('viewBox')) root.setAttribute('viewBox',`0 0 ${w} ${h}`);
    const ratio=Math.min(1,2600/Math.max(w,h));
    root.setAttribute('width',Math.max(1,Math.round(w*ratio)));
    root.setAttribute('height',Math.max(1,Math.round(h*ratio)));
    return new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'});
  }

  function gifLzw(bytes,minimum,count) {
    if (minimum<2||minimum>8) throw Error('This GIF uses invalid color codes.');
    const clear=1<<minimum, end=clear+1, output=new Uint8Array(count);
    const links=new Uint16Array(4096), values=new Uint8Array(4096), stack=new Uint8Array(4097);
    let next=end+1,size=minimum+1,bit=0,position=0,last=-1,head=0;
    while (bit+size<=bytes.length*8 && position<count) {
      const start=bit>>>3;
      let code=((bytes[start]|(bytes[start+1]<<8)|(bytes[start+2]<<16))>>>(bit&7))&((1<<size)-1);
      bit+=size;
      if (code===clear) { next=end+1;size=minimum+1;last=-1;continue; }
      if (code===end) break;
      if (code>next || (code===next&&last<0)) throw Error('This GIF has invalid frame data.');
      const input=code;
      let index=0;
      if (code===next) { stack[index++]=head;code=last; }
      while (code>=clear) {
        if (code>=next||index>=4096) throw Error('This GIF has a damaged color dictionary.');
        stack[index++]=values[code];
        code=links[code];
      }
      head=code;
      stack[index++]=head;
      while (index>0&&position<count) output[position++]=stack[--index];
      if (last>=0&&next<4096) {
        links[next]=last;
        values[next++]=head;
        if (next===(1<<size)&&size<12) size++;
      }
      last=input;
    }
    if (position<count) throw Error('This GIF frame is truncated.');
    return output;
  }

  function gifFile(buffer,label) {
    const bytes=new Uint8Array(buffer), view=new DataView(buffer);
    let p=0;
    function take(n) {
      if (p+n>bytes.length) throw Error('This GIF is incomplete.');
      const start=p;p+=n;
      return start;
    }
    const byte=()=>bytes[take(1)];
    const word=()=>view.getUint16(take(2),true);
    function blocks(keep=true) {
      const parts=[];
      let total=0,n;
      while ((n=byte())) {
        const start=take(n);
        if (keep) { parts.push(bytes.subarray(start,start+n));total+=n; }
      }
      if (!keep) return;
      const merged=new Uint8Array(total);
      let offset=0;
      for (const chunk of parts) { merged.set(chunk,offset);offset+=chunk.length; }
      return merged;
    }
    const palette=n=>bytes.subarray(take(n*3),p);
    if (!/^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(take(6),p)))) throw Error('Invalid GIF signature.');
    const width=word(),height=word();
    dimensions(width,height);
    if (width*height>12_000_000) throw Error('GIF frame dimensions exceed the 12 megapixel animation limit.');
    const flags=byte(), backgroundIndex=byte();
    byte();
    const global=flags&128?palette(2<<(flags&7)):null;
    const frames=[];
    let duration=0, control={delay:.1,dispose:0,transparent:-1};
    while (p<bytes.length) {
      const marker=byte();
      if (marker===0x3b) break;
      if (marker===0x21) {
        const ext=byte();
        if (ext===0xf9) {
          if (byte()!==4) throw Error('Invalid GIF timing information.');
          const f=byte(), delay=word(), index=byte();
          take(1);
          control={delay:delay===0?.1:delay/100,dispose:(f>>2)&7,transparent:f&1?index:-1};
        } else {
          blocks(false);
        }
        continue;
      }
      if (marker!==0x2c) throw Error('Unrecognized GIF block.');
      const x=word(),y=word(),w=word(),h=word(),f=byte();
      if (!w||!h||x+w>width||y+h>height) throw Error('This GIF has a frame outside the canvas.');
      const colors=f&128?palette(2<<(f&7)):global;
      if (!colors) throw Error('This GIF has no color table.');
      const minimum=byte(), data=blocks();
      frames.push({x,y,w,h,colors,minimum,data,interlace:!!(f&64),time:duration,...control});
      duration+=control.delay;
      control={delay:.1,dispose:0,transparent:-1};
      if (frames.length>12000) throw Error('This GIF exceeds the 12,000-frame limit.');
    }
    if (!frames.length) throw Error('No GIF frames could be decoded.');
    const canvas=R.canvas(width,height), ctx=canvas.getContext('2d',{willReadFrequently:true});
    const patch=R.canvas().getContext('2d');
    let loaded=-1, prior=null;
    const bg=global?.subarray(backgroundIndex*3,backgroundIndex*3+3);
    function fillBackground(x,y,w,h) {
      ctx.clearRect(x,y,w,h);
      if (bg?.length!==3) return;
      ctx.fillStyle=R.rgbString(...bg);
      ctx.fillRect(x,y,w,h);
    }
    function advance(index) {
      const previous=frames[index-1], frame=frames[index];
      if (previous?.dispose===2) {
        const {x,y,w,h,transparent}=previous;
        if (transparent>=0) ctx.clearRect(x,y,w,h);
        else fillBackground(x,y,w,h);
      } else if (previous?.dispose===3&&prior) {
        ctx.putImageData(prior,previous.x,previous.y);
      }
      const {x,y,w,h,colors,minimum,data,transparent,dispose,interlace}=frame;
      prior=dispose===3?ctx.getImageData(x,y,w,h):null;
      const source=gifLzw(data,minimum,w*h);
      const pixels=new ImageData(w,h);
      let offset=0;
      function row(y) {
        for (let x=0;x<w;x++) {
          const index=source[offset++], color=index*3,i=(y*w+x)*4;
          if (index===transparent) continue;
          if (color+2>=colors.length) throw Error('A GIF frame references a missing color.');
          pixels.data[i]=colors[color];
          pixels.data[i+1]=colors[color+1];
          pixels.data[i+2]=colors[color+2];
          pixels.data[i+3]=255;
        }
      }
      if (interlace) {
        for (const [start,step] of [[0,8],[4,8],[2,4],[1,2]]) for (let j=start;j<h;j+=step) row(j);
      } else {
        for (let j=0;j<h;j++) row(j);
      }
      patch.canvas.width=w;
      patch.canvas.height=h;
      patch.putImageData(pixels,0,0);
      ctx.drawImage(patch.canvas,x,y);
      loaded=index;
    }
    function reset() {
      ctx.clearRect(0,0,width,height);
      if (frames[0].transparent<0) fillBackground(0,0,width,height);
      loaded=-1;
      prior=null;
    }
    function indexAt(time) {
      let start=0,end=frames.length;
      while (start+1<end) {
        const middle=(start+end)>>>1;
        if (frames[middle].time<=time) start=middle;
        else end=middle;
      }
      return start;
    }
    function render(time=0) {
      const index=indexAt(time);
      if (index<loaded) reset();
      while (loaded<index) advance(loaded+1);
      return canvas;
    }
    async function seek(time,signal) {
      const target=indexAt(time);
      if (target<loaded) reset();
      while (loaded<target) {
        if (signal?.aborted) throw new DOMException('Cancelled','AbortError');
        advance(loaded+1);
        if (loaded%6===0 && loaded<target) await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    reset();
    render();
    return {kind:frames.length>1?'gif':'image',name:label,width,height,duration:frames.length>1?duration:0,
      frame:render,seek,step:(time,shift)=>frames[clamp(indexAt(time)+shift,0,frames.length-1)].time};
  }

  function videoElement() {
    const video=document.createElement('video');
    video.playsInline=true;
    video.preload='auto';
    return video;
  }

  async function readyVideo(video) {
    if (video.readyState<2) await eventOf(video,'loadeddata');
    return dimensions(video.videoWidth,video.videoHeight);
  }

  async function openVideo(file) {
    const url=URL.createObjectURL(file), video=videoElement();
    function dispose() { video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url); }
    try {
      video.src=url;
      const size=await readyVideo(video);
      if (!Number.isFinite(video.duration)||video.duration<=0) throw Error('The video has no seekable duration.');
      async function seek(time,signal) {
        if (signal?.aborted) throw new DOMException('Cancelled','AbortError');
        const target=clamp(time,0,Math.max(0,video.duration-.001));
        if (Math.abs(video.currentTime-target)<.0005&&!video.seeking&&video.readyState>=2) return;
        const pending=eventOf(video,'seeked','error',4500);
        video.currentTime=target;
        await pending;
      }
      return {kind:'video',name:file.name,file,...size,duration:video.duration,video,frame:()=>video,seek,dispose};
    } catch (error) { dispose();throw error; }
  }

  async function openImage(file,svg) {
    const url=URL.createObjectURL(svg?await rasterSvg(file):file), image=new Image();
    try {
      const ready=eventOf(image,'load');
      image.src=url;
      await ready;
      const size=dimensions(image.naturalWidth,image.naturalHeight);
      const frozen=typeof createImageBitmap==='function'?await createImageBitmap(image).catch(()=>null):null;
      if (!frozen) {
        const scale=Math.min(1,4096/Math.max(size.width,size.height));
        const canvas=R.canvas(Math.max(1,Math.round(size.width*scale)),Math.max(1,Math.round(size.height*scale)));
        canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        return {kind:'image',name:file.name,...size,duration:0,frame:()=>canvas};
      }
      return {kind:'image',name:file.name,...size,duration:0,frame:()=>frozen,dispose:()=>frozen.close()};
    } finally { URL.revokeObjectURL(url); }
  }

  R.openMedia=async file=>{
    if (!file.size) throw Error('This file is empty.');
    if (file.size>maxFile) throw Error('Choose a file smaller than 512 MB.');
    const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
    const signature=String.fromCharCode(...header);
    if (/^GIF8[79]a/.test(signature)) {
      if (file.size>maxGifBytes) throw Error('Choose a GIF smaller than 96 MB.');
      return gifFile(await file.arrayBuffer(),file.name);
    }
    const svg=/\.svg$/i.test(file.name)||file.type==='image/svg+xml';
    if (svg||file.type.startsWith('image/')||/\.(jpe?g|png|webp|bmp|gif|avif|ico)$/i.test(file.name)) return openImage(file,svg);
    if (file.type.startsWith('video/')||/\.(mp4|webm|mov|m4v|ogv|mkv|avi)$/i.test(file.name)) return openVideo(file);
    throw Error('Unsupported file. Choose an image, animated GIF, or a locally playable video.');
  };

  R.openVideo=openVideo;
  R.openCapture=async kind=>{
    const camera=kind==='camera';
    const stream=await (camera?navigator.mediaDevices.getUserMedia({video:true,audio:false}):navigator.mediaDevices.getDisplayMedia({video:true,audio:false}));
    const video=videoElement();
    video.muted=true;
    video.srcObject=stream;
    const dispose=()=>{video.pause();stream.getTracks().forEach(track=>track.stop());video.srcObject=null;};
    try {
      await video.play();
      const size=await readyVideo(video);
      return {kind:'live',name:camera?'Live camera':'Screen capture',...size,duration:0,video,stream,frame:()=>video,dispose};
    } catch (error) { dispose();throw error; }
  };
  R.openDemo=function openDemo() {
    const sculpture=R.sculpture();
    return {kind:'demo',name:'Procedural study',width:sculpture.canvas.width,height:sculpture.canvas.height,duration:16,
      frame(time){ sculpture.draw(time);return sculpture.canvas; }};
  };
  R.decodeGif=gifFile;
})();