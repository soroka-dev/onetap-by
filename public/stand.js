// Dimensions in millimetres. Positive z points out of the printed side.
const viewer = document.querySelector('[data-viewer]');
const canvas = document.querySelector('#stand-model');
const still = viewer.querySelector('.stand-still');
const controls = viewer.querySelector('.turns');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// Each quarter of the SVG is a flat, orthographic 90 × 50 mm design.
const prints = { contrast: [0,0], menu: [1,0], social: [0,1], promo: [1,1] };
const restAngle = -.18;

const vertex = `
  attribute vec3 position;
  attribute vec3 normal;
  attribute float material;
  uniform vec2 angle;
  uniform vec2 scale;
  varying vec3 point, local, N;
  varying float kind;

  void main() {
    vec2 c = cos(angle), s = sin(angle);
    mat3 yaw = mat3(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x);
    mat3 pitch = mat3(1.,0.,0., 0.,c.y,s.y, 0.,-s.y,c.y);
    local = position;
    kind = material;
    point = pitch * yaw * (position - vec3(0.,32.,0.));
    N = pitch * yaw * normal;
    float w = 1. - point.z / 520.;
    gl_Position = vec4(point.xy * scale + vec2(0.,.14*w), -point.z / 220., w);
  }`;

const fragment = `
  precision highp float;
  varying vec3 point, local, N;
  varying float kind;
  uniform sampler2D art, grain;
  uniform vec2 quadrant;

  vec3 artwork() {
    vec2 uv = vec2(local.x / 90. + .5, (36.5 - local.y) / 50. + .5);
    return texture2D(art, (quadrant + clamp(uv,.004,.996)) * .5, -.8).rgb;
  }

  float noiseAt(vec2 xy) {
    return texture2D(grain,xy / 256.).r - .5;
  }

  vec3 timber() {
    // Layer fine fibres over growth rings in local millimetres. Using the
    // same volume for the sides and faces keeps the grain continuous.
    vec3 p = local;
    if (kind < 1.5) p += vec3(-12.,28.,-16.);
    float y = p.y + .025*p.x + .26*sin(.11*p.x + .12*p.z);
    float z = p.z + .032*p.x + .57*sin(.07*p.x + .06*p.y);
    float r = length(vec2(y+24.,z+19.));
    float layer = r + .62*noiseAt(vec2(p.x*.045,r*.26)) + .07*noiseAt(vec2(p.x*.2,r*1.6));
    float fibres = noiseAt(vec2(p.x*.27,layer*5.2));
    float veins = noiseAt(vec2(p.x*.062,layer*1.05));
    float band = smoothstep(.49,1.,sin(layer*3.3 + veins*1.5));
    float speckle = noiseAt(vec2(p.x+.7*z,p.y+.5*z)*7.);
    float shade = .11*fibres + .085*veins - .038*band + .05*speckle;
    return vec3(.805,.599,.409) + vec3(.82,1.,1.)*shade;
  }

  void main() {
    if (kind < .5) {
      float d = length(local.xz);
      float contact = 1. - smoothstep(28.,33.,d);
      float penumbra = exp(-.0019*pow(max(d-24.,0.),2.));
      float shadowDistance = length((vec2(point.x,point.z+4.9)-vec2(8.,-6.))*vec2(.8,1.5));
      float a = .55*contact + .32*penumbra + .18*exp(-.00065*shadowDistance*shadowDistance);
      gl_FragColor = vec4(.012,.009,.006,clamp(1.15*a,0.,.96));
      return;
    }
    vec3 n = normalize(N);
    vec3 eye = normalize(vec3(0.,0.,520.) - point);
    vec3 light = normalize(vec3(-.6,.88,.68));
    vec3 halfway = normalize(light + eye);
    float diffuse = max(dot(n, light),0.);
    float edge = 1. - max(dot(n, eye),0.);
    vec3 color;
    if (kind > 2.5) {
      color = artwork() * (.93 + .1*diffuse);
      vec3 r = reflect(-eye,n);
      float gloss = smoothstep(.43,.57,r.y - .13*r.x) * (1.-smoothstep(.6,.9,r.y - .13*r.x));
      float border = smoothstep(.86,.99,abs(r.x)) * .16;
      // A soft strip light grazing the upper resin bevel.
      float strip = smoothstep(.32,.43,r.y)*(1.-smoothstep(.48,.57,r.y));
      border += strip*(.12+.05*r.x);
      color += vec3(.99,.97,.94) * (border + .16*gloss + .52*pow(edge,3.) + .3*pow(max(dot(n,halfway),0.),110.));
    } else {
      float ao = kind < 1.5 ? smoothstep(0.,5.,local.y)*.18+.82 : 1.;
      if (kind < 1.5 && local.y>9.) ao *= .68+.32*smoothstep(4.,12.,abs(local.z));
      if (kind > 1.5) ao *= 1. - .32*(1.-smoothstep(9.5,13.,local.y))*(1.-smoothstep(26.,32.,abs(local.x)));
      float rim = max(dot(n,normalize(vec3(.8,.6,-.4))),0.);
      color = timber()*(.59 + .63*diffuse + .035*n.y + .115*rim)*ao;
      color += vec3(1.,.88,.75) * (.14*pow(max(dot(n,halfway),0.),32.) + .09*pow(edge,3.));
    }
    gl_FragColor = vec4(color,1.);
  }`;

