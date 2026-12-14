// A lathed resin sticker with a domed face, foil print, and a thin adhesive backing.
(() => {
  const canvas = document.querySelector('#model');
  const area = canvas.parentElement;
  const control = document.querySelector('#pause');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl', {alpha:true, antialias:true, powerPreference:'low-power'});
  if (!gl) return;
  const vertex = `
    attribute vec3 position, normal;
    uniform vec3 spin;
    uniform float aspect;
    varying vec3 N, P, local;
    void main() {
      vec3 c=cos(spin),s=sin(spin);
      mat3 rx=mat3(1.,0.,0., 0.,c.x,s.x, 0.,-s.x,c.x);
      mat3 ry=mat3(c.y,0.,-s.y, 0.,1.,0., s.y,0.,c.y);
      mat3 rz=mat3(c.z,s.z,0., -s.z,c.z,0., 0.,0.,1.);
      mat3 m=rz*ry*rx;
      local=position; P=m*position; N=m*normal;
      float w=1.0-P.z*0.115;
      gl_Position=vec4(P.x*.862/aspect,P.y*.862,-P.z*.45,w);
    }`;
  const fragment = `
    precision highp float;
    uniform sampler2D ink;
    varying vec3 N, P, local;
    float light(float d,float softness){return exp(-d*d*softness);}
    void main(){
      vec3 n=normalize(N), eye=normalize(vec3(0.,0.,8.7)-P);
      vec3 ref=reflect(-eye,n);
      float rim=pow(1.-max(0.,dot(n,eye)),3.);
      vec2 uv=local.xy*vec2(.5,-.5)+.5;
      vec3 paint=texture2D(ink,uv).rgb;
      float radius=length(local.xy);
      float edge=smoothstep(.948,.994,radius);
      float illumination=clamp(.65+n.y*.35-n.x*.3+local.y*.14-local.x*.08,.4,1.3);
      float studio=light(ref.x+.48*ref.y+.13,8.)*.19+light(ref.y-.74,11.)*.09;
      float strip=light(ref.x+.6*ref.y+.32,350.);
      vec3 color=paint*illumination+vec3(.91,.97,1.)*studio;
      color+=vec3(.55,.65,.73)*edge*(strip+.19*light(ref.y-.5,20.));
      color+=vec3(.48,.52,.56)*rim;
      color+=vec3(.065,.075,.08)*light(radius-.927,190000.);
      if(local.z<-.012) {
        color=vec3(.048,.054,.06)+vec3(.51,.54,.56)*light(n.x+.65,50.)*.44;
        color+=vec3(.15)*light(n.x-.42,18.);
        color+=vec3(.70,.97,.18)*light(local.z+.031,26000.)*(.54+n.x*.34);
      }
      // A quiet graphite reverse with a metallic antenna motif, never mirrored lettering.
      if(local.z < -.051 && local.z > -.054 && radius < .97) {
        float rings=light(sin(radius*65.0),9.0)*smoothstep(.59,.62,radius)*(1.-smoothstep(.803,.822,radius));
        float chip=1.-smoothstep(.057,.062,max(abs(local.x),abs(local.y)));
        float lead=(1.-smoothstep(.004,.008,abs(local.y)))*step(0.,local.x)*step(local.x,.627);
        vec3 carbon=vec3(.11,.12,.13)+(min(paint.r,.15)-.11)*.19;
        color=carbon+studio*.86+vec3(.52,.61,.29)*(.48+strip*.46)*max(rings,max(chip,lead));
        color+=vec3(.15)*light(radius-.93,170000.);
      }
      gl_FragColor=vec4(color,1.);
    }`;
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  function geometry(program) {
    const data = [];
    const profile = [[0,.073,0],[.45,.07,.012],[.8,.061,.045],[.935,.053,.08]];
    for (let j=0;j<=16;j++) {
      const t=j*Math.PI/32;
      profile.push([.947+.053*Math.sin(t),.053*Math.cos(t),t]);
    }
    profile.push([1,-.011,1.57],[.994,-.021,1.64],[.993,-.042,1.65],[.986,-.049,2.4],[.97,-.052,3.14],[0,-.052,3.14]);
    function point(index, step) {
      const [radius,z,t]=profile[index], a=step*Math.PI/96;
      const x=Math.cos(a),y=Math.sin(a);
      data.push(radius*x,radius*y,z,x*Math.sin(t),y*Math.sin(t),Math.cos(t));
    }
    for (let i=1;i<profile.length;i++) {
      for (let j=0;j<192;j++) {
        point(i-1,j);point(i,j);point(i,j+1);
        point(i-1,j);point(i,j+1);point(i-1,j+1);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
    ['position','normal'].forEach((name,index)=>{
      const loc=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,3,gl.FLOAT,false,24,index*12);
    });
    return data.length/6;
  }
  function print() {
    const art=document.createElement('canvas');
    art.width=art.height=1024;
    const c=art.getContext('2d');
    const grain=c.createImageData(1024,1024);
    for(let i=0;i<grain.data.length;i+=4) {
      const k=18+Math.random()*18;
      grain.data[i]=k;grain.data[i+1]=k+1;grain.data[i+2]=k+4;grain.data[i+3]=255;
    }
    c.putImageData(grain,0,0);
    c.lineCap='round';
    c.lineWidth=38;
    c.strokeStyle='#c2ff39';
    for(let j=0;j<4;j++) {
      c.beginPath();
      c.arc(276,397,110+j*93,-.61,.61);
      c.stroke();
    }
    c.textAlign='center';c.font='bold 124px Arial, sans-serif';
    c.fillStyle='#f7f8f2';c.fillText('onetap.by',512,751);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,art);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  }
  const prog=gl.createProgram();
  try {
    gl.attachShader(prog,shader(gl.VERTEX_SHADER,vertex));
    gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog,gl.LINK_STATUS)) return;
    gl.useProgram(prog);
  } catch {return;}
  const count=geometry(prog);
  print();
  gl.enable(gl.DEPTH_TEST);
  const spin = gl.getUniformLocation(prog, 'spin');
  const aspect = gl.getUniformLocation(prog, 'aspect');
  const fullTurn = 2 * Math.PI;
  const periodMs = 12000;
  let frame = 0;
  let previous = null;
  let elapsed = 0;
  let paused = reduced.matches;
  let visible = true;

  function request() {
    if (!frame && visible && !document.hidden && !gl.isContextLost()) {
      frame = requestAnimationFrame(draw);
    }
  }

  function draw(now) {
    frame = 0;
    if (paused || !visible || document.hidden) previous = null;
    if (previous !== null) elapsed = (elapsed + Math.min(now - previous, 64)) % periodMs;
    previous = paused ? null : now;
    const phase = fullTurn * elapsed / periodMs;
    // Rotate continuously, spending more of each turn on the printed face.
    const angle = .36 + phase - .38 * Math.sin(phase);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(spin, -.48, angle, .19);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    if (!paused) request();
  }

  function resize() {
    if (!area.clientWidth || !area.clientHeight) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 1250 / area.clientWidth);
    canvas.width = Math.round(area.clientWidth * dpr);
    canvas.height = Math.round(area.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(aspect, canvas.width / canvas.height);
    request();
  }

  function pause(state) {
    paused = state;
    previous = null;
    control.classList.toggle('still', paused);
    control.setAttribute('aria-label', paused ? 'Включить вращение' : 'Приостановить вращение');
    request();
  }

  function syncVisibility() {
    previous = null;
    if (!visible || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else request();
  }

  control.onclick = () => pause(!paused);
  reduced.addEventListener('change', () => pause(reduced.matches));
  canvas.addEventListener('webglcontextlost', () => {
    area.classList.remove('live');
    cancelAnimationFrame(frame);
    frame = 0;
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVisibility();
  }).observe(area);
  new ResizeObserver(resize).observe(area);
  document.addEventListener('visibilitychange', syncVisibility);
  area.classList.add('live');
  resize();
  pause(paused);
})();
