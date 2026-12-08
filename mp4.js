(() => {
  const R=window.Refract;
  const utf8=new TextEncoder();
  const bytes=(...values)=>Uint8Array.from(values);
  const zeros=length=>new Uint8Array(length);
  const words=(...values)=>bytes(...values.flatMap(value=>[value>>>8&255,value&255]));
  const dwords=(...values)=>bytes(...values.flatMap(value=>[value>>>24,value>>>16&255,value>>>8&255,value&255]));
  const string=value=>utf8.encode(value);
  const matrix=dwords(0x10000,0,0,0,0x10000,0,0,0,0x40000000);
  const timeScale=1_000_000;

  function box(type,...parts) {
    const content=new Blob(parts);
    return new Blob([dwords(content.size+8),string(type),content]);
  }

  function full(type,flags,...parts) {
    return box(type,dwords(flags),...parts);
  }

  function sampleTable(chunks,width,height,description,initialOffset,duration) {
    const times=[], sizes=[], sync=[];
    for (let index=0;index<chunks.length;index++) {
      const frame=chunks[index], next=chunks[index+1];
      sizes.push(frame.byteLength);
      if (frame.type==='key') sync.push(index+1);
      const difference=(next?next.timestamp:duration)-frame.timestamp;
      if (difference<1) throw Error('The H.264 encoder returned frames out of timestamp order.');
      const last=times[times.length-1];
      if (last?.[1]===difference) last[0]++;
      else times.push([1,difference]);
    }
    const avc1=box('avc1',zeros(6),words(1),zeros(16),words(width,height),dwords(0x00480000,0x00480000,0),
      words(1),zeros(32),words(24,0xffff),box('avcC',description));
    return box('stbl',
      full('stsd',0,dwords(1),avc1),
      full('stts',0,dwords(times.length),...times.map(([count,delta])=>dwords(count,delta))),
      full('stsc',0,dwords(1,1,chunks.length,1)),
      full('stsz',0,dwords(0,sizes.length),...sizes.map(size=>dwords(size))),
      full('stco',0,dwords(1,initialOffset)),
      full('stss',0,dwords(sync.length),...sync.map(index=>dwords(index))));
  }

  R.muxMp4=function muxMp4(chunks,width,height,_fps,seconds,description) {
    if (!description) throw Error('The H.264 encoder did not provide MP4 configuration data.');
    const duration=Math.round(seconds*timeScale);
    const type=box('ftyp',string('isom'),dwords(512),string('isomiso2avc1mp41'));
    const data=box('mdat',...chunks.map(chunk=>{
      const frame=new Uint8Array(chunk.byteLength);
      chunk.copyTo(frame);
      return frame;
    }));
    const sample=sampleTable(chunks,width,height,description,type.size+8,duration);
    const mediaHeader=full('mdhd',0,dwords(0,0,timeScale,duration),words(0x55c4,0));
    const handler=full('hdlr',0,dwords(0),string('vide'),zeros(12),string('ASCII Converter\0'));
    const location=box('dinf',full('dref',0,dwords(1),full('url ',1)));
    const mediaInfo=box('minf',full('vmhd',1,zeros(8)),location,sample);
    const media=box('mdia',mediaHeader,handler,mediaInfo);
    const trackHeader=full('tkhd',7,dwords(0,0,1,0,duration),zeros(16),matrix,dwords(width*65536,height*65536));
    const movieHeader=full('mvhd',0,dwords(0,0,timeScale,duration,0x10000),words(0x100,0),zeros(8),matrix,zeros(24),dwords(2));
    const movie=box('moov',movieHeader,box('trak',trackHeader,media));
    return new Blob([type,data,movie],{type:'video/mp4'});
  };
})();