// Stitch contours into triangles. A different normal on each bevel gives
// the rim, back and glossy face a continuous highlight as the sign turns.
function geometry() {
  const vertices = [];
  function triangle(material, a, b, c) {
    vertices.push(...a,material, ...b,material, ...c,material);
  }
  function join(material, a, b) {
    for (let i=0; i<a.length; i++) {
      const j = (i+1) % a.length;
      triangle(material, a[i], b[i], a[j]);
      triangle(material, a[j], b[i], b[j]);
    }
  }
  function cap(material, ring, center) {
    ring.forEach((v,i) => triangle(material, center, v, ring[(i+1)%ring.length]));
  }
  function circle(radius, y, side, up) {
    return Array.from({length:128}, (_,i) => {
      const a=i*Math.PI/64, x=Math.cos(a), z=Math.sin(a);
      return [radius*x,y,radius*z,side*x,up,side*z];
    });
  }
  function rectangle(w, h, radius, z, side, front) {
    const ring=[];
    for (let q=0; q<4; q++) {
      const cx=(w/2-radius)*(q===0 || q===3 ? 1 : -1);
      const cy=(h/2-radius)*(q<2 ? 1 : -1);
      for (let i=0; i<=16; i++) {
        const a=(q+i/16)*Math.PI/2, x=Math.cos(a), y=Math.sin(a);
        ring.push([cx+x*radius,36.5+cy+y*radius,z,x*side,y*side,front]);
      }
    }
    return ring;
  }
  cap(0, circle(110,0,0,1), [0,0,0,0,1,0]);
  const base=[
    circle(29,.02,.1,-1), circle(29.76,.3,.76,-.66), circle(30,1,1,0),
    circle(30,9,1,0), circle(29.72,9.72,.71,.71), circle(29,10,0,1)
  ];
  base.slice(1).forEach((ring,i)=>join(1,base[i],ring));
  cap(1,base.at(-1),[0,10,0,0,1,0]);

  const panel=[
    rectangle(92,52,7,-5,0,-1), rectangle(93.5,53.5,7.75,-4.7,.7,-.7),
    rectangle(94,54,8,-4,1,0), rectangle(94,54,8,4,1,0),
    rectangle(93.5,53.5,7.75,4.7,.7,.7), rectangle(92,52,7,5,0,1),
    rectangle(90.5,50.5,6.25,5,0,1), rectangle(90,50,6,4.8,-1,0),
    rectangle(90,50,6,4.2,-1,0)
  ];
  cap(2,panel[0],[0,36.5,-5,0,0,-1]);
  panel.slice(1).forEach((ring,i)=>join(2,panel[i],ring));
  const insert=[
    rectangle(90,50,6,4.2,.98,.2), rectangle(89.7,49.7,5.85,5.25,.84,.54),
    rectangle(88.8,48.8,5.4,5.72,.38,.93), rectangle(87,47,4.5,5.96,.14,.99),
    rectangle(83,43,3,6.07,0,1)
  ];
  insert.slice(1).forEach((ring,i)=>join(3,insert[i],ring));
  cap(3,insert.at(-1),[0,36.5,6.07,0,0,1]);
  return new Float32Array(vertices);
}

