(() => {
  const R = window.Refract;
  R.clamp = (n,min=0,max=1) => Math.max(min,Math.min(max,n));
  const clamp=R.clamp;
  R.ramps = {
    Minimal:' .:-=+*#%@',
    Dense:' .·‧,:;!i|/txzcrnuvoO0QWM&#%@',
    Binary:' 01',
    Braille:'⠀⠁⠅⠕⠵⠽⡽⣽⣿',
    Blocks:' ░▒▓█',
    Geometry:' ·◦○◇◈●◆■',
    Custom:' .:-=+*#%@'
  };
  R.fonts = {
    Console:'"Cascadia Mono",Consolas,"Liberation Mono",monospace',
    Typewriter:'"Courier New",Courier,monospace',
    System:'monospace'
  };
  R.defaults = {
    columns:112,rows:0,density:1,aspect:1,scale:1,lineHeight:1,letterSpacing:0,
    preset:'Dense',ramp:R.ramps.Dense,font:'Console',calibrate:false,encoding:'unicode',
    brightness:0,contrast:1.12,gamma:1.06,exposure:0,threshold:0,invert:false,
    color:'grayscale',palette:'Ice',dither:0,edge:0,sharpness:.18,
    background:'#090a0c',foreground:'#e0f3f7',secondary:'#446879',solid:false
  };
  R.palettes = {
    Ice:['#354e63','#638294','#a6c4cc','#edf4f5'],
    Carbon:['#2b3138','#636a71','#a6aeb2','#f1f3f4'],
    Sepia:['#483728','#907251','#cfae83','#f5e5c9'],
    Phosphor:['#173e2c','#317455','#78c487','#d9f6bd']
  };
  R.canvas = (w=1,h=1) => {
    const canvas=document.createElement('canvas');
    canvas.width=w;
    canvas.height=h;
    return canvas;
  };
  R.rgb = color => [1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  R.rgbString = (r,g,b,a=1) => `rgba(${r},${g},${b},${a})`;
  R.escape = value => String(value).replace(/[&<>"']/g,char=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);
  const mask=R.canvas(46,48).getContext('2d',{willReadFrequently:true});
  const glyphCache=new Map();
  const coverageCache=new Map();

  function getGlyphs(settings) {
    const chars=Array.from(settings.ramp.slice(0,180)).filter(char=>{
      const point=char.codePointAt(0);
      return point>=32 && point!==127 && !(point>=0xd800 && point<=0xdfff)
        && !/[\p{Mark}\p{Cf}\p{Zl}\p{Zp}]/u.test(char) && (settings.encoding!=='ascii' || point<=126);
    });
    const glyphs=chars.length>=2?chars:Array.from(R.ramps.Minimal);
    if (!settings.calibrate) return glyphs;
    const font=R.fonts[settings.font];
    function area(char) {
      const key=font+char;
      if (coverageCache.has(key)) return coverageCache.get(key);
      mask.clearRect(0,0,46,48);
      mask.font='36px '+font;
      mask.textAlign='center';
      mask.textBaseline='middle';
      mask.fillText(char,23,24,42);
      const bits=mask.getImageData(0,0,46,48).data;
      let total=0;
      for (let i=3;i<bits.length;i+=4) total+=bits[i];
      if (coverageCache.size>=512) coverageCache.clear();
      coverageCache.set(key,total);
      return total;
    }
    return glyphs.sort((a,b)=>area(a)-area(b));
  }

  function transform(data,w,h,opt,brush) {
    const count=w*h, luma=new Float32Array(count), levels=new Float32Array(count);
    const glyph=new Uint16Array(count), colors=new Uint8ClampedArray(count*4);
    const clip=(n,min=0,max=1)=>Math.max(min,Math.min(max,n));
    const lum=(r,g,b)=>(r*.2126+g*.7152+b*.0722)/255;
    const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
    const gain=2**opt.exposure, gamma=1/opt.gamma;
    for (let i=0;i<count;i++) {
      const p=i*4;
      luma[i]=lum(data[p],data[p+1],data[p+2])*data[p+3]/255;
    }
    for (let y=0;y<h;y++) {
      for (let x=0;x<w;x++) {
        const i=y*w+x, p=i*4;
        const here=luma[i], left=luma[x?i-1:i], right=luma[x<w-1?i+1:i];
        const up=luma[y?i-w:i], down=luma[y<h-1?i+w:i];
        const avg=(left+right+up+down)/4;
        const sharp=brush?brush.sharp[i]:0;
        const edge=Math.min(1,1.85*Math.hypot(right-left,down-up));
        let value=clip(here+(here-avg)*2.2*(opt.sharpness+sharp));
        value=clip(value*gain+opt.brightness);
        value=clip((value-.5)*opt.contrast+.5)**gamma;
        value=value*(1-opt.edge)+edge*opt.edge;
        if (opt.invert) value=1-value;
        if (brush) {
          value+=(value-.5)*brush.contrast[i]+brush.density[i];
          value=value*(1-brush.invert[i])+(1-value)*brush.invert[i];
        }
        if (opt.threshold>0&&value<opt.threshold) value=0;
        levels[i]=clip(value);
        const spread=(bayer[(y%4)*4+x%4]/15-.5)*opt.dither*.32;
        const erased=brush&&brush.erase[i]>.2;
        glyph[i]=erased?0:1+Math.round(clip(value+spread)*(opt.length-1));
        if (!erased&&brush&&brush.replace[i]) glyph[i]=opt.length+brush.replace[i];
        if (erased) continue;
        let r=opt.fg[0],g=opt.fg[1],b=opt.fg[2],alpha=255;
        if (opt.color==='full') {
          const multiplier=(levels[i]+.08)/(here+.08);
          r=clip(data[p]*multiplier,0,255);
          g=clip(data[p+1]*multiplier,0,255);
          b=clip(data[p+2]*multiplier,0,255);
        } else if (opt.color==='palette') {
          [r,g,b]=opt.colors[Math.round(levels[i]*(opt.colors.length-1))];
        } else if (opt.color==='duotone') {
          [r,g,b]=opt.fg.map((channel,j)=>opt.second[j]+(channel-opt.second[j])*levels[i]);
        } else if (opt.color==='grayscale') {
          alpha=Math.round(255*(.47+.53*levels[i]));
        }
        if (brush&&brush.color[i]) {
          const tint=brush.color[i]-1;
          r=tint>>>16;
          g=tint>>>8&255;
          b=tint&255;
          alpha=255;
        }
        colors[p]=r;
        colors[p+1]=g;
        colors[p+2]=b;
        colors[p+3]=alpha;
      }
    }
    return {glyph,colors};
  }

  function brushMap(strokes,w,h,layout,encoding) {
    if (!strokes.length) return null;
    const count=w*h, replaceChars=[];
    const map={
      sharp:new Float32Array(count),contrast:new Float32Array(count),
      density:new Float32Array(count),invert:new Float32Array(count),
      erase:new Float32Array(count),replace:new Uint16Array(count),color:new Uint32Array(count)
    };
    for (const stroke of strokes) {
      const radius=stroke.radius, xRadius=radius*w/layout.width*layout.height, yRadius=radius*h;
      const left=Math.max(0,Math.floor(stroke.x*w-xRadius));
      const right=Math.min(w-1,Math.ceil(stroke.x*w+xRadius));
      const top=Math.max(0,Math.floor(stroke.y*h-yRadius));
      const bottom=Math.min(h-1,Math.ceil(stroke.y*h+yRadius));
      let index=0;
      if (stroke.mode==='replace') {
        const char=encoding==='ascii'&&!/^[\x20-\x7e]$/.test(stroke.char)?'#':stroke.char;
        if (!replaceChars.includes(char)) replaceChars.push(char);
        index=replaceChars.indexOf(char)+1;
      }
      for (let y=top;y<=bottom;y++) {
        for (let x=left;x<=right;x++) {
          const distance=Math.hypot((x+.5-stroke.x*w)/xRadius,(y+.5-stroke.y*h)/yRadius);
          const power=stroke.intensity*Math.max(0,1-distance);
          if (power<=0) continue;
          const i=y*w+x;
          if (stroke.mode==='replace') {
            if (power>.13) map.replace[i]=index;
          } else if (stroke.mode==='color') {
            if (power>.13) map.color[i]=parseInt(stroke.color.slice(1),16)+1;
          } else if (stroke.mode==='invert'||stroke.mode==='erase'||stroke.mode==='sharp') {
            map[stroke.mode][i]=Math.max(map[stroke.mode][i],power);
          } else {
            const amplification=stroke.mode==='density'?.65:1.9;
            map[stroke.mode][i]+=power*amplification*(stroke.reverse?-1:1);
          }
        }
      }
    }
    return {map,replaceChars};
  }

  R.Converter = class Converter {
    constructor(enableWorker=true) {
      this.sample=R.canvas().getContext('2d',{willReadFrequently:true});

      this.request=0;
      try {
        if (!enableWorker || location.protocol==='file:' || typeof Worker==='undefined') return;
        const body=`const transform=${transform.toString()};
          self.onmessage=({data:{id,data,w,h,opt,brush}})=>{
            const result=transform(data,w,h,opt,brush);
            self.postMessage({id,...result},[result.glyph.buffer,result.colors.buffer]);
          };`;
        const url=URL.createObjectURL(new Blob([body],{type:'text/javascript'}));
        this.worker=new Worker(url);
        URL.revokeObjectURL(url);
        this.worker.onerror=event=>{
          event.preventDefault();
          this.worker?.terminate();
          this.worker=null;
          if (this.pending) this.pending(null);
        };
      } catch { this.worker=null; }
    }

    grid(source,settings,strokes,adaptive=1) {
      const {width,height}=source;
      const columns=Math.max(8,Math.round(settings.columns*adaptive*settings.density));
      const font=R.fonts[settings.font]??R.fonts.Console;
      this.sample.font='16px '+font;
      const baseWidth=this.sample.measureText('M').width+settings.letterSpacing;
      const baseHeight=16*settings.lineHeight;
      const rows=clamp(Math.round(settings.rows?settings.rows*adaptive:columns*height/width*baseWidth/baseHeight*settings.aspect),2,320);
      const cellWidth=Math.max(4,baseWidth), cellHeight=baseHeight;
      const layout={width:Math.ceil(columns*cellWidth),height:Math.ceil(rows*cellHeight),cellWidth,cellHeight,fontSize:16*settings.scale,font,columns,rows};
      if (this.sample.canvas.width!==columns || this.sample.canvas.height!==rows) {
        this.sample.canvas.width=columns;
        this.sample.canvas.height=rows;
      } else {
        this.sample.clearRect(0,0,columns,rows);
      }
      this.sample.imageSmoothingEnabled=true;
      this.sample.imageSmoothingQuality='medium';
      this.sample.drawImage(source.image,0,0,columns,rows);
      const data=this.sample.getImageData(0,0,columns,rows).data;
      const chars=getGlyphs(settings);
        const cached=this.lastBrush;
      const key=[columns,rows,layout.width,layout.height,settings.encoding].join(':');
      const brush=cached?.strokes===strokes&&cached.key===key?cached.brush:brushMap(strokes,columns,rows,layout,settings.encoding);
      this.lastBrush={strokes,key,brush};
      const options={
        ...settings,length:chars.length,fg:R.rgb(settings.foreground),second:R.rgb(settings.secondary),
        colors:R.palettes[settings.palette].map(R.rgb)
      };
      return {data,columns,rows,brush,options,layout,chars:[' ',...chars,...(brush?.replaceChars??[])]};
    }

    async convert(source,settings,strokes,adaptive=1,asyncWork=false) {
      const grid=this.grid(source,settings,strokes,adaptive);
      const {data,columns,rows,options,brush,layout,chars}=grid;
      const sync=()=>transform(data,columns,rows,options,brush?.map);
      let result;
      if (this.worker && asyncWork && !this.pending) {
        result=await new Promise(resolve=>{
          const id=++this.request;
          const complete=value=>{this.pending=null;resolve(value);};
          this.pending=complete;
          this.worker.onmessage=event=>{
            if (event.data.id===id) complete(event.data);
          };
          try { this.worker.postMessage({id,data,w:columns,h:rows,opt:options,brush:brush?.map}); }
          catch { complete(null); }
        });
      }
      return {...layout,chars,...(result??sync())};
    }
  };

  function cachedGlyph(char,grid,r,g,b) {
    const width=Math.ceil(grid.cellWidth),height=Math.ceil(grid.cellHeight);
    const key=[char,grid.font,grid.fontSize,grid.cellWidth,grid.cellHeight,r,g,b].join('|');
    if (glyphCache.has(key)) return glyphCache.get(key);
    if (glyphCache.size>=160) glyphCache.delete(glyphCache.keys().next().value);
    const canvas=R.canvas(width,height), ctx=canvas.getContext('2d');
    ctx.textBaseline='middle';
    ctx.textAlign='center';
    ctx.font=`${grid.fontSize}px ${grid.font}`;
    ctx.fillStyle=R.rgbString(r,g,b);
    ctx.fillText(char,width/2,height/2,grid.cellWidth);
    glyphCache.set(key,canvas);
    return canvas;
  }

  R.paint = function paint(ctx,grid,settings,options={}) {
    const {columns,rows,cellWidth,cellHeight,fontSize,font,chars,glyph,colors,width,height}=grid;
    const scale=options.scale??1;
    ctx.save();
    ctx.scale(scale,scale);
    ctx.clearRect(0,0,width,height);
    if (options.background??settings.solid) {
      ctx.fillStyle=settings.background;
      ctx.fillRect(0,0,width,height);
    }
    ctx.textBaseline='middle';
    ctx.textAlign='center';
    ctx.font=`${fontSize}px ${font}`;
    const fixed=options.fast && fontSize<=cellHeight && (settings.color==='grayscale'||settings.color==='mono');
    for (let y=0;y<rows;y++) {
      for (let x=0;x<columns;x++) {
        const i=y*columns+x, char=chars[glyph[i]];
        if (!char || char===' ' || char==='\u2800') continue;
        const p=i*4, r=colors[p],g=colors[p+1],b=colors[p+2],a=colors[p+3]/255;
        if (fixed) {
          ctx.globalAlpha=a;
          ctx.drawImage(cachedGlyph(char,grid,r,g,b),x*cellWidth,y*cellHeight,cellWidth,cellHeight);
        } else {
          ctx.fillStyle=R.rgbString(r,g,b,a);
          ctx.fillText(char,(x+.5)*cellWidth,(y+.5)*cellHeight,cellWidth);
        }
      }
    }
    ctx.restore();
  };

  R.asText = grid => {
    const lines=[];
    for (let y=0;y<grid.rows;y++) {
      let row='';
      for (let x=0;x<grid.columns;x++) row+=grid.chars[grid.glyph[y*grid.columns+x]]??' ';
      lines.push(row);
    }
    return lines.join('\n');
  };
})();