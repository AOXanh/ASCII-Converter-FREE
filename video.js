(() => {
  const R=window.Refract;
  const utf8=new TextEncoder();

  function toBytes(value,min=1) {
    const parts=[];
    while (value>=1 || parts.length<min) {
      parts.unshift(value%256);
      value=Math.floor(value/256);
    }
    return Uint8Array.from(parts);
  }

  function element(id,...children) {
    const size=children.reduce((sum,child)=>sum+child.size,0);
    let sizeBytes=1;
    while (size>=2**(sizeBytes*7)-1) sizeBytes++;
    return new Blob([toBytes(id),toBytes(size+2**(sizeBytes*7),sizeBytes),...children]);
  }

  const raw=data=>new Blob([data]);
  const number=(id,value)=>element(id,raw(toBytes(value)));
  const string=(id,value)=>element(id,raw(utf8.encode(value)));
  function decimal(id,value) {
    const bytes=new DataView(new ArrayBuffer(8));
    bytes.setFloat64(0,value);
    return element(id,raw(bytes));
  }

  function webm(chunks,width,height,fps,duration) {
    const header=element(0x1a45dfa3,
      number(0x4286,1),number(0x42f7,1),number(0x42f2,4),number(0x42f3,8),string(0x4282,'webm'),
      number(0x4287,4),number(0x4285,2));
    const info=element(0x1549a966,number(0x2ad7b1,1_000_000),decimal(0x4489,duration*1000),
      string(0x4d80,'ASCII Converter'),string(0x5741,'ASCII Converter'));
    const tracks=element(0x1654ae6b,element(0xae,number(0xd7,1),number(0x73c5,1),number(0x83,1),
      string(0x86,'V_VP8'),number(0x23e383,Math.round(1_000_000_000/fps)),
      element(0xe0,number(0xb0,width),number(0xba,height))));
    const clusters=[], cuePoints=[];
    let offset=info.size+tracks.size, first=0, blocks=[];
    function flush() {
      if (!blocks.length) return;
      const cluster=element(0x1f43b675,number(0xe7,first),...blocks);
      cuePoints.push(element(0xbb,number(0xb3,first),element(0xb7,number(0xf7,1),number(0xf1,offset))));
      clusters.push(cluster);
      offset+=cluster.size;
      blocks=[];
    }
    for (const chunk of chunks) {
      const timestamp=Math.round(chunk.timestamp/1000);
      if (chunk.type==='key'||timestamp-first>32000) {
        flush();
        first=timestamp;
      }
      const relative=timestamp-first;
      const signature=Uint8Array.of(0x81,relative>>>8&255,relative&255,chunk.type==='key'?0x80:0);
      const bytes=new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      blocks.push(element(0xa3,raw(signature),raw(bytes)));
    }
    flush();
    const cues=element(0x1c53bb6b,...cuePoints);
    return new Blob([header,element(0x18538067,info,tracks,...clusters,cues)],{type:'video/webm'});
  }

  function config(type,width,height,fps,quality=.65) {
    const shared={width,height,framerate:fps,bitrate:Math.round((.3+quality*6)*1_000_000),latencyMode:'realtime'};
    if (type==='mp4') return {...shared,codec:'avc1.420028',avc:{format:'avc'}};
    return {...shared,codec:'vp8',hardwareAcceleration:'prefer-software'};
  }

  R.offlineVideoTypes={webm:false,mp4:false};
  if (window.VideoEncoder && window.VideoFrame) {
    for (const type of Object.keys(R.offlineVideoTypes)) {
      VideoEncoder.isConfigSupported(config(type,320,240,24))
        .then(({supported})=>{R.offlineVideoTypes[type]=supported;})
        .catch(()=>{});
    }
  }

  R.encodeVideo=async function encodeVideo(type,canvas,paint,duration,fps,quality,progress,signal) {
    const options=config(type,canvas.width,canvas.height,fps,quality);
    if (!(await VideoEncoder.isConfigSupported(options)).supported) throw Error('The local encoder does not support this resolution and frame rate.');
    const chunks=[];
    let failure, description;
    const encoder=new VideoEncoder({
      output(chunk,metadata){
        description??=metadata?.decoderConfig?.description;
        chunks.push(chunk);
      },
      error:error=>{failure=error;}
    });
    const count=Math.ceil(fps*duration), interval=Math.round(fps*2);
    try {
      encoder.configure(options);
      for (let i=0;i<count;i++) {
        if (signal.aborted) throw new DOMException('Cancelled','AbortError');
        if (failure) throw failure;
        if (i) await paint(i/fps);
        const timestamp=Math.round(i/fps*1_000_000);
        const end=Math.round(Math.min(duration,(i+1)/fps)*1_000_000);
        const frame=new VideoFrame(canvas,{timestamp,duration:Math.max(1,end-timestamp),alpha:'discard'});
        try { encoder.encode(frame,{keyFrame:i%interval===0}); }
        finally { frame.close(); }
        if (encoder.encodeQueueSize>4) await encoder.flush();
        progress((i+1)/count);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      await encoder.flush();
      if (failure) throw failure;
      if (signal.aborted) throw new DOMException('Cancelled','AbortError');
      if (!chunks.length) throw Error('The local encoder produced an empty stream.');
      const mux=type==='mp4'?R.muxMp4:webm;
      return mux(chunks,canvas.width,canvas.height,fps,duration,description);
    } finally {
      if (encoder.state!=='closed') encoder.close();
    }
  };
})();