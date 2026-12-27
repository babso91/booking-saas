// The landing page's own sky (higani-landing-v5, nuee.js), so that the door and
// the page that leads to it are one place. Shapes the door never uses are left out.
//
// The page's one matter: a swarm of grains living around a black hole, over a still lake.
// Every passage from one shape to the next goes through the hole's orbit, then the grains write the next thing.
// The sky is derived from BoseUI Horizon Light, copyright (c) 2026 Rishabh Bose, MIT (LICENSE-BoseUI).
import { makeKit, FULL } from "@/features/experience/living/gl";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const seeded = (h) => () => {
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h ^= h >>> 13;
  return ((h = Math.imul(h, 3266489909) ^ (h >>> 16)) >>> 0) / 4294967296;
};

const NIGHT = "vec3(.036,.042,.066)";
const SKY = `in vec2 uv; out vec4 o; uniform float t,aspect,radius,horizon,lum,dawn,rift,tear,shock; uniform vec2 center,seg;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.55;mat2 r=mat2(.8,.6,-.6,.8);for(int i=0;i<3;i++){s+=a*noise(p);p=r*p*1.65+vec2(1.7,9.2);a*=.45;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
/** Straight pieces between random heights: how a thing cracks. */
float crack(float u,float seed){ float i=floor(u); return mix(hash(vec2(i,seed)),hash(vec2(i+1.,seed)),u-i)-.5; }
/** Space torn open inside the hole: through it, a galaxy. q: from its middle, 1 at its edge. */
vec3 torn(vec2 q){
  q=rot(-.42)*q; float along=q.y, size=.35+.6*rift, taper=clamp(1.-along*along/(size*size),0.,1.);
  float line=(crack(along*3.4+7.,tear)*.42+crack(along*9.+3.,tear+1.)*.17+crack(along*26.,tear+2.)*.05)*(.35+.65*taper), wide=rift*.2*pow(taper,.8)*(.62+.9*(crack(along*6.,tear+4.)+.5));
  float d=abs(q.x-line)-wide, edge=max(d,0.);
  // thinner cracks leave it, to one side then the other
  float thin=9.; for(int i=0;i<4;i++){ float k=float(i), at=(hash(vec2(k,tear+9.))-.5)*size*1.3, way=mod(k,2.)*2.-1., out_=(q.x-line)*way, reach=rift*(.3+.45*hash(vec2(k,tear+5.))); float y=at+out_*(hash(vec2(k,tear+6.))-.5)*1.7+crack(out_*13.+k*5.,tear+7.)*.09; thin=min(thin,abs(along-y)+step(out_,0.)*9.+max(out_-reach,0.)*9.+.012*out_); }
  // the other side: arms of stars turning round a white heart
  float far=length(q*vec2(1.,.8)), turn=atan(q.y,q.x)*2.+log(far+.05)*5.-t*1.6; float arms=.5+.5*sin(turn+fbm(q*5.+t*.2)*3.), dust=fbm(q*7.+vec2(t*.3,-t*.2)), star=step(.985,hash(floor(q*95.)))*hash(floor(q*95.)+2.);
  vec3 other=mix(vec3(.035,.004,.03),vec3(.95,.12,.3),smoothstep(.18,.75,arms*(.35+dust)))+vec3(.5,.55,.95)*pow(1.-arms,3.)*dust*.35+vec3(1.,.82,.88)*exp(-far*9.)*1.1+star;
  vec3 col=other*smoothstep(.006,-.012,d)*step(.001,taper);
  float lit=exp(-abs(d)*75.)*step(.0001,taper), glow=(d>0.?exp(-edge*7.)*.34+exp(-edge*22.)*.5:exp(d*30.)*.84)*smoothstep(0.,.35,taper);
  col+=vec3(1.,.9,.93)*lit*1.15+vec3(1.,.1,.27)*glow+(vec3(1.,.72,.8)*exp(-thin*150.)+vec3(1.,.12,.3)*exp(-thin*26.)*.35);
  // space shivers around it
  col+=vec3(1.,.25,.42)*pow(.5+.5*sin(edge*52.-t*7.),6.)*exp(-edge*5.)*.1;
  return col*smoothstep(0.,.12,rift);
}
vec3 sky(vec2 p){
  vec2 d=p-center; float r=length(d); vec2 n=d/max(r,1e-4);
  float x=r/radius, dist=x-1., o=max(dist,0.);
  float lit=smoothstep(-.7,1.,dot(n,normalize(vec2(-.78,-.62)))), wrap=mix(.55,1.,lit);
  vec2 m=rot(t*.16+.6/max(x,.3))*n;
  float fil=fbm(m*3.4+vec2(x*13.,-x*10.)), fine=noise(m*8.+vec2(x*52.,x*41.)), streak=.5+.95*fil*(.55+.9*fine);
  float band=exp(-o*(16.+14.*fil))*wrap*(1.+.06*sin(t*.6)), halo=exp(-o*3.)*wrap*streak*.5, far=exp(-o*1.1)*wrap*.1;
  vec2 m2=rot(t*.06+.3/max(x,.3))*n;
  float arcs=smoothstep(.62,.88,noise(m2*1.3+vec2(x*7.,x*5.)))*smoothstep(.2,.55,o)*exp(-o*1.2)*.24;
  float a=atan(n.y,n.x)/6.2832+t*.03/max(x*x,.6); vec2 c=vec2(a*120.,log(max(x,1e-3))*40.+t*.8), id=floor(c), f=fract(c)-.5, j=vec2(hash(id+3.1),hash(id+7.7))-.5, q=(f-j*.55)*vec2(1.,2.6);
  float dust=exp(-dot(q,q)*70.)*step(.95,hash(id))*(.45+.55*hash(id+1.3))*smoothstep(.03,.18,o)*smoothstep(2.8,1.4,x);
  float out_=smoothstep(-.004,.005,dist);
  // a stretch of the ring in scarlet: an hour on the dial, or points earned. Clockwise, from the top.
  float turn=fract(atan(n.x,n.y)/6.2832), red=seg.y>seg.x?smoothstep(seg.x-.004,seg.x+.004,turn)*(1.-smoothstep(seg.y-.004,seg.y+.004,turn)):0.;
  vec3 bg=${NIGHT}, cool=vec3(.8,.85,.95), hot=mix(vec3(1.),vec3(1.,.13,.29),red);
  vec3 col=bg+((cool*mix(vec3(1.),hot,.85*exp(-o*5.))*(halo+far+arcs)+hot*band*1.7+dust*.9)*out_)*lum;
  col=mix(col,bg*.3+(mix(cool,hot,red)*exp(dist*14.)*lit*.1)*lum,1.-out_);
  if(rift>.004&&x<1.) col+=torn(d/radius)*(1.-out_)*smoothstep(1.,.86,x)*lum;
  // what the tear sends through the light around: a wave, the ring itself does not move
  if(shock<1.){ float w=o-shock*2.4; col+=vec3(1.,.3,.45)*exp(-w*w*46.)*(1.-shock)*(1.-shock)*out_*(.3+.7*streak)*lum*.8; }
  // the diamond: one point of the ring where the light gets through. At dawn it floods everything.
  vec2 G=center+normalize(vec2(-.5,-.87))*radius; float g=length(p-G), pulse=.8+.2*sin(t*1.3);
  col+=vec3(1.,.22,.36)*exp(-g*g/(radius*radius)*900.)*pulse*lum*(1.-dawn);
  return col;
}
void main(){
  vec2 p=vec2((uv.x-.5)*aspect,uv.y); float dp=horizon-p.y; vec3 col;
  if(dp>0.){
    float z=.06/(dp+.012); vec2 rp=vec2(p.x*z*5.,z*2.4-t*.35); float w=noise(rp)*.65+noise(rp*2.7+3.1)*.35-.5;
    vec2 q=vec2(p.x+w*.018*(1.+dp*6.),horizon+dp*(1.+w*.16)); vec3 r=sky(q)*.6+sky(q+vec2(0.,dp*.08+.006))*.4, bg=${NIGHT};
    col=bg*.8+(r-bg*.9)*mix(.5,.05,smoothstep(0.,radius*2.2,dp));
    col+=(vec3(.85,.88,.95)*smoothstep(.18,.32,w)*exp(-dp*5.)*exp(-abs(p.x-center.x)/radius*.9)*.22+vec3(.8,.85,.95)*exp(-dp*45.)*.045+vec3(.9,.92,.98)*exp(-dp*260.)*(.12+.5*exp(-abs(p.x-center.x)/radius*1.2)))*lum*(1.-dawn);
  } else { col=sky(p); float st=hash(floor(gl_FragCoord.xy)); col+=vec3(.8,.85,.95)*step(.9994,st)*(.3+.3*sin(t*1.7+st*90.))*(1.-dawn); }
  if(dawn>0.){ vec2 G=center+normalize(vec2(-.5,-.87))*radius; vec2 e=p-G; float g=length(e), ray=.5+.5*noise(vec2(atan(e.y,e.x)*9.,t*.3)); col+=vec3(1.,.93,.92)*exp(-g*(9.-8.*dawn))*dawn*(1.+ray)*1.6; col=mix(col,vec3(.957,.965,.984),smoothstep(0.,1.,dawn*2.7-g/(.25+dawn)-(1.-dawn)*ray*.4)); }
  o=vec4(clamp(col,0.,1.),1.); }`;
