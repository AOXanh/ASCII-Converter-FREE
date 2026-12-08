(() => {
  const R=window.Refract;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const encoder=new TextEncoder();
  const abort=signal=>{
    if (signal?.aborted) throw new DOMException('Export cancelled','AbortError');
  };
  const byteWords=(...values)=>values.flatMap(n=>[n&255,n>>>8&255]);

  R.download=(blob,name)=>{
    const a=document.createElement('a'), url=URL.createObjectURL(blob);
    a.href=url;
    a.download=name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),20_000);
  };

  function svgOutput(grid,settings,options) {
    const {width,height,cellWidth,cellHeight,fontSize,font,columns,rows,glyph,chars,colors}=grid;
    const out=[`<svg xmlns="http://www.w3.org/2000/svg" width="${options.width}" height="${options.height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="ASCII Converter artwork">`];
    if (!options.transparent) out.push(`<rect width="100%" height="100%" fill="${settings.background}"/>`);
    out.push(`<g font-family="${R.escape(font)}" font-size="${fontSize}" text-anchor="middle">`);
    for (let y=0;y<rows;y++) {
      const baseline=((y+.5)*cellHeight+fontSize*.33).toFixed(3);
      for (let x=0;x<columns;x++) {
        const index=y*columns+x, char=chars[glyph[index]], p=index*4;
        if (!char||char===' '||char==='\u2800') continue;
        const color=`rgb(${colors[p]},${colors[p+1]},${colors[p+2]})`;
        out.push(`<text x="${((x+.5)*cellWidth).toFixed(3)}" y="${baseline}" fill="${color}" fill-opacity="${(colors[p+3]/255).toFixed(3)}">${R.escape(char)}</text>`);
      }
    }
    out.push('</g></svg>');
    return out.join('');
  }

  function imageBlob(canvas) {
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('The browser could not write a PNG.')),'image/png'));
  }

  function outputSize(grid,opt,animated=false) {
    const max=animated?1280:8192;
    let scale=opt.resolution?opt.resolution/Math.max(grid.width,grid.height):opt.scale;
    scale=Math.min(scale,max/grid.width,max/grid.height,Math.sqrt((animated?1_500_000:32_000_000)/(grid.width*grid.height)));
    return {scale,width:Math.max(2,Math.round(grid.width*scale)),height:Math.max(2,Math.round(grid.height*scale)),transparent:opt.transparent};
  }

  R.staticExport=async (type,grid,settings,opt)=>{
    if (type==='txt') return new Blob([R.asText(grid)],{type:'text/plain;charset=utf-8'});
    if (type==='json') return new Blob([JSON.stringify({studio:'ASCII Converter',version:1,settings},null,2)],{type:'application/json'});
    const frame=outputSize(grid,opt);
    if (type==='svg'||type==='html') {
      const svg=svgOutput(grid,settings,frame);
      if (type==='svg') return new Blob([svg],{type:'image/svg+xml'});
      return new Blob(['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ASCII Converter</title><style>html{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#090a0c}svg{display:block;max-width:100%;height:auto}</style>',svg],{type:'text/html'});
    }
    const canvas=R.canvas(frame.width,frame.height);
    R.paint(canvas.getContext('2d'),grid,settings,{scale:frame.scale,background:!(frame.transparent||type==='transparent')});
    return imageBlob(canvas);
  };

  function makeGif(width,height,transparent) {
    const table=new Uint8Array(768);
    for (let r=0;r<6;r++) {
      for (let g=0;g<7;g++) {
        for (let b=0;b<6;b++) {
          const index=(r*42+g*6+b)*3;
          table[index]=r*51;
          table[index+1]=Math.round(g*255/6);
          table[index+2]=b*51;
        }
      }
    }
    const chunks=[encoder.encode('GIF89a'),Uint8Array.of(...byteWords(width,height),0xf7,transparent?255:0,0),
      table,Uint8Array.of(0x21,0xff,11),encoder.encode('NETSCAPE2.0'),Uint8Array.of(3,1,0,0,0)];
    const indices=new Uint8Array(width*height);
    return {
      add(ctx,delay){
        const rgba=ctx.getImageData(0,0,width,height).data;
        for (let i=0;i<indices.length;i++) {
          const p=i*4;
          indices[i]=transparent&&rgba[p+3]<110?255:
            Math.round(rgba[p]/51)*42+Math.round(rgba[p+1]*6/255)*6+Math.round(rgba[p+2]/51);
        }
        const dictionary=new Map();
        const encoded=new Uint8Array(Math.ceil((indices.length*1.01+8)*9/8));
        let next=258, bits=0,value=0, length=0,prefix=indices[0];
        function code(number) {
          value|=number<<bits;
          bits+=9;
          while (bits>=8) { encoded[length++]=value&255;value>>>=8;bits-=8; }
        }
        code(256);
        for (let i=1;i<indices.length;i++) {
          const key=prefix*256+indices[i], found=dictionary.get(key);
          if (found!==undefined) { prefix=found;continue; }
          code(prefix);
          if (next<511) dictionary.set(key,next++);
          else { code(256);dictionary.clear();next=258; }
          prefix=indices[i];
        }
        code(prefix);
        code(257);
        if (bits) encoded[length++]=value;
        chunks.push(Uint8Array.of(0x21,0xf9,4,transparent?9:4,...byteWords(delay),255,0,
          0x2c,0,0,0,0,...byteWords(width,height),0,8));
        for (let start=0;start<length;start+=255) {
          const packet=encoded.subarray(start,Math.min(start+255,length));
          chunks.push(Uint8Array.of(packet.length),packet);
        }
        chunks.push(Uint8Array.of(0));
      },
      finish(){ return new Blob([...chunks,Uint8Array.of(0x3b)],{type:'image/gif'}); }
    };
  }

  const crcTable=Uint32Array.from({length:256},(_,index)=>{
    let crc=index;
    for (let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    return crc;
  });
  function makeZip() {
    const chunks=[],central=[];
    let offset=0,count=0,centralSize=0;
    return {
      async add(blob,name){
        const path=encoder.encode(name),data=new Uint8Array(await blob.arrayBuffer());
        if (offset+data.length>240*1024*1024) throw Error('The PNG sequence exceeds 240 MB. Reduce duration, frame rate, or resolution.');
        let crc=0xffffffff;
        for (const value of data) crc=(crc>>>8)^crcTable[(crc^value)&255];
        crc^=0xffffffff;
        const local=new Uint8Array(30+path.length), localView=new DataView(local.buffer);
        const directory=new Uint8Array(46+path.length), directoryView=new DataView(directory.buffer);
        localView.setUint32(0,0x04034b50,true);
        localView.setUint16(4,20,true);
        localView.setUint16(12,33,true);
        localView.setUint32(14,crc,true);
        localView.setUint32(18,data.length,true);
        localView.setUint32(22,data.length,true);
        localView.setUint16(26,path.length,true);
        local.set(path,30);
        directoryView.setUint32(0,0x02014b50,true);
        directoryView.setUint16(4,20,true);
        directoryView.setUint16(6,20,true);
        directoryView.setUint16(14,33,true);
        directoryView.setUint32(16,crc,true);
        directoryView.setUint32(20,data.length,true);
        directoryView.setUint32(24,data.length,true);
        directoryView.setUint16(28,path.length,true);
        directoryView.setUint32(42,offset,true);
        directory.set(path,46);
        chunks.push(local,data);
        central.push(directory);
        centralSize+=directory.length;
        offset+=local.length+data.length;
        count++;
      },
      finish(){
        const end=new DataView(new ArrayBuffer(22));
        end.setUint32(0,0x06054b50,true);
        end.setUint16(8,count,true);
        end.setUint16(10,count,true);
        end.setUint32(12,centralSize,true);
        end.setUint32(16,offset,true);
        return new Blob([...chunks,...central,end.buffer],{type:'application/zip'});
      }
    };
  }

  R.videoTypes=()=>{
    const mp4=R.offlineVideoTypes.mp4;
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return {webm:R.offlineVideoTypes.webm,mp4};
    const webm=['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm'].find(type=>MediaRecorder.isTypeSupported(type));
    return {webm:webm||R.offlineVideoTypes.webm,mp4};
  };

  async function record(canvas,ctx,paint,opt,options,elapsed) {
    const {type,duration,signal,progress,fps}=options, chunks=[];
    const stream=canvas.captureStream(fps), track=stream.getVideoTracks()[0];
    let recorder;
    try {
      if (!track) throw Error('This browser cannot capture the artwork canvas.');
      recorder=new MediaRecorder(stream,{mimeType:R.videoTypes()[type],videoBitsPerSecond:Math.round((1+opt.quality*11)*1_000_000)});
      const finished=new Promise((resolve,reject)=>{
        recorder.ondataavailable=event=>{if (event.data.size) chunks.push(event.data);};
        recorder.onstop=resolve;
        recorder.onerror=()=>reject(Error('The local video encoder failed. Try a lower resolution or export GIF.'));
      });
      finished.catch(()=>{});
      recorder.start(200);
      track.requestFrame?.();
      await paint(0,ctx);
      const start=performance.now();
      const number=Math.ceil(duration*fps);
      for (let i=1;i<number;i++) {
        abort(signal);
        if (recorder.state==='inactive') { await finished;throw Error('The local video encoder stopped early.'); }
        await elapsed(start+i*1000/fps-performance.now(),signal);
        const target=Math.max(i,Math.floor((performance.now()-start)*fps/1000));
        if (target>=number) break;
        i=target;
        track.requestFrame?.();
        await paint(i/fps,ctx);
        progress(Math.min(.99,(i+1)/number));
      }
      await elapsed(start+duration*1000-performance.now(),signal);
      if (recorder.state!=='inactive') recorder.stop();
      await finished;
      if (!chunks.length) throw Error('The encoder produced an empty video.');
      return new Blob(chunks,{type:recorder.mimeType});
    } finally {
      if (recorder&&recorder.state!=='inactive') recorder.stop();
      stream.getTracks().forEach(item=>item.stop());
    }
  }

  R.animatedExport=async (type,source,settings,strokes,opt,range,progress,signal)=>{
    abort(signal);
    const start=range.start, duration=Math.min(range.end-start,opt.duration||Infinity);
    const fps=opt.fps, count=Math.max(1,Math.ceil(duration*fps));
    if (duration<=0) throw Error('Set a positive export duration.');
    if (duration>60||count>1440) throw Error('Choose a clip of up to 60 seconds and 1,440 frames.');
    const clip=source.kind==='video'?await R.openVideo(source.file):source;
    const converter=new R.Converter(false);
    try {
      async function gridAt(time) {
        abort(signal);
        await clip.seek?.(start+time,signal);
        abort(signal);
        return converter.convert({image:clip.frame(start+time),width:clip.width,height:clip.height},settings,strokes);
      }
      const first=await gridAt(0), frame=outputSize(first,opt,true);
      if (type==='webm'||type==='mp4') {
        frame.width+=frame.width%2;
        frame.height+=frame.height%2;
      }
      if (type==='gif'&&frame.width*frame.height*count>120_000_000) {
        throw Error('This GIF is too large to encode locally. Reduce resolution, frame rate, or duration.');
      }
      const canvas=R.canvas(frame.width,frame.height), ctx=canvas.getContext('2d',{willReadFrequently:type==='gif'});
      const transparent=frame.transparent&&(type==='gif'||type==='zip');
      function paintGrid(grid,target) {
        R.paint(target,grid,settings,{scale:frame.scale,background:!transparent,fast:true});
      }
      paintGrid(first,ctx);
      if (R.offlineVideoTypes[type]) {
        try {
          return await R.encodeVideo(type,canvas,async time=>paintGrid(await gridAt(time),ctx),duration,fps,opt.quality,progress,signal);
        } catch (error) {
          if (error.name==='AbortError'||type!=='webm'||typeof R.videoTypes().webm!=='string') throw error;
          progress(0);
        }
      }
      if (type==='mp4') throw Error('The local H.264 encoder is unavailable.');
      if (type==='webm') {
        const elapsed=async (ms,signal)=>{
          while (ms>0) {
            const pause=Math.min(ms,75);
            await sleep(pause);
            abort(signal);
            ms-=pause;
          }
        };
        return await record(canvas,ctx,async (time,target)=>paintGrid(await gridAt(time),target),opt,
          {type,duration,signal,progress,fps},elapsed);
      }
      const gif=type==='gif'?makeGif(frame.width,frame.height,transparent):null;
      const zip=type==='zip'?makeZip():null;
      for (let i=0;i<count;i++) {
        abort(signal);
        if (i) paintGrid(await gridAt(i/fps),ctx);
        if (gif) {
          const startTime=Math.round(i*100/fps);
          const endTime=Math.round(Math.min(duration,(i+1)/fps)*100);
          gif.add(ctx,Math.max(1,endTime-startTime));
        } else {
          await zip.add(await imageBlob(canvas),`frame-${String(i+1).padStart(4,'0')}.png`);
        }
        progress((i+1)/count);
        await sleep(0);
      }
      abort(signal);
      return gif?gif.finish():zip.finish();
    } finally {
      if (clip!==source) clip.dispose();
    }
  };
  R.makeGif=makeGif;
})();