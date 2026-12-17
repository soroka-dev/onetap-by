// Dimensions in millimetres. Positive z points out of the printed side.
const viewer = document.querySelector('[data-viewer]');
const canvas = document.querySelector('#stand-model');
const still = viewer.querySelector('.stand-still');
const controls = viewer.querySelector('.turns');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// Corners of the inserts in the two original 1536 × 1024 photographs.
// Sample only the print. The wooden frame and base have their own geometry.
const prints = {
  reviews:  [112, 55, 650, 66, 112, 343, 650, 366],
  contrast: [249, 137, 1207, 195, 249, 663, 1207, 754],
  menu:     [877, 55, 1418, 66, 877, 343, 1418, 366],
  social:   [112, 567, 650, 578, 112, 855, 650, 878],
  promo:    [877, 567, 1418, 578, 877, 855, 1418, 878]
};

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
    float w = 1. - point.z / 330.;
    gl_Position = vec4(point.xy * scale + vec2(0.,.14*w), -point.z / 220., w);
  }`;

const fragment = `
  precision highp float;
  varying vec3 point, local, N;
  varying float kind;
  uniform sampler2D series, contrast;
  uniform vec4 topEdge, bottomEdge;
  uniform bool darkPrint;

  vec3 artwork() {
    vec2 uv = clamp(vec2(local.x / 90. + .5, (36.5 - local.y) / 50. + .5), 0., 1.);
    vec4 edge = mix(topEdge, bottomEdge, uv.y);
    vec2 p = mix(edge.xy, edge.zw, uv.x) / vec2(1536.,1024.);
    return darkPrint ? texture2D(contrast, p).rgb : texture2D(series, p).rgb;
  }

  vec3 timber() {
    // The varnished grain comes from the actual plinth in the supplied image.
    vec2 grain = vec2(local.x + .57*local.z, local.y + .28*local.z);
    if (kind < 1.5) {
      grain = vec2(local.x*.95 + local.z*.31, local.y + local.z*.45);
    }
    float x = grain.x / 110. + .5 + .025*sin(grain.y*.23);
    float y = grain.y + 1.3*sin(.07*grain.x + .046*grain.y) + .21*sin(.31*grain.x);
    // Offset successive strips along the grain to avoid a repeating knot pattern.
    float v = 1. - abs(mod(y / 10.3 + .32, 2.) - 1.);
    float u = .35 + .25*x + .04*sin(y*.16);
    vec3 wood = texture2D(contrast, vec2(u, .822 + .051*v + .056*(u-.48))).rgb;
    float t = 1. - abs(mod((y + grain.x*.08) / 6.7, 2.) - 1.);
    vec3 fine = texture2D(contrast, vec2(.37 + .225*x, .821 + .054*t)).rgb;
    float warm = .99 + .04 * sin(.62*y + .025*grain.x);
    return mix(wood,fine,.34) * vec3(1.09,1.14,1.21) * warm;
  }

  void main() {
    if (kind < .5) {
      float d = length(local.xz);
      float contact = 1. - smoothstep(28.,33.,d);
      float penumbra = exp(-.0019*pow(max(d-24.,0.),2.));
      float shadowDistance = length((local.xz-vec2(8.,-6.))*vec2(.8,1.5));
      float a = .55*contact + .32*penumbra + .18*exp(-.00065*shadowDistance*shadowDistance);
      gl_FragColor = vec4(.19,.095,.025,clamp(a,0.,.93));
      return;
    }
    vec3 n = normalize(N);
    vec3 eye = normalize(vec3(0.,0.,330.) - point);
    vec3 light = normalize(vec3(-.6,.88,.68));
    vec3 halfway = normalize(light + eye);
    float diffuse = max(dot(n, light),0.);
    float edge = 1. - max(dot(n, eye),0.);
    vec3 color;
    if (kind > 2.5) {
      color = artwork() * (.93 + .1*diffuse);
      vec3 r = reflect(-eye,n);
      float gloss = smoothstep(.44,.55,r.y - .15*r.x) * (1.-smoothstep(.59,.9,r.y - .15*r.x));
      color += vec3(.99,.97,.94) * (.13*gloss + .42*pow(edge,3.) + .3*pow(max(dot(n,halfway),0.),110.));
    } else {
      float ao = kind < 1.5 ? smoothstep(0.,5.,local.y)*.18+.82 : 1.;
      if (kind < 1.5 && local.y>9.) ao *= .68+.32*smoothstep(4.,12.,abs(local.z));
      if (kind > 1.5 && local.y<13. && abs(local.x)<30.) ao *= .68+.32*smoothstep(9.5,13.,local.y);
      color = timber()*(.65 + .58*diffuse + .06*n.y)*ao;
      color += vec3(1.,.88,.75) * (.24*pow(max(dot(n,halfway),0.),36.) + .09*pow(edge,3.));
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

function renderer(gl, images) {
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
  images.forEach((img,i) => {
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.uniform1i(uniform(i?'contrast':'series'),i);
  });
  const angle=uniform('angle'), scale=uniform('scale');
  const top=uniform('topEdge'), bottom=uniform('bottomEdge'), dark=uniform('darkPrint');
  gl.enable(gl.DEPTH_TEST);
  return (yaw) => {
    const points=prints[viewer.dataset.face];
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(dark,viewer.dataset.face==='contrast');
    gl.uniform4f(top,...points.slice(0,4));
    gl.uniform4f(bottom,...points.slice(4));
    gl.uniform2f(angle,yaw,.155);
    const unit=Math.min(canvas.width/119,canvas.height/107);
    gl.uniform2f(scale,2*unit/canvas.width,2*unit/canvas.height);
    gl.drawArrays(gl.TRIANGLES,0,values.length/7);
  };
}

function enableControls(draw) {
  const turn = 2*Math.PI;
  let yaw = reduced.matches ? -.28 : -.72;
  let target = -.28;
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
    target = Math.round(yaw/turn)*turn - .28;
    request();
  });
  const resize = () => {
    const ratio = Math.min(Math.max(devicePixelRatio || 1, 1.5), 2, 1350/viewer.clientWidth);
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
  const images=await Promise.all(['stand-series.jpg','stand-contrast.webp'].map(async file => {
    const image=new Image();
    image.src='./'+file;
    await image.decode();
    return image;
  }));
  let draw=renderer(gl,images);
  function show(live) {
    canvas.hidden=controls.hidden=!live;
    still.hidden=live;
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    show(false);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    draw=renderer(gl,images);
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