const BLIT = `in vec2 uv; out vec4 o; uniform sampler2D s; uniform float t; float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} void main(){ o=vec4(texture(s,uv).rgb+(h(gl_FragCoord.xy+fract(t)*100.)-.5)/255.*2.,1.); }`;

const COMMON = `float rnd(int i,float s){ uint n=uint(i)*747796405u+uint(s*977.)*2891336453u+1u; n=((n>>((n>>28u)+4u))^n)*277803737u; n=(n>>22u)^n; return float(n>>8u)/16777216.; }
uniform sampler2D A,B,cola,colb; uniform vec3 at,to; uniform mat3 spin,spin2; uniform float k,t; uniform vec2 res; uniform int side;
float part(int i){ float r=rnd(i,1.)*.55; return smoothstep(r,r+.45,k); } bool loose(int i){ return rnd(i,7.)<.03; } ivec2 cell(int i){ return ivec2(i%side,i/side); }`;
const MOVE =
  COMMON +
  `layout(location=0) in vec3 p; layout(location=1) in vec3 v; out vec3 P,V; uniform vec4 hand; uniform vec3 hole; uniform float dt,pull,drag,flow,burst,grip,swirl;
void main(){ int i=gl_VertexID; ivec2 c=cell(i); float m=part(i), r=rnd(i,2.), s=rnd(i,3.);
  vec3 goal=mix(at+spin*texelFetch(A,c,0).xyz,to+spin2*texelFetch(B,c,0).xyz,m); float fly=4.*m*(1.-m);
  // Between two shapes the hole takes the grains: they go round it on a tilted disc.
  float an=r*6.2832+t*(.5+.5*s)+m*4., far=hole.z*(1.04+.95*s*s); vec3 orbit=vec3(hole.x+cos(an)*far,hole.y+sin(an)*far*.94,sin(an+1.1)*far*.5);
  goal=mix(goal,orbit,fly*swirl);
  bool free_=loose(i); if(free_) goal=vec3(fract(r*17.+t*.007*(s-.4))*res.x*1.2-res.x*.1,fract(s*31.-t*.006*r)*res.y,(rnd(i,5.)-.5)*560.);
  float stiff=pull*(.55+.9*s)*grip; vec3 W=v*exp(-drag*(.8+.4*r)*dt)+(goal-p)*stiff*dt;
  W+=vec3(sin(p.y*.013+t*.9+r*.7)+sin(p.y*.031-t*.6),sin(p.x*.014-t*.8+r*.7)+cos(p.x*.027+t*.5),sin((p.x+p.y)*.011+t+r*6.)*1.6)*flow*(free_?6.:3.4)*dt*(1.+5.*fly);
  vec2 q=p.xy-hand.xy; float l=length(q)+.01, f=exp(-l*l/(hand.w*hand.w))*hand.z; W.xy+=(q/l*5200.+vec2(-q.y,q.x)/l*3200.)*f*dt*(.4+1.1*s); W.z+=f*5600.*dt*(r-.2);
  if(burst>0.){ vec3 d=normalize(vec3((p.xy-at.xy)*.5+vec2(rnd(i,8.)-.5,rnd(i,9.)-.6)*380.,(s-.2)*320.)+.01); W+=d*burst*(300.+1900.*r*r); }
  float sp=length(W); if(sp>4200.) W*=4200./sp; V=W; P=p+V*dt; }`;
