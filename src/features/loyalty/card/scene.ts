import { BLEED, H, matters as names, metals, W, type Dressed } from "./print";

// The object: a thick rounded card lit by a studio, in plain WebGL 2.

const HZ = 0.017,
  R = 0.075,
  CAM = 4.4;
const matters = Object.keys(names); // the shader's numbers follow this order

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float part;
uniform mat4 vp; uniform mat3 rot; uniform vec3 off;
out vec3 wp; out vec3 lp; out vec3 ln; flat out float side;
void main(){ lp=p; ln=n; side=part; wp=rot*p+off; gl_Position=vp*vec4(wp,1.); }`;

/** Half its width and height, for a card upright or lying down. */
const half = (wide: boolean) =>
  (wide ? [0.75, 0.5] : [0.5, 0.75]) as [number, number];
const fragment = (wide: boolean) => {
  const [HX, HY] = half(wide);
  return `#version 300 es
precision highp float;
in vec3 wp; in vec3 lp; in vec3 ln; flat in float side; out vec4 o;
uniform mat3 rot, sky; uniform sampler2D cF,mF,cB,mB,mo; uniform vec3 edge, foil; uniform int matter; uniform float cam, gild, ghost, sweep;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 hash3(vec2 p){ return vec3(hash(p),hash(p+17.3),hash(p+41.7)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }
// A softbox seen in direction c, turned by a, of half size s.
float box(vec3 d,vec3 c,float a,vec2 s,float b){
  float k=dot(d,c); if(k<=.05) return 0.;
  vec3 q=d/k-c, u=normalize(cross(vec3(0,1,.001),c)), v=cross(c,u);
  vec2 t=vec2(dot(q,u),dot(q,v)); t=mat2(cos(a),-sin(a),sin(a),cos(a))*t;
  vec2 e=smoothstep(s+b,s-b,abs(t)); return e.x*e.y; }
vec3 env(vec3 d,float r){
  d=sky*d; float b=mix(.03,.75,r), g=mix(1.,.55,r);
  vec3 c=mix(vec3(.10,.085,.08),vec3(.34,.36,.40),smoothstep(-.8,.9,d.y));
  c+=vec3(1.,.96,.9)*2.6*g*box(d,normalize(vec3(-.42,.62,.9)),.35,vec2(.62,.2),b);
  c+=vec3(.86,.92,1.)*2.2*g*box(d,normalize(vec3(.72,.12,.8)),-.12,vec2(.085,.95),b);
  c+=vec3(1.,.9,.84)*1.2*g*box(d,normalize(vec3(-.8,-.25,.7)),.1,vec2(.06,.8),b);
  c+=vec3(1.)*.75*g*box(d,normalize(vec3(.12,-.38,1.)),-.42,vec2(1.1,.07),b);
  return c; }
vec3 hue(float t){ return .5+.5*cos(6.28318*(t+vec3(0.,.33,.67))); }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
// The motif layer: card coordinates to texture, colour in linear light.
vec2 muv(vec2 p){ return vec2(p.x/float(${2 * HX}),-p.y/float(${2 * HY}))/float(${BLEED})+.5; }
vec4 motif(vec2 p,float lod){ vec4 t=texture(mo,muv(p),lod); return vec4(lin(t.rgb/max(t.a,.004)),t.a); }
// One layer of glitter: the light caught by flakes of a given size, each with its own tilt.
vec3 flakes(vec2 q,float n,vec3 V,vec3 N,vec3 L,vec3 alb,float spread){
  vec2 p=q*n, i=floor(p), f=fract(p); float best=9.; vec2 id=i;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 r=g+hash3(i+g).xy-f; float d=dot(r,r); if(d<best){ best=d; id=i+g; } }
  vec3 h=hash3(id*1.7+n); vec3 fn=normalize(N+(h-.5)*spread); vec3 R=reflect(-V,fn);
  float s=pow(max(dot(R,L),0.),26.); vec3 tint=mix(alb,mix(vec3(1),hue(h.x+dot(V,N)*.8),.35),.35);
  return env(R,.3)*tint*.62+s*mix(vec3(1),tint,.4)*2.6; }
