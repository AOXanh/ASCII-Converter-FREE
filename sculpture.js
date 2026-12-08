(() => {
  const R = window.Refract = {};
  const turn = Math.PI * 2;
  const vertex = `
    attribute vec3 aPoint, aNormal;
    attribute vec2 aUV;
    uniform float uPhase;
    uniform float uAspect;
    varying vec3 vNormal, vPoint;
    varying vec2 vUV;
    vec3 orient(vec3 p) {
      float a = 0.31 + 0.25 * sin(uPhase);
      float b = -0.44 + 0.15 * cos(uPhase);
      float c = -0.24 + 0.17 * sin(uPhase + 0.6);
      p = vec3(p.x, p.y*cos(a)-p.z*sin(a), p.y*sin(a)+p.z*cos(a));
      p = vec3(p.x*cos(b)+p.z*sin(b),p.y,-p.x*sin(b)+p.z*cos(b));
      return vec3(p.x*cos(c)-p.y*sin(c),p.x*sin(c)+p.y*cos(c),p.z);
    }
    void main() {
      vec3 p = orient(aPoint);
      float perspective = 8.8 - p.z;
      gl_Position = vec4(p.x * 3.32 / uAspect, p.y * 2.82, -1.4*p.z, perspective);
      vPoint = p;
      vNormal = orient(aNormal);
      vUV = aUV;
    }`;
  const fragment = `
    precision mediump float;
    varying vec3 vNormal, vPoint;
    varying vec2 vUV;
    void main() {
      float ribs = 76.0 * vUV.x + 5.0 * vUV.y;
      vec3 n = normalize(vNormal);
      vec3 t = normalize(cross(n, vec3(0.24, 0.72, 0.26)));
      n = normalize(n + 0.115*sin(ribs)*t);
      vec3 eye = normalize(vec3(0.0, 0.0, 8.8) - vPoint);
      vec3 key = normalize(vec3(-0.56, 0.79, 0.8));
      vec3 side = normalize(vec3(0.76, -0.1, -0.23));
      float lambert = max(0.0,dot(n,key));
      float secondary = max(0.0,dot(n,side));
      float highlight = pow(max(0.0,dot(n,normalize(eye+key))),19.0);
      float rim = pow(1.0 - max(0.0,dot(n,eye)),2.55);
      float groove = 0.86 + 0.14*cos(ribs);
      float bands = 0.95 + 0.05*sin(21.0*vUV.y - 4.0*vUV.x);
      float value = (0.09+0.68*lambert+0.17*secondary+0.37*highlight+0.21*rim)*groove*bands;
      vec3 tint = mix(vec3(0.59,0.72,0.82),vec3(0.89,1.01,1.04),clamp(value*1.15,0.0,1.0));
      gl_FragColor = vec4(tint*value, 1.0);
    }`;
  const add = (a,b) => a.map((v,i) => v+b[i]);
  const sub = (a,b) => a.map((v,i) => v-b[i]);
  const mul = (a,b) => a.map(v => v*b);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit = v => mul(v,1/Math.hypot(...v));

  function spine(t) {
    const r = 1.66 + 0.52 * Math.cos(3*t);
    return [r*Math.cos(2*t), r*Math.sin(2*t), 0.94*Math.sin(3*t)];
  }

  function mesh() {
    const length = 280, sides = 42;
    const points = [], indices = [];
    for (let i=0; i<=length; i++) {
      const u=i/length*turn, p=spine(u);
      const direction=unit(sub(spine(u+0.001),spine(u-0.001)));
      const a=unit(cross(direction,[0,0,1])), b=cross(direction,a);
      for (let j=0; j<=sides; j++) {
        const v=j/sides*turn, theta=v+u*2;
        const normal=add(mul(a,Math.cos(theta)),mul(b,Math.sin(theta)));
        const r=0.48+0.10*Math.sin(u*3+0.9)+0.018*Math.cos(76*u+5*v);
        points.push(...add(p,mul(normal,r)),...normal,u,v);
      }
    }
    for (let i=0; i<length; i++) {
      for (let j=0; j<sides; j++) {
        const p=i*(sides+1)+j, q=p+sides+1;
        indices.push(p,q,p+1,p+1,q,q+1);
      }
    }
    return [new Float32Array(points),new Uint16Array(indices)];
  }

  function setupGL(gl) {
    function shader(type,code) {
      const handle=gl.createShader(type);
      gl.shaderSource(handle,code);
      gl.compileShader(handle);
      if (!gl.getShaderParameter(handle,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(handle));
      return handle;
    }

    const program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const [points,indices]=mesh();
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,points,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    for (const [name,count,offset] of [['aPoint',3,0],['aNormal',3,12],['aUV',2,24]]) {
      const location=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,count,gl.FLOAT,false,32,offset);
    }
    const phase=gl.getUniformLocation(program,'uPhase');
    gl.uniform1f(gl.getUniformLocation(program,'uAspect'),gl.canvas.width/gl.canvas.height);
    gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0,0,0,0);
    return time => {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(phase,time*turn/16);
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
    };
  }

  function painter(ctx,w,h) {
    return time => {
      ctx.clearRect(0,0,w,h);
      const phase=time*turn/16, points=[];
      for (let i=0; i<460; i++) {
        const u=i/460*turn, p=spine(u);
        const tilt=0.26+Math.sin(phase)*0.22;
        const y=p[1]*Math.cos(tilt)-p[2]*Math.sin(tilt);
        const z=p[1]*Math.sin(tilt)+p[2]*Math.cos(tilt);
        const scale=105*(8.8/(8.8-z)), shift=-0.22;
        const x=p[0]*Math.cos(shift)-y*Math.sin(shift);
        const r=scale*(0.41+0.09*Math.sin(3*u));
        points.push([w/2+x*scale*1.35,h/2-(p[0]*Math.sin(shift)+y*Math.cos(shift))*scale*1.14,z,r,u]);
      }
      points.sort((a,b)=>a[2]-b[2]);
      for (const [x,y,z,r,u] of points) {
        const light=0.75+0.25*Math.cos(u*3+1);
        const shine=ctx.createRadialGradient(x-r*.37,y-r*.42,0,x,y,r);
        const luminance=Math.round(light*214);
        shine.addColorStop(0,`rgb(${luminance-22},${luminance},${Math.min(255,luminance+15)})`);
        shine.addColorStop(.55,'#4e6875');
        shine.addColorStop(.92,'#202d38');
        shine.addColorStop(1,'#354854');
        ctx.fillStyle=shine;
        ctx.beginPath();
        ctx.arc(x,y,r,0,turn);
        ctx.fill();
      }
    };
  }

  R.sculpture = function sculpture() {
    const canvas=document.createElement('canvas');
    canvas.width=900;
    canvas.height=620;
    let draw;
    const gl=canvas.getContext('webgl',{ alpha:true,antialias:true,preserveDrawingBuffer:true });
    if (gl) {
      try { draw=setupGL(gl); } catch (error) { console.warn('Sculpture falls back to Canvas 2D.',error); }
    }
    if (draw) return {canvas,draw};
    const fallback=document.createElement('canvas');
    fallback.width=canvas.width;
    fallback.height=canvas.height;
    return {canvas:fallback,draw:painter(fallback.getContext('2d'),fallback.width,fallback.height)};
  };
})();