const SHOW =
  COMMON +
  `layout(location=0) in vec3 p; layout(location=1) in vec3 v; uniform float dpr,dim,fat,mirror,dawn,refl; uniform vec2 solid,faith; out vec4 col; flat out float soft;
void main(){ int i=gl_VertexID; ivec2 c=cell(i); float m=part(i), r=rnd(i,4.), s=min(1000./max(1000.-p.z,120.),7.), size=mix(texelFetch(A,c,0).w,texelFetch(B,c,0).w,m)*fat; if(loose(i)) size=max(size*.8,1.2);
  vec2 q=res*.5+(p.xy-res*.5)*s; vec4 a=mix(texelFetch(cola,c,0),texelFetch(colb,c,0),m); float fly=4.*m*(1.-m), z=clamp(p.z/170.,-1.,1.); a.rgb*=1.+.34*z*(z>0.?.5:1.);
  float body=mix(solid.x,solid.y,m)*(1.-fly); vec3 n=normalize(p-mix(at,to,m)+.01); float lam=max(dot(n,normalize(vec3(-.5,-.72,.62))),0.); a.rgb=mix(a.rgb,a.rgb*(.3+1.15*lam)+vec3(.55)*pow(lam,14.),body);
  float own=mix(faith.x,faith.y,m); soft=own<.5&&i%30==0&&!loose(i)&&mirror<0.?1.:0.; if(soft>.5){ size=res.x>900.?50.:34.; a.a*=.045; }
  float px=size*s*dpr*(1.-.2*fly), w=(px<1.?px:1.)*dim*(1.-.35*fly)*(1.-smoothstep(3.4,6.5,s)); if(loose(i)) w*=.45;
  // The lake keeps the same grains, lower and broken by the ripples.
  if(mirror>=0.){ float d=mirror-q.y; if(d<0.){ gl_Position=vec4(2.,2.,0.,1.); return; } q.y=mirror+d*(1.02+.03*sin(q.x*.03+t)); float e=d*.05+1.; q.x+=(sin(q.y*.32+t*2.1)+sin(q.y*.11-t*1.3))*e*.9; w*=refl*(res.x>900.?.3:.2)*exp(-d/res.y*(res.x>900.?3.4:7.)); px*=1.25; }
  gl_Position=vec4(q.x/res.x*2.-1.,1.-q.y/res.y*2.,0.,1.); gl_PointSize=clamp(px,1.,170.); col=vec4(a.rgb,a.a*w*(1.-smoothstep(.25,.7,dawn))); }`;