function renderer(gl, image) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const values=geometry();
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,values,gl.STATIC_DRAW);
  for (const [name,size,offset] of [['position',3,0],['normal',3,12],['material',1,24]]) {
    const loc=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc,size,gl.FLOAT,false,28,offset);
  }
  const uniform=name=>gl.getUniformLocation(program,name);
  // Power-of-two textures let WebGL 1 filter tiny type at oblique angles.
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  sheet.getContext('2d').drawImage(image, 0, 0, sheet.width, sheet.height);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.uniform1i(uniform('art'),0);

  const noise = new Uint8Array(256*256);
  let seed = 193;
  for (let i=0; i<noise.length; i++) {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    noise[i] = seed >>> 24;
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,256,256,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,noise);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.uniform1i(uniform('grain'),1);

  const angle=uniform('angle'), scale=uniform('scale'), quadrant=uniform('quadrant');
  gl.enable(gl.DEPTH_TEST);
  return (yaw) => {
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2fv(quadrant,prints[viewer.dataset.face]);
    gl.uniform2f(angle,yaw,.145);
    const unit=Math.min(canvas.width/119,canvas.height/107);
    gl.uniform2f(scale,2*unit/canvas.width,2*unit/canvas.height);
    gl.drawArrays(gl.TRIANGLES,0,values.length/7);
  };
}

function enableControls(draw) {
  const turn = 2*Math.PI;
  let yaw = reduced.matches ? restAngle : -.65;
  let target = restAngle;
  let frame = 0, last = 0, pointer = null;

  function paint(now) {
    frame = 0;
    const dt = last ? Math.min(now-last,64) : 16;
    last = now;
    if (reduced.matches || Math.abs(target-yaw) < .001) yaw = target;
    else yaw += (target-yaw) * (1-Math.exp(-dt/105));
    draw(yaw);
    if (yaw !== target) request();
    else last = 0;
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function rotate(step) {
    target = step ? target + step*turn/8 : Math.round(yaw/turn)*turn;
    request();
  }
  for (const button of controls.querySelectorAll('button')) {
    button.addEventListener('click',()=>rotate(Number(button.dataset.turn)));
  }
  canvas.addEventListener('keydown', event => {
    const keys = {ArrowLeft:-1, ArrowRight:1, Home:0};
    if (!Object.hasOwn(keys,event.key)) return;
    event.preventDefault();
    rotate(keys[event.key]);
  });
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button!==0) return;
    canvas.setPointerCapture(event.pointerId);
    pointer = {id:event.pointerId,x:event.clientX,angle:yaw,width:canvas.clientWidth};
    target = yaw;
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId!==pointer?.id) return;
    yaw = target = pointer.angle + (event.clientX-pointer.x)*turn/pointer.width;
    request();
  });
  canvas.addEventListener('lostpointercapture',()=>{pointer=null});
  viewer.addEventListener('designchange',()=>{
    target = Math.round(yaw/turn)*turn + restAngle;
    request();
  });
  const resize = () => {
    const ratio = Math.min(2, 1350/Math.max(1,viewer.clientWidth));
    canvas.width = Math.round(viewer.clientWidth*ratio);
    canvas.height = Math.round(viewer.clientHeight*ratio);
    request();
  };
  new ResizeObserver(resize).observe(viewer);
  resize();
}

async function start() {
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'low-power'});
  if (!gl) return;
  const image = new Image();
  image.src = './stand-art.svg';
  await image.decode();
  let draw=renderer(gl,image);
  function show(live) {
    canvas.hidden=controls.hidden=!live;
    still.hidden=live;
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    show(false);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    draw=renderer(gl,image);
    show(true);
    viewer.dispatchEvent(new Event('designchange'));
  });
  canvas.tabIndex=0;
  enableControls(yaw=>draw(yaw));
  show(true);
}

const observer = new IntersectionObserver(([entry])=>{
  if (!entry.isIntersecting) return;
  observer.disconnect();
  start().catch(error=>console.warn('3D preview unavailable',error));
}, {rootMargin:'240px'});
observer.observe(viewer);