void main(){
  vec3 V=normalize(vec3(0,0,cam)-wp); vec3 L=normalize(transpose(sky)*vec3(-.42,.62,.9));
  if(side>1.5){
    vec3 N=normalize(rot*ln); vec3 a=lin(edge); float f=pow(1.-max(dot(N,V),0.),4.);
    vec3 c=a*(.42+.75*max(dot(N,L),0.))+env(reflect(-V,N),.35)*(.12+.5*f)*mix(vec3(1),a,.5);
    c=c/(1.+.28*c); o=vec4(pow(c,vec3(1./2.2)),1.); return; }
  bool rear=side>.5;
  vec2 q=vec2(rear?-lp.x:lp.x,lp.y), uv=vec2(q.x/float(${2 * HX}),-q.y/float(${2 * HY}))+.5;
  vec4 m; vec3 alb; vec2 px=1.3/vec2(${wide ? H : W}.,${wide ? W : H}.); float hx,hy;
  if(rear){ m=texture(mB,uv); alb=texture(cB,uv).rgb; hx=texture(mB,uv+vec2(px.x,0)).g-texture(mB,uv-vec2(px.x,0)).g; hy=texture(mB,uv+vec2(0,px.y)).g-texture(mB,uv-vec2(0,px.y)).g; }
  else { m=texture(mF,uv); alb=texture(cF,uv).rgb; hx=texture(mF,uv+vec2(px.x,0)).g-texture(mF,uv-vec2(px.x,0)).g; hy=texture(mF,uv+vec2(0,px.y)).g-texture(mF,uv-vec2(0,px.y)).g; }
  alb=lin(alb);
  float fo=smoothstep(.35,.75,m.r), gl=smoothstep(.35,.75,m.b), word=max(fo,gl); // printed words cover all the rest
  // The view, inside the card: bent by the surface as by glass.
  vec3 vl=transpose(rot)*V; if(rear) vl.xz=-vl.xz; vec2 slope=vl.xy/max(vl.z,.3)/1.5;
  vec4 mt4=vec4(0); vec2 mg=vec2(0);
  if(!rear){
    if(matter==2){ // resin: a pigment that swirls, ghosts far below, the motif floating above its shadow
      vec2 deep=q-slope*.16;
      float sw=fbm(deep*2.3+1.7*vec2(fbm(deep*3.),fbm(deep*2.6+4.)));
      vec3 dye=mix(alb*.84,alb*1.24+.012,smoothstep(.22,.72,sw));
      vec4 far=motif(deep*.8+vec2(.043,.05),2.8); dye=mix(dye,mix(dye,far.rgb,.42),far.a*ghost);
      vec2 mid=q-slope*.075; vec4 sh=motif(mid+vec2(-.012,.02),3.4); dye*=1.-.5*sh.a;
      vec2 fq=(q-slope*.045)*120.; vec2 fi=floor(fq); float fh=hash(fi); // specks of leaf
      vec3 fn=normalize(rot*vec3((hash3(fi).xy-.5)*1.1,1.)); float sp=step(.988,fh)*smoothstep(.45,.2,length(fract(fq)-.5));
      mt4=motif(q-slope*.03,0.);
      float up=motif(q-slope*.03+vec2(-.0035,.005),1.).a, dn=motif(q-slope*.03+vec2(.0035,-.005),1.).a;
      vec3 mc=mt4.rgb*(1.+.55*(dn-up)*-1.);
      if(gild>.5) mc=lin(foil)*(.35+1.1*env(reflect(-V,normalize(rot*vec3((dn-up)*.6,(up-dn)*.6,1.))),.2));
      vec3 floaty=mix(dye,mc,mt4.a)+sp*mix(vec3(1),lin(foil),.5)*(.25+3.*pow(max(dot(reflect(-V,fn),L),0.),14.));
      alb=mix(floaty,alb,word); }
    else { // printed: raised varnish, or foil
      mt4=motif(q,0.); vec2 e=vec2(.0016,0); mg=vec2(motif(q+e,0.).a-motif(q-e,0.).a,motif(q+e.yx,0.).a-motif(q-e.yx,0.).a);
      mt4.a*=1.-word; mg*=1.-word;
      alb=mix(alb,mt4.rgb,mt4.a);
      if(gild>.5) fo=max(fo,mt4.a); else gl=max(gl,mt4.a*(matter==7?0.:.85)); } }
  vec2 g=vec2(hx,-hy)*1.5+mg*.42;
  float grain=0.;
  if(matter==0){ vec2 e=vec2(.0016,0); float f0=fbm(q*150.); grain=f0-.5; g+=vec2(fbm((q+e)*150.)-f0,fbm((q+e.yx)*150.)-f0)*.55*(1.-fo*.8); }
  if(matter==1||matter==2){ g+=(vec2(vn(q*9.),vn(q*9.+4.))-.5)*.012; }
  if(matter==3){ g+=(vec2(fbm(q*5.),fbm(q*5.+9.))-.5)*.12*(1.-word); }
  float brush=0.; if(matter==6){ brush=vn(vec2(q.x*5.,q.y*760.))+.5*vn(vec2(q.x*11.+3.,q.y*1500.))-.75; g.y+=brush*.16*(1.-word); }
  float fold=0.; if(matter==7){ fold=fbm(q*vec2(2.6,1.9)+1.3*vec2(fbm(q*2.4),fbm(q*2.+6.))); g+=(vec2(fbm(q*3.1+2.),fbm(q*3.1+8.))-.5)*1.05*(1.-word); }
  // Rolled edge: the normal turns outwards on the last hair of the face.
  vec2 dq=abs(q)-vec2(${HX}-${R},${HY}-${R}); vec2 dm=max(dq,0.); float sd=length(dm)+min(max(dq.x,dq.y),0.)-${R};
  float roll=smoothstep(-.013,0.,sd); vec2 od=(dq.x>0.&&dq.y>0.)?normalize(dm)*sign(q):(dq.x>dq.y?vec2(sign(q.x),0):vec2(0,sign(q.y)));
  vec3 nl=normalize(vec3(-g+od*roll*.9,1.)); vec3 N=normalize(rot*(rear?vec3(-nl.x,nl.y,-nl.z):nl));
  vec3 flat3=normalize(rot*vec3(0,0,rear?-1.:1.));
  float nv=max(dot(N,V),0.), nl2=max(dot(N,L),0.), fr=pow(1.-nv,5.); vec3 Rf=reflect(-V,N);
  vec3 dif=alb*(.5+.62*nl2); vec3 c;
  if(matter==0){ c=dif*(1.+grain*.22)+env(Rf,.95)*.012; }
  else if(matter==1){ c=dif+env(Rf,.02)*(.055+.75*fr)+env(Rf,.4)*alb*.12; }
  else if(matter==2){ c=alb*(.72+.42*nl2)+env(Rf,.015)*(.065+.8*fr)+env(Rf,.5)*alb*.1; }
  else if(matter==3){
    float fl=fbm(q*2.6+vec2(fbm(q*3.1),fbm(q*2.2+5.))*1.4);
    vec3 film=hue(fl*1.7+nv*2.4+dot(Rf.xy,vec2(.7,1.1))*.9); vec3 s=env(Rf,.55);
    float pale=mix(.22,1.,smoothstep(.0,.35,dot(alb,vec3(.33)))); // on a dark card, only a glow
    c=dif*(.82+.22*fl)+(film-.42*pale)*.34*pale*(.35+s)*mix(vec3(1),alb,.35)+env(Rf,.05)*(.05+.7*fr); }
  else if(matter==4){
    vec3 T=normalize(rot*vec3(rear?-1.:1.,0,0)), B=normalize(rot*vec3(0,1,0)); vec3 S=V+L;
    float ph=dot(S,T)*2.1+dot(S,B)*1.5, cell=fbm(q*3.4);
    vec3 sp=hue(ph*1.5+cell*.55+q.x*.35-q.y*.3), s=env(Rf,.16);
    vec2 gc=floor(q*210.); float rn=hash(gc); vec3 fn=normalize(N+(hash3(gc)-.5)*.75);
    float sparkle=pow(max(dot(reflect(-V,fn),L),0.),90.)*step(.72,rn);
    vec3 metal=alb*(.42+.75*s)+alb*.12; c=metal*mix(vec3(1),sp*1.55,.52)+sp*s*.2*mix(.45,1.,smoothstep(0.,.3,dot(alb,vec3(.33))))+sparkle*mix(vec3(1),hue(rn+ph),.6)*1.7; }
  else if(matter==5){ c=alb*.46+flakes(q,95.,V,flat3,L,alb,1.05)*.75+flakes(q+.37,210.,V,flat3,L,alb,1.3)*.5+env(Rf,.04)*(.035+.6*fr); }
  else if(matter==6){
    vec3 up=normalize(rot*vec3(0,1,0)); vec3 s=(env(reflect(-V,normalize(N+up*.16)),.3)+env(reflect(-V,normalize(N-up*.16)),.3)+env(Rf,.22)*1.4)/3.4;
    c=alb*(.2+1.12*s)*(1.+brush*.2)+pow(max(dot(normalize(V+L),N),0.),18.)*alb*.35; }
  else { // velvet: dark in front, lit where the pile turns away
    float rim=pow(1.-nv,1.35), nap=.88+.24*hash(floor(q*620.)), lie=smoothstep(-.28,.5,dot(N-flat3,L)*1.6+dot(V.xy,vec2(.5,.3)));
    vec3 hi=mix(alb,vec3(dot(alb,vec3(.33))),.08)+.02;
    c=(alb*(.34+.32*nl2)+hi*(rim*2.9+lie*lie*.95))*nap; }
  // Glossy ink: opaque, with its own varnish over any material.
  if(matter!=2||rear||word>.01){ vec3 ink=dif+env(Rf,.03)*(.06+.7*fr)+pow(max(dot(Rf,L),0.),60.)*.5; c=mix(c,ink,gl); }
  // Hot foil: real metal, never black, so the words stay readable.
  vec3 fc=lin(foil); vec3 Fn=matter==7?normalize(flat3+(N-flat3)*.35):N; Fn=normalize(Fn+rot*vec3((vec2(vn(q*2.7+3.),vn(q*2.7+9.))-.5)*.34,0.)); vec3 Fr=reflect(-V,Fn); float bend=dot(Fr.xy,vec2(-.45,.75));
  vec3 mt=fc*(.52+.42*smoothstep(-.25,.45,bend)+1.05*env(Fr,.13))+pow(max(dot(Fr,L),0.),40.)*mix(fc,vec3(1.),.7)*.6;
  if(gild<.5||mt4.a<.5) mt=mix(mt,alb*(.35+1.1*env(Fr,.13)),.45);
  mt=mix(mt,vec3(dot(mt,vec3(.3,.59,.11))),smoothstep(.75,2.2,max(mt.r,mt.g))*.75); // bright metal goes white, not lemon
  c=mix(c,mt,fo);
  // The sweep of light when points come in.
  float sl=q.x*.8+q.y*.55-sweep; c+=(${wide ? "exp(-sl*sl*26.)*.16+exp(-sl*sl*420.)*.3" : "exp(-sl*sl*60.)*.5+exp(-sl*sl*900.)*.6"})*mix(vec3(1),lin(foil),.3)*step(-1.4,sweep);
  c=c*1.08/(1.+.12*c*c); o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.); }`;
};

// A piece of the burst: the motif cut out of foil, tumbling in the same light.
const PVS = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 vp; uniform mat3 rot; uniform vec4 at; out vec2 uv; out vec3 n;
void main(){ uv=vec2(p.x,-p.y)*.5+.5; n=rot*vec3(0,0,1); gl_Position=vp*vec4(rot*p*at.w+at.xyz,1.); }`;
const PFS = `#version 300 es
precision highp float; in vec2 uv; in vec3 n; out vec4 o; uniform sampler2D mo; uniform vec4 tint;
void main(){ vec4 t=texture(mo,uv); if(t.a<.02) discard; vec3 N=n.z<0.?-n:n; vec3 L=normalize(vec3(-.42,.62,.9)); vec3 R=reflect(vec3(0,0,-1),N);
  vec3 a=tint.a>.0?t.rgb/max(t.a,.004):tint.rgb; a=pow(a,vec3(2.2));
  vec3 c=a*(.45+.6*max(dot(N,L),0.))+mix(a,vec3(1),.5)*pow(max(dot(R,L),0.),14.)*1.3; c=c/(1.+.15*c*c);
  o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),t.a*abs(tint.a==0.?1.:tint.a)); }`;