const DOT = `in vec4 col; flat in float soft; out vec4 o; void main(){ float d=length(gl_PointCoord-.5), a=soft>.5?pow(max(0.,1.-d*2.),2.):smoothstep(.5,.34,d); a*=col.a; if(a<.0015) discard; o=vec4(clamp(col.rgb,0.,1.)*a,a*(soft>.5?0.:.72)); }`;

const spinOf = (y, x, s = 1) => {
  const a = Math.cos(y),
    b = Math.sin(y),
    c = Math.cos(x),
    d = Math.sin(x);
  return [a, b * d, -b * c, 0, c, d, b, -a * d, a * c].map((v) => v * s);
};

export function createNuee(canvas, { still = false } = {}) {
  const kit = makeKit(canvas);
  if (!kit) return null;
  const { gl } = kit,
    big = innerWidth > 900,
    side = Math.round(Math.sqrt(big ? 105000 : 46000)),
    N = side * side,
    rnd = seeded(20261224);
  const sky = kit.program(FULL, SKY),
    blit = kit.program(FULL, BLIT),
    move = kit.program(MOVE, `out vec4 o; void main(){ o=vec4(0); }`, [
      "P",
      "V",
    ]),
    show = kit.program(SHOW, DOT),
    tf = gl.createTransformFeedback();
  let W = 1,
    H = 1,
    dpr = 1,
    quality = 1,
    back = null,
    swap = false,
    t = 0,
    burst = 0,
    grip = still ? 1 : 0.05,
    slow = 0,
    seen = 0,
    odd = 0;
  const herd = [0, 1].map(() => ({
    b: gl.createBuffer(),
    v: gl.createVertexArray(),
  }));
  {
    const a = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const r =
          (0.5 + Math.sqrt(rnd()) * 0.7) * Math.max(innerWidth, innerHeight),
        q = rnd() * 6.283;
      a.set(
        [
          innerWidth / 2 + Math.cos(q) * r,
          innerHeight * 0.42 + Math.sin(q) * r,
          (rnd() - 0.5) * 900,
          -Math.sin(q) * 900,
          Math.cos(q) * 900,
          0,
        ],
        i * 6,
      );
    }
    for (const h of herd) {
      gl.bindVertexArray(h.v);
      gl.bindBuffer(gl.ARRAY_BUFFER, h.b);
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_COPY);
      for (const i of [0, 1]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
      }
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  const WHITE = [0.945, 0.96, 1],
    STEEL = [0.62, 0.68, 0.82],
    RED = [1, 0.19, 0.35];
  const silver = (v, red = 0.07) => {
    const j = (rnd() - 0.5) * 0.16;
    return rnd() < red
      ? RED
      : WHITE.map((c, i) =>
          clamp(mix(c, STEEL[i], clamp(v * 0.9 + rnd() * 0.25)) + j),
        );
  };
  const make = (fill, more) => {
    const p = new Float32Array(N * 4),
      c = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) {
      const g = fill(i);
      p.set(g.slice(0, 4), i * 4);
      for (let j = 0; j < 3; j++)
        c[i * 4 + j] = Math.round(clamp(g[4 + j]) * 255);
      c[i * 4 + 3] = Math.round(clamp(g[7] ?? 1) * 255);
    }
    const tex = (inner, type, data) => {
      const x = gl.createTexture();
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, x);
      for (const e of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, e, gl.NEAREST);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        inner,
        side,
        side,
        0,
        gl.RGBA,
        type,
        data,
      );
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      return x;
    };
    const s = {
      p: tex(gl.RGBA32F, gl.FLOAT, p),
      c: tex(gl.RGBA8, gl.UNSIGNED_BYTE, c),
      body: 0,
      own: 0,
      ...more,
    };
    s.drop = () => {
      gl.deleteTexture(s.p);
      gl.deleteTexture(s.c);
    };
    return s;
  };
  const bodyOf = (area) => clamp(Math.sqrt(area / N) * 1.32, 1.05, 7);
  /** Points inside a drawing: more of them on its edge, so that it reads sharp. */
  const inside = (w, h, q, draw) => {
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * q) + 2;
    c.height = Math.ceil(h * q) + 2;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.scale(q, q);
    x.fillStyle = x.strokeStyle = "#fff";
    draw(x);
    const { data } = x.getImageData(0, 0, c.width, c.height),
      full = [],
      edge = [],
      on = (i) => data[i * 4 + 3] > 127;
    for (let y = 1; y < c.height - 1; y++)
      for (let X = 1; X < c.width - 1; X++) {
        const i = y * c.width + X;
        if (!on(i)) continue;
        full.push(i);
        if (!on(i - 1) || !on(i + 1) || !on(i - c.width) || !on(i + c.width))
          edge.push(i);
      }
    return {
      area: full.length / q / q,
      data,
      pick() {
        const l = rnd() > 0.26 || !edge.length ? full : edge,
          i = l[Math.floor(rnd() * l.length)] ?? 0;
        return [
          ((i % c.width) + rnd()) / q,
          (Math.floor(i / c.width) + rnd()) / q,
          i,
        ];
      },
    };
  };
  const calm = (area, g) => clamp((1.5 * area) / (N * g * g), 0.16, 1);
  const FACE = (size) => `800 expanded ${size}px Archivo`;

  const shapes = {
    /** Words, one line or two, set as large as the room allows. */
    word(text, w, h, { red, one } = {}) {
      const pen = document.createElement("canvas").getContext("2d"),
        set = (ls) => {
          pen.font = FACE(200);
          pen.letterSpacing = "-7px";
          const m = ls.map((l) => pen.measureText(l)),
            wide = Math.max(...m.map((x) => x.width)) / 200,
            line = 0.92;
          const size = Math.min(w / wide, h / (line * (ls.length - 1) + 0.98));
          return {
            ls,
            size,
            line,
            widths: m.map((x) => (x.width / 200) * size),
          };
        };
      const parts = text.trim().split(/ +/);
      let best = set([text]);
      for (let i = 1; i < parts.length && !one; i++) {
        const two = set([
          parts.slice(0, i).join(" "),
          parts.slice(i).join(" "),
        ]);
        if (two.size > best.size * 1.12) best = two;
      }
      const { ls, size, line, widths } = best,
        bw = Math.max(...widths),
        bh = size * (line * (ls.length - 1) + 0.98),
        q = Math.min(2, Math.sqrt(1100000 / (bw * bh + 1)));
      const ins = inside(bw, bh, q, (x) => {
        x.font = FACE(size);
        x.letterSpacing = `${-0.035 * size}px`;
        ls.forEach((l, i) =>
          x.fillText(l, (bw - widths[i]) / 2, size * (0.76 + i * line)),
        );
      });
      const grain = Math.min(bodyOf(ins.area), size * 0.07),
        a = calm(ins.area, grain);
      return make(
        () => {
          const [x, y] = ins.pick();
          return [
            x - bw / 2,
            y - bh / 2,
            (rnd() - 0.5) * 24,
            grain * (0.65 + rnd() * rnd() * 1.1),
            ...silver(y / bh, red),
            a,
          ];
        },
        { w: bw, h: bh },
      );
    },
    /** An image cut out on nothing: the flower, in its own colours. */
    cutout(img, w) {
      const h = (w * img.naturalHeight) / img.naturalWidth,
        q = Math.min(2, 640 / w),
        ins = inside(w, h, q, (x) => x.drawImage(img, 0, 0, w, h)),
        g = bodyOf(ins.area);
      return make(
        () => {
          const [x, y, i] = ins.pick();
          return [
            x - w / 2,
            y - h / 2,
            (rnd() - 0.5) * 20,
            g * (0.7 + rnd() * 0.6),
            (ins.data[i * 4] / 255) * 1.15,
            (ins.data[i * 4 + 1] / 255) * 1.15,
            (ins.data[i * 4 + 2] / 255) * 1.15,
          ];
        },
        { own: 0.4 },
      );
    },
    /** The accretion disc: what the swarm is when it writes nothing. */
    disc(R) {
      const g = bodyOf(R * R * 2.4);
      return make(() => {
        const r = 1.05 + 0.95 * Math.pow(rnd(), 2.1),
          a = rnd() * 6.2832,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          fat = (rnd() + rnd() - 1) * 0.05 * r;
        return [
          x * R,
          (z * 0.17 + fat) * R + x * R * 0.06,
          z * R * 0.95,
          g * (0.55 + rnd() * 0.9),
          ...silver((r - 1) * 0.7, 0.12),
          clamp(1.25 - (r - 1.06) * 0.6),
        ];
      });
    },
  };

  function resize() {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    dpr = Math.min(devicePixelRatio || 1, 2) * quality;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const s = (big ? 0.62 : 0.85) * quality,
      bw = Math.max(2, Math.round(W * s)),
      bh = Math.max(2, Math.round(H * s));
    if (back) {
      gl.deleteFramebuffer(back.f);
      gl.deleteTexture(back.t);
    }
    const x = gl.createTexture(),
      f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, x);
    for (const e of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, e, gl.LINEAR);
    for (const e of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, e, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      bw,
      bh,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      x,
      0,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    back = { t: x, f, w: bw, h: bh };
  }
  resize();

  const lean = [0, 0],
    hand = { x: -999, y: -999, near: 0, down: 0 };
  return {
    /** Everything given back to the graphics chip, at once. */
    free() {
      kit.free();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
    shapes,
    resize,
    get size() {
      return [W, H];
    },
    get quality() {
      return quality;
    },
    get time() {
      return t;
    },
    burst(v = 1) {
      if (!still) {
        burst = v;
        grip = 0.04;
      }
    },
    point(x, y, down) {
      hand.x = x;
      hand.y = y;
      hand.down = down ? 1 : 0;
    },
    /** now: { A, B, k, at, to, spin, spin2 (0..1 how much it turns), scale, scale2, sky:{x,y,r,horizon,lum,squash,seg,dawn}, dim } */
    frame(raw, now) {
      if (raw < 0.1 && !still && document.hasFocus()) {
        slow = mix(slow || raw, raw, 0.05);
        if (++seen > 90) {
          seen = 0;
          if (slow > 0.025 && quality > 0.5) {
            quality *= 0.82;
            resize();
          }
        }
      } // fewer pixels rather than fewer images
      const dt = clamp(raw, 0.001, 0.034);
      if (!still) t += dt;
      grip = Math.min(1, grip + dt * (grip < 0.3 ? 0.55 : 1.6));
      const s = now.sky,
        over = hand.x > -900;
      lean[0] = mix(
        lean[0],
        over ? hand.x / W - 0.5 : Math.sin(t * 0.4) * 0.35,
        1 - Math.exp(-dt * 4),
      );
      lean[1] = mix(
        lean[1],
        over ? hand.y / H - 0.5 : Math.sin(t * 0.27) * 0.2,
        1 - Math.exp(-dt * 4),
      );
      hand.near = mix(hand.near, over ? 1 : 0, 1 - Math.exp(-dt * 7));
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      if (odd++ % (quality < 0.8 ? 2 : 1) === 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, back.f);
        gl.viewport(0, 0, back.w, back.h);
        const px = lean[0] * 0.012 * W,
          py = lean[1] * 0.01 * H;
        sky.use({
          t,
          aspect: W / H,
          radius: s.r / H,
          center: [(s.x - px) / H - W / H / 2, 1 - (s.y - py) / H],
          horizon: 1 - s.horizon / H,
          lum: s.lum,
          rift: s.rift,
          tear: s.tear,
          shock: s.shock,
          seg: s.seg,
          dawn: s.dawn,
        });
        kit.quad();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      blit.use({ s: back.t, t });
      kit.quad();
      if (s.dawn > 0.85) return;
      const turn = (a, z) =>
          spinOf(
            still ? 0 : a * Math.sin(t * 0.5) * 0.55 + lean[0] * 0.38,
            still ? 0 : lean[1] * 0.24,
            z,
          ),
        spin = turn(now.spin, now.scale),
        spin2 = turn(now.spin2, now.scale2),
        times = still ? 40 : 1;
      for (let n = 0; n < times; n++) {
        const [r, w] = swap ? [herd[1], herd[0]] : herd;
        move.use({
          A: now.A.p,
          B: now.B.p,
          at: now.at,
          to: now.to,
          spin,
          spin2,
          k: now.k,
          t,
          res: [W, H],
          side,
          dt: still ? 0.03 : dt,
          pull: 84,
          drag: 12,
          flow: still ? 0 : 7,
          swirl: 0.82,
          hole: [s.x, s.y, s.r],
          burst: n ? 0 : burst,
          grip: still ? 1 : grip,
          hand: [
            hand.x,
            hand.y,
            still ? 0 : hand.near * (0.7 + hand.down * 0.8),
            W > 900 ? 78 : 58,
          ],
        });
        burst = 0;
        gl.bindVertexArray(r.v);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, w.b);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, N);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        swap = !swap;
      }
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.bindVertexArray((swap ? herd[1] : herd[0]).v);
      const u = {
        A: now.A.p,
        B: now.B.p,
        cola: now.A.c,
        colb: now.B.c,
        at: now.at,
        to: now.to,
        k: now.k,
        t,
        res: [W, H],
        side,
        dpr,
        fat: 1,
        dim: now.dim,
        solid: [now.A.body, now.B.body],
        faith: [now.A.own, now.B.own],
        dawn: s.dawn,
      };
      show.use({
        ...u,
        refl: s.refl,
        mirror: s.horizon,
        fat: 1.5 * Math.sqrt((now.scale + now.scale2) / 2),
      });
      gl.drawArrays(gl.POINTS, 0, Math.round(N * 0.45));
      show.use({
        ...u,
        mirror: -1,
        fat: Math.sqrt(mix(now.scale, now.scale2, now.k)),
      });
      gl.drawArrays(gl.POINTS, 0, N);
      gl.disable(gl.BLEND);
    },
  };
}
