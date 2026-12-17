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
  varying vec3 rightAxis, upAxis, faceAxis;
  varying float kind;

  void main() {
    vec2 c = cos(angle), s = sin(angle);
    mat3 yaw = mat3(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x);
    mat3 pitch = mat3(1.,0.,0., 0.,c.y,s.y, 0.,-s.y,c.y);
    local = position;
    kind = material;
    point = pitch * yaw * (position - vec3(0.,32.,0.));
    mat3 rotation = pitch * yaw;
    rightAxis = rotation[0];
    upAxis = rotation[1];
    faceAxis = rotation[2];
    N = rotation * normal;
    if (material > 2.5) {
      // Continue the shallow crown into the much rounder poured edge.
      vec2 uv = position.xy - vec2(0.,36.5);
      N += rotation * vec3(uv*vec2(.00065,.00145),0.) * normal.z;
    }
    float w = 1. - point.z / 520.;
    gl_Position = vec4(point.xy * scale + vec2(0.,.14*w), -point.z / 220., w);
  }`;

const fragment = `
  precision highp float;
  varying vec3 point, local, N;
  varying vec3 rightAxis, upAxis, faceAxis;
  varying float kind;
  uniform sampler2D art, grain;
  uniform vec2 quadrant;

  vec3 artwork(vec2 printPoint) {
    vec2 uv = vec2(printPoint.x / 90. + .5, (36.5 - printPoint.y) / 50. + .5);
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

  // Three fixed studio lights reflected in a clear resin dome. Intersect
  // the reflected ray with the studio so the highlights travel over the print.
  vec3 resin(vec3 n, vec3 eye, float diffuse) {
    vec3 ray = reflect(-eye,n);
    float along = dot(point,ray);
    float travel = sqrt(along*along + 160.*160. - dot(point,point)) - along;
    vec3 studio = (point + travel*ray) / 160.;
    vec2 p = studio.xy + vec2(0., .54);
    float front = smoothstep(-.05,.42,studio.z);

    // Refract the view toward the print below the clear layer.
    vec3 through = refract(-eye,n,1./1.49);
    vec3 dir = vec3(dot(through,rightAxis), dot(through,upAxis), dot(through,faceAxis));
    vec2 offset = dir.xy * max(local.z - 4.2,0.) / max(.62,-dir.z);
    vec3 ink = artwork(local.xy + offset);
    float edge = 1. - clamp(dot(n,eye),0.,1.);

    // The foil catches a warmer, narrower highlight than the ink.
    float gold = smoothstep(.24,.43,ink.r-ink.b) * smoothstep(.23,.48,ink.g);
    float foil = p.x + .46*p.y + .22;
    float shine = exp(-44.*foil*foil) + .6*exp(-62.*(foil-.83)*(foil-.83));
    ink *= .92 + .12*diffuse;
    ink += gold*front*shine*vec3(.14,.125,.095);
    ink *= 1. - .32*smoothstep(.04,.65,edge);

    // Large diffused key, a slanted window, and a narrow rim strip.
    float top = p.y + .09*p.x;
    float key = smoothstep(.437,.52,top) * (1.-smoothstep(.57,.71,top));
    key *= (1.-smoothstep(.35,.91,abs(p.x+.21))) * front;
    float x = p.x - .42*p.y + .20;
    float window = (1.-smoothstep(.022,.067,abs(x))) * smoothstep(.13,.62,p.y) * front;
    float glint = (1.-smoothstep(.003,.018,abs(x+.049))) * smoothstep(.32,.54,p.y) * front;
    float fill = exp(-32.*(x-.031)*(x-.031)) * smoothstep(.04,.65,p.y) * front;
    float side = smoothstep(.83,.94,abs(p.x)) * (1.-smoothstep(.93,1.,abs(p.x)));
    float strip = studio.y + .1*studio.x - .09*p.x*p.x;
    float overhead = smoothstep(.088,.15,strip) * (1.-smoothstep(.19,.28,strip)) * front;
    float kick = smoothstep(.71,.81,-strip) * (1.-smoothstep(.81,.93,-strip));
    float lip = smoothstep(.59,.82,abs(p.x)) * (1.-smoothstep(.83,.95,abs(p.x))) * front;
    float rim = smoothstep(.42,.75,studio.y) + .64*smoothstep(.63,.91,-studio.y) + side;

    float fresnel = .04 + .96*pow(edge,5.);
    vec3 light = vec3(.96,.98,1.) * (key*1.35 + window*2.35 + fill*.23 + glint*1.35);
    light += vec3(1.,.96,.89) * (rim*1.35 + overhead*6.7 + kick*3.3 + lip*1.48*smoothstep(.39,.58,abs(studio.y)));
    light *= 1. - .68*smoothstep(.31,.77,edge);
    vec3 linear = ink*ink*(1.-fresnel) + fresnel*(light + vec3(.035));
    return sqrt(max(linear,vec3(0.)));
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
      color = resin(n,eye,diffuse);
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
    rectangle(90,50,6,4.2,1,0), rectangle(89.86,49.86,5.93,5.16,.94,.34),
    rectangle(89.44,49.44,5.72,5.62,.73,.68), rectangle(88.66,48.66,5.33,5.94,.5,.87),
    rectangle(87.46,47.46,4.73,6.17,.26,.97), rectangle(85.7,45.7,3.85,6.31,.1,.995),
    rectangle(83,43,3,6.38,.035,1), rectangle(79,39,2,6.41,0,1)
  ];
  insert.slice(1).forEach((ring,i)=>join(3,insert[i],ring));
  cap(3,insert.at(-1),[0,36.5,6.74,0,0,1]);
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
  const front = () => Math.round(yaw/turn)*turn;
  const spin = controls.querySelector('[data-turn="0"]');
  let yaw = restAngle, target = yaw;
  let frame = 0, last = 0, pointer = null, tween = null;
  let visible = false, presented = reduced.matches;
  let face = viewer.dataset.face;

  function request() {
    if (!frame && visible && !document.hidden && !canvas.hidden) {
      frame = requestAnimationFrame(paint);
    }
  }

  // Time-based easing keeps the same turn duration across refresh rates.
  function moveTo(angle, duration, mode = 'step') {
    target = angle;
    tween = reduced.matches ? null : {from:yaw, duration, elapsed:0, mode};
    if (!tween) yaw = target;
    request();
  }
  function paint(now) {
    frame = 0;
    const dt = last ? Math.min(now-last,50) : 0;
    last = now;
    if (reduced.matches) {
      tween = null;
      yaw = target;
    } else if (tween) {
      tween.elapsed += dt;
      const t = Math.min(tween.elapsed/tween.duration,1);
      const ease = t*t*(3-2*t);
      yaw = tween.from + (target-tween.from)*ease;
      if (t >= 1) {
        const returnToFace = tween.mode === 'intro';
        tween = null;
        yaw = target;
        if (returnToFace) moveTo(restAngle,1750);
      }
    } else {
      // Filter pointer samples on display frames and let a released drag settle.
      yaw += (target-yaw) * (1-Math.exp(-(dt || 12)/(pointer ? 23 : 88)));
      if (Math.abs(target-yaw)<.00015) yaw=target;
    }
    draw(yaw);
    if (tween || yaw!==target) request();
    else last=0;
  }
  function rotate(step) {
    presented = true;
    if (!step) {
      moveTo(front(),Math.min(1100,360+Math.abs(front()-yaw)*260));
      return;
    }
    const start = tween?.mode==='step' ? target : yaw;
    const end = start+step*turn/8;
    moveTo(end,Math.min(1200,330+Math.abs(end-yaw)*320));
  }
  for (const button of controls.querySelectorAll('button')) {
    button.addEventListener('click',()=>{
      if (button === spin && !reduced.matches && tween?.mode !== 'spin') {
        presented = true;
        const end = front()+turn;
        moveTo(end,Math.round(3800*(end-yaw)/turn),'spin');
      } else rotate(Number(button.dataset.turn));
    });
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
    presented = true;
    tween = null;
    target = yaw;
    pointer = {id:event.pointerId,x:event.clientX,angle:yaw,width:canvas.clientWidth,
      time:event.timeStamp,speed:0};
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId!==pointer?.id) return;
    const next = pointer.angle + (event.clientX-pointer.x)*turn/pointer.width;
    const dt = Math.max(1,event.timeStamp-pointer.time);
    pointer.speed += ((next-target)/dt-pointer.speed)*(1-Math.exp(-dt/36));
    pointer.time = event.timeStamp;
    target = next;
    request();
  });
  canvas.addEventListener('pointerup', event=>{
    if (event.pointerId!==pointer?.id) return;
    if (!reduced.matches) {
      const speed = pointer.speed*Math.exp(-(event.timeStamp-pointer.time)/45);
      target += Math.max(-.55,Math.min(.55,speed*64));
    }
    pointer=null;
    request();
  });
  canvas.addEventListener('lostpointercapture',event=>{
    if (event.pointerId===pointer?.id) pointer=null;
  });
  viewer.addEventListener('designchange',()=>{
    if (face===viewer.dataset.face && (!presented || tween?.mode==='intro')) return;
    face=viewer.dataset.face;
    presented = true;
    const end = front()+restAngle;
    moveTo(end,Math.min(1080,350+Math.abs(end-yaw)*250));
  });

  function resize() {
    const width=viewer.clientWidth, height=viewer.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(2, 1350/width);
    canvas.width = Math.round(width*ratio);
    canvas.height = Math.round(height*ratio);
    request();
  }
  function sync() {
    last=0;
    if (!visible || document.hidden || canvas.hidden) {
      cancelAnimationFrame(frame);
      frame=0;
    } else request();
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if (entry.intersectionRatio>=.38 && !presented && !reduced.matches) {
      presented=true;
      moveTo(.19,2100,'intro');
    }
    sync();
  },{threshold:[0,.38]}).observe(viewer);
  new ResizeObserver(resize).observe(viewer);
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',sync);
  canvas.addEventListener('webglcontextrestored',sync);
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