const SVS = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 vp; out vec2 q; void main(){ q=p.xy*3.; gl_Position=vp*vec4(q.x,q.y,-.55,1.); }`;
const SFS = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform vec4 s; // half width, half height, lift, strength
void main(){ vec2 d=abs(q-vec2(.05,-.13))-s.xy+.1; float k=length(max(d,0.))+min(max(d.x,d.y),0.)-.1;
  float a=s.w*(.6*smoothstep(.34,-.2,k)+.4*smoothstep(.1,-.08,k)); o=vec4(0,0,0,a); }`;

/** Read by name; one the shader does not use is null, and ignored. */
type Uniform =
  | "at"
  | "cB"
  | "cF"
  | "cam"
  | "edge"
  | "foil"
  | "ghost"
  | "gild"
  | "mB"
  | "mF"
  | "matter"
  | "mo"
  | "off"
  | "rot"
  | "s"
  | "sky"
  | "sweep"
  | "tint"
  | "vp";
type Uniforms = { [K in Uniform]: WebGLUniformLocation | null };
type P4 = [number, number, number, number];
function geometry([HX, HY]: [number, number]) {
  const ring: P4[] = [],
    v: number[] = [];
  for (const [cx, cy, a0] of [
    [HX - R, HY - R, 0],
    [R - HX, HY - R, 1],
    [R - HX, R - HY, 2],
    [HX - R, R - HY, 3],
  ] as const)
    for (let i = 0; i <= 14; i++) {
      const a = ((a0 + i / 14) * Math.PI) / 2;
      ring.push([
        cx + R * Math.cos(a),
        cy + R * Math.sin(a),
        Math.cos(a),
        Math.sin(a),
      ]);
    }
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    v.push(
      0,
      0,
      HZ,
      0,
      0,
      1,
      0,
      a[0],
      a[1],
      HZ,
      0,
      0,
      1,
      0,
      b[0],
      b[1],
      HZ,
      0,
      0,
      1,
      0,
    );
    v.push(
      0,
      0,
      -HZ,
      0,
      0,
      -1,
      1,
      b[0],
      b[1],
      -HZ,
      0,
      0,
      -1,
      1,
      a[0],
      a[1],
      -HZ,
      0,
      0,
      -1,
      1,
    );
    const at = (p: P4, z: number) => v.push(p[0], p[1], z, p[2], p[3], 0, 2);
    at(a, HZ);
    at(a, -HZ);
    at(b, HZ);
    at(b, HZ);
    at(a, -HZ);
    at(b, -HZ);
  });
  return new Float32Array(v);
}

const euler = (x: number, y: number, z: number) => {
  // Rz * Rx * Ry, column-major: up and down stay true on the back too
  const [a, b, c, d, e, f] = [
    Math.cos(x),
    Math.sin(x),
    Math.cos(y),
    Math.sin(y),
    Math.cos(z),
    Math.sin(z),
  ] as [number, number, number, number, number, number];
  return [
    e * c - f * b * d,
    f * c + e * b * d,
    -a * d,
    -f * a,
    e * a,
    b,
    e * d + f * b * c,
    f * d - e * b * c,
    a * c,
  ];
};

export type Pose = {
  rx?: number;
  ry?: number;
  rz?: number;
  y?: number;
  z?: number;
  lx?: number;
  ly?: number;
  sweep?: number;
};
/** A piece of the burst. */
export type Scrap = {
  x: number;
  y: number;
  z: number;
  a: number;
  b: number;
  c: number;
  r: number;
  colour: string;
  own: boolean;
  fade: number;
};
export type Room = { x: number; y: number; width: number; height: number };
export type CardScene = NonNullable<ReturnType<typeof createScene>>;

/** `wide`: the card lying down, its shadow under it, for an email. */
export function createScene(canvas: HTMLCanvasElement, wide = false) {
  const [HX, HY] = half(wide);
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
  });
  if (!context) return null;
  const gl = context;
  const program = (vs: string, fs: string) => {
    const p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return {
      p,
      u: new Proxy({} as Uniforms, {
        get: (t, k: Uniform) => (t[k] ??= gl.getUniformLocation(p, k)),
      }),
    };
  };
  const card = program(VS, fragment(wide)),
    shade = program(SVS, SFS),
    piece = program(PVS, PFS),
    mesh = geometry([HX, HY]);
  const vao = (
    data: Float32Array<ArrayBuffer>,
    attrs: [number, number][],
    stride: number,
  ) => {
    const a = gl.createVertexArray();
    gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    attrs.forEach(([n, at], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4);
    });
    return a;
  };
  const cardVao = vao(
    mesh,
    [
      [3, 0],
      [3, 3],
      [1, 6],
    ],
    7,
  );
  const quad = vao(
    new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]),
    [[3, 0]],
    3,
  );
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const samplers = ["cF", "mF", "mo", "cB", "mB"] as const,
    set = () => samplers.map(() => gl.createTexture());
  const worn = set(),
    tried = set(),
    scrap = gl.createTexture(); // the card in hand, the thumbnails, the burst
  let look: Dressed | null = null,
    vp: number[] = [],
    unit = 1,
    quality = Math.min(devicePixelRatio, 2.5);
  const linear = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];

  function upload(
    texture: WebGLTexture,
    sheet: HTMLCanvasElement,
    premultiplied: boolean,
  ) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso)
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  const dressed = (textures: WebGLTexture[], sheets: HTMLCanvasElement[]) =>
    sheets.forEach((sheet, i) =>
      upload(textures[i]!, sheet, samplers[i] === "mo"),
    );
  /** View and projection for a card centred on (x, y) of a w × h view, `one` pixels wide. */
  function lens(w: number, h: number, x: number, y: number, one: number) {
    const f = (2 * CAM * one) / h,
      near = 1,
      far = 9,
      sx = (x / w) * 2 - 1,
      sy = 1 - (y / h) * 2,
      z = (far + near) / (near - far); // f = cot(fov / 2)
    return [
      (f * h) / w,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      -sx,
      -sy,
      z,
      -1,
      sx * CAM,
      sy * CAM,
      z * -CAM + (2 * far * near) / (near - far),
      CAM,
    ];
  }
  function paint(
    it: Dressed,
    textures: WebGLTexture[],
    view: number[],
    { rx = 0, ry = 0, rz = 0, y = 0, z = 0, lx = 0, ly = 0, sweep = -9 }: Pose,
    shadow = true,
  ) {
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    if (shadow) {
      gl.useProgram(shade.p);
      gl.bindVertexArray(quad);
      gl.uniformMatrix4fv(shade.u.vp, false, view);
      gl.uniform4f(
        shade.u.s,
        HX * Math.abs(Math.cos(ry)) + 0.04,
        HY * Math.cos(rx),
        0,
        0.34 / (1 + (Math.abs(y) + z) * 2),
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.useProgram(card.p);
    gl.bindVertexArray(cardVao);
    const u = card.u;
    gl.uniformMatrix4fv(u.vp, false, view);
    gl.uniformMatrix3fv(u.rot, false, euler(rx, ry, rz));
    gl.uniform3f(u.off, 0, y, z);
    gl.uniformMatrix3fv(u.sky, false, euler(lx, ly, 0));
    gl.uniform3fv(u.edge, linear(it.edge));
    gl.uniform3fv(u.foil, linear(it.metal ? metals[it.metal] : "#ffffff"));
    gl.uniform1i(u.matter, matters.indexOf(it.matter));
    gl.uniform1f(u.cam, CAM);
    gl.uniform1f(u.gild, it.gild && it.metal ? 1 : 0);
    gl.uniform1f(u.ghost, ["geant", "couronne"].includes(it.pattern) ? 0 : 1);
    gl.uniform1f(u.sweep, sweep);
    samplers.forEach((name, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, textures[i]!);
      gl.uniform1i(u[name], i);
    });
    gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 7);
  }
  return {
    /** CSS pixels for one unit of card width: drags follow the finger. */
    get unit() {
      return unit;
    },
    dress(next: Dressed, sheets: HTMLCanvasElement[]) {
      look = next;
      dressed(worn, sheets);
    },
    /** A slower phone gets fewer pixels, never fewer frames. */
    ease() {
      if (quality <= 1.25) return false;
      quality = Math.max(1.25, quality * 0.8);
      return true;
    },
    /** `free`: the part of the canvas left to the card, in CSS pixels. */
    frame(free: Room) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      canvas.width = w * quality;
      canvas.height = h * quality;
      unit = Math.min(free.width * 0.78, (free.height * 0.84) / 1.5, 400);
      vp = lens(w, h, free.x + free.width / 2, free.y + free.height / 2, unit);
    },
    draw(pose: Pose, pieces: Scrap[] = []) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!look) return;
      paint(look, worn, vp, pose);
      if (!pieces.length) return;
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.useProgram(piece.p);
      gl.bindVertexArray(quad);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scrap);
      gl.uniform1i(piece.u.mo, 0);
      gl.uniformMatrix4fv(piece.u.vp, false, vp);
      for (const p of pieces) {
        gl.uniformMatrix3fv(piece.u.rot, false, euler(p.a, p.b, p.c));
        gl.uniform4f(piece.u.at, p.x, p.y, p.z, p.r);
        gl.uniform4f(
          piece.u.tint,
          ...linear(p.colour),
          p.own ? p.fade : -p.fade,
        );
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.depthMask(true);
    },
    /** Gives the graphics memory back at once. */
    end() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
    scraps(sheet: HTMLCanvasElement) {
      upload(scrap, sheet, true);
    },
    /** Real renders for the workshop's buttons, drawn off the live frame then copied. */
    try(sheets: HTMLCanvasElement[]) {
      dressed(tried, sheets);
    },
    snapshot(
      it: Dressed,
      target: HTMLCanvasElement,
      pose: Pose,
      zoom = 0.8,
      from = tried,
    ) {
      const w = target.width,
        h = target.height;
      if (canvas.width < w || canvas.height < h) return;
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      paint(it, from, lens(w, h, w / 2, h / 2, w * zoom), pose, wide);
      const x = target.getContext("2d")!;
      x.clearRect(0, 0, w, h);
      x.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
    },
  };
}
