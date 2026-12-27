// Tracé: one single line runs through the whole page. It loops around her name,
// passes behind her photos, circles each service and ends on the booking.
import { blend } from "@/features/sites/living";
import { contrast } from "@/features/sites/contrast";

import { Spring, clamp, mix, seeded, smooth } from "../engine";
import { FULL, GLSL, rgb } from "../gl";
import { widest } from "../letters";

/** thick: half-width in pixels; flat: 1 is a round tube, less is a ribbon; soft: size of the curves. */
const LINES = [
  { id: "ruban", kind: 0, thick: 30, flat: 0.05 },
  { id: "corde", kind: 1, thick: 13, flat: 1 },
  { id: "lumiere", kind: 2, thick: 5, flat: 1, dark: true },
  { id: "tube", kind: 3, thick: 13, flat: 1, square: true },
  { id: "pinceau", kind: 4, thick: 22, flat: 0.02 },
];
const STEP = 5,
  WIDE = 1024,
  SPAN = 48; // pixels between two samples; texture width; samples per drawn piece

const PATH = `uniform sampler2D path; uniform float count;
vec4 at(float i){ i=clamp(i,0.,count-1.); float a=floor(i); ivec2 p=ivec2(int(a)%${WIDE},int(a)/${WIDE}); float b=min(a+1.,count-1.); return mix(texelFetch(path,p,0),texelFetch(path,ivec2(int(b)%${WIDE},int(b)/${WIDE}),0),i-a); }`;
const BODY =
  PATH +
  `
layout(location=0) in vec2 g; uniform vec2 res; uniform float from,tip,thick,flat_,scroll,t,kind,halo,zoom; uniform vec4 pluck[4]; out vec3 n,w; out vec2 q; out float s_,wide_;
vec3 where(float i){ vec4 p=at(i); vec3 a=at(i-1.).xyz,b=at(i+1.).xyz; vec2 d=normalize(b.xy-a.xy+1e-4); 
  for(int k=0;k<4;k++){ float age=pluck[k].z; if(age>2.5) continue; float x=(i-pluck[k].x)*${STEP.toFixed(1)}; float front=age*1500.; p.xy+=vec2(-d.y,d.x)*pluck[k].y*exp(-age*2.6)*exp(-max(abs(x)-front,0.)/60.)*cos(x/62.)*cos(age*30.)*smoothstep(0.,.03,age)*exp(-abs(x)/900.); }
  return p.xyz; }
void main(){
  float i=min(from+float(gl_InstanceID)*${SPAN.toFixed(1)}+g.x*${SPAN.toFixed(1)},tip); s_=i; vec4 P=at(i); vec3 p=where(i),a=where(i-1.),b=where(min(i+1.,count-1.)); vec3 T=normalize(b-a+1e-5);
  float end=min(1.,sqrt(max(tip-i,0.)*${STEP.toFixed(1)}/(thick*1.2))), start=min(1.,sqrt(i*${STEP.toFixed(1)}/thick)); float r=thick*P.w*end*(kind==4.?start:1.)*halo; float turn0=kind==0.?sin(i*.0125)*.9+.5*sin(i*.0047+1.):0.; if(halo>1.&&kind==0.) r*=mix(.4,1.,abs(cos(turn0)));
  vec3 up=vec3(0,0,1), B=normalize(cross(T,up)+1e-5), N=cross(B,T); float turn=kind==0.?sin(i*.0125)*.9+.5*sin(i*.0047+1.):0.; float c=cos(turn),s=sin(turn); vec3 B2=B*c+N*s,N2=N*c-B*s;
  float an=g.y*6.2831853; if(halo>1.) { B2=B; N2=N; } vec2 e=vec2(cos(an),sin(an)); float fl=halo>1.?.02:flat_; vec3 o=B2*e.x*r+N2*e.y*r*fl; n=normalize(B2*e.x*fl+N2*e.y); w=p+o; q=vec2(i*${STEP.toFixed(1)},g.y); wide_=r;
  vec2 xy=vec2(w.x,w.y-scroll); float k=1000./(1000.-w.z); xy=(xy-res*.5)*k*zoom+res*.5; gl_Position=vec4(xy/res*2.-1.,-w.z/600.,1.)*vec4(1,-1,1,1); }`;
const SKIN =
  GLSL +
  `in vec3 n,w; in vec2 q; in float s_,wide_; out vec4 o; uniform vec3 tint,field; uniform vec2 lamp,res; uniform float kind,t,thick,tip,scroll,halo,shadow,flash,on;
float win(vec3 r,float s){ vec2 p=r.xy/(1.2+abs(r.z))-lamp*.3; return mix(.12,.5,smoothstep(-.8,.9,r.y))+1.6*box(p,vec2(-.2,.52),vec2(.4,.16),s)+.9*box(p,vec2(.66,0.),vec2(.08,.5),s)+.5*box(p,vec2(-.6,-.1),vec2(.05,.5),s); }
void main(){
  vec3 m=normalize(n); m.y=-m.y; if(m.z<0.) m=-m; vec3 L=normalize(vec3(-.45+lamp.x*.4,.6-lamp.y*.3,.72)); float across=cos(q.y*6.2831853); vec3 T=lin(tint);
  if(shadow>0.){ float a=1.-smoothstep(.1,1.,abs(across)); o=vec4(lin(field)*.12,1.)*a*shadow; return; }
  if(halo>1.){ float a=pow(max(0.,1.-abs(across)),2.4)*clamp((tip-s_)*5./(thick*halo*.7),0.,1.); o=vec4(srgb(T)*a*.62*on,0.); return; }
  vec3 r=reflect(vec3(0,0,-1),m), c; float l=dot(m,L);
  if(kind==0.){ // satin: bright where the ribbon turns to the light, a fine weave, a stitched edge
    float weave=.5+.5*sin(q.x*1.9); float sheen=pow(max(0.,1.-abs(dot(m.xy,normalize(vec2(.5,.8)))-.12)),7.); float edge=smoothstep(.9,.97,abs(across)); c=T*(.46+.66*max(l,0.))+sheen*(T*.55+.1)*.8; c*=.97+.05*weave; c=mix(c,c*.72,edge*.7); if(gl_FrontFacing) c*=.86; }
  else if(kind==1.){ // three strands, twisted
    float tw=q.x/(thick*2.7)+q.y*1.; float st=fract(tw*3./3.*1.5+0.); float hump=sqrt(max(0.,1.-pow(st*2.-1.,2.))); float fib=vn(vec2(q.x*.22+q.y*46.,tw*13.)); vec3 k=normalize(m+vec3((st-.5)*1.15,(st-.5)*.75,0.)); c=T*(.28+.85*max(dot(k,L),0.))*(.42+.62*hump)*(.78+.42*fib)+pow(max(dot(reflect(vec3(0,0,-1),k),L),0.),14.)*.12; }
  else if(kind==2.){ // glass full of light: white at the heart, colour at the rim
    float f=m.z; c=mix(T*1.1,vec3(1.)*.96+T*.25,smoothstep(.35,.95,f))*on+T*.1+win(r,.05)*.08; }
  else if(kind==3.){ bool bare=tint.r>.7&&tint.b>.3; float e=win(r,.05); float ring=0.; 
    if(bare){ c=T*mix(.08,e*1.25+.1,smoothstep(-.1,.2,m.z+.1))+pow(1.-m.z,4.)*.12; } else c=T*(.32+.75*max(l,0.))+max(e-.25,0.)*.42; }
  else { // a loaded brush: bristles, dry where it ran fast
    float b=vn(vec2(q.x*.006,across*17.))*.6+vn(vec2(q.x*.02,across*46.))*.4; float fast=.36+.3*sin(q.x*.0031+1.)+.2*sin(q.x*.0083); float dry=smoothstep(fast+.42,fast+.1,b+.26*pow(abs(across),3.)); dry*=1.-smoothstep(.86,1.,abs(across)+.16*vn(vec2(q.x*.07,across*3.))); if(dry<.02) discard; c=T*(.86+.5*(1.-b)); o=vec4(srgb(c),1.)*dry; return; }
  c+=flash*(T*.7+.2); o=vec4(srgb(shoulder(c)),1.); }`;
const JOINT =
  PATH +
  `layout(location=0) in vec2 g; uniform vec2 res; uniform float scroll,thick,tip,zoom; uniform float joints[48]; out vec3 n,w; out vec2 q; out float s_,wide_;
void main(){ float i=joints[gl_InstanceID]; vec3 p=at(i).xyz,T=normalize(at(i+1.).xyz-at(i-1.).xyz+1e-5),B=normalize(cross(T,vec3(0,0,1))+1e-5),N=cross(B,T); float an=g.y*6.2831853,x=g.x*2.-1.; float lip=abs(x)>.99?.9:abs(x)>.6?1.42:1.24; float r=thick*lip*step(i,tip); vec3 e=B*cos(an)+N*sin(an); w=p+T*x*thick*1.15+e*r; n=normalize(e+T*(abs(x)>.9?sign(x)*.9:0.)); q=vec2(i*5.,g.y); s_=i; wide_=r; float k=1000./(1000.-w.z); vec2 xy=(vec2(w.x,w.y-scroll)-res*.5)*k*zoom+res*.5; gl_Position=vec4(xy/res*2.-1.,-w.z/600.,1.)*vec4(1,-1,1,1); }`;
const GROUND =
  GLSL +
  `in vec2 uv; out vec4 o; uniform vec2 res,from,lamp; uniform float grow,scroll,only; uniform vec3 field,night;
void main(){ vec2 s=vec2(uv.x,1.-uv.y)*res; vec2 p=s+vec2(0.,scroll); float g=(hash(floor(p*1.5))-.5)*.022+(vn(p/3.)-.5)*.016; float r=length(s-from)-grow; float a=smoothstep(1.,-1.,r); vec3 c=mix(field*(1.-.22*exp(-max(r,0.)/40.)*step(.5,grow)),night*(1.+.1*exp(min(r,0.)/26.)),a); c*=1.+.05*(.5-length((s/res-vec2(.3,.2))*vec2(.7,1.))); o=vec4(c+g*(.4+c),1.)*(only>.5?clamp(a+.22*exp(-max(r,0.)/40.)*step(r,140.),0.,1.):1.); }`;

/** Rounds a chain of points: big soft curves, or straight runs with tight elbows. */
function smoothPath(points, square) {
  const out = [];
  if (square) {
    // straight runs, joined by quarter turns
    for (let i = 0; i < points.length; i++) {
      const p = points[i],
        a = points[i - 1],
        b = points[i + 1];
      if (!a || !b) {
        out.push(p);
        continue;
      }
      const la = Math.hypot(p.x - a.x, p.y - a.y),
        lb = Math.hypot(b.x - p.x, b.y - p.y),
        r = Math.min(34, la / 2, lb / 2);
      const s = {
          x: mix(p.x, a.x, r / (la || 1)),
          y: mix(p.y, a.y, r / (la || 1)),
        },
        e = {
          x: mix(p.x, b.x, r / (lb || 1)),
          y: mix(p.y, b.y, r / (lb || 1)),
        };
      for (let k = 0; k <= 10; k++) {
        const t = k / 10,
          u = 1 - t;
        out.push({
          x: u * u * s.x + 2 * u * t * p.x + t * t * e.x,
          y: u * u * s.y + 2 * u * t * p.y + t * t * e.y,
          z: p.z || 0,
          s: 1,
          joint: k === 0 || k === 10,
        });
      }
    }
    return out;
  }
  const P = (i) => points[clamp(i, 0, points.length - 1)],
    knot = (a, b) => Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) ** 0.5);
  for (let i = 0; i < points.length - 1; i++) {
    // centripetal Catmull-Rom: no cusps, whatever the page gives
    const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)],
      t0 = 0,
      t1 = t0 + knot(a, b),
      t2 = t1 + knot(b, c),
      t3 = t2 + knot(c, d);
    for (let k = 0; k < 28; k++) {
      const t = mix(t1, t2, k / 28),
        f = (key) => {
          const v = (p) => p[key] || 0,
            A = ((t1 - t) * v(a) + (t - t0) * v(b)) / (t1 - t0),
            B = ((t2 - t) * v(b) + (t - t1) * v(c)) / (t2 - t1),
            C = ((t3 - t) * v(c) + (t - t2) * v(d)) / (t3 - t2),
            D = ((t2 - t) * A + (t - t0) * B) / (t2 - t0),
            E = ((t3 - t) * B + (t - t1) * C) / (t3 - t1);
          return ((t2 - t) * D + (t - t1) * E) / (t2 - t1);
        };
      out.push({ x: f("x"), y: f("y"), z: f("z"), s: f("s") });
    }
  }
  out.push(points.at(-1));
  return out;
}
/** Points every 6 pixels, each the average of its neighbours: corners become bends. */
function even(points) {
  const flat = [];
  let rest = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1],
      l = Math.hypot(b.x - a.x, b.y - a.y);
    for (; rest < l; rest += 6) {
      const t = rest / l;
      flat.push([
        mix(a.x, b.x, t),
        mix(a.y, b.y, t),
        mix(a.z || 0, b.z || 0, t),
        mix(a.s, b.s, t),
      ]);
    }
    rest -= l;
  }
  const e = points.at(-1);
  flat.push([e.x, e.y, e.z || 0, e.s]);
  return flat.map((_, i) => {
    const k = Math.min(5, i, flat.length - 1 - i),
      sum = [0, 0, 0, 0];
    for (let j = i - k; j <= i + k; j++)
      for (let c = 0; c < 4; c++) sum[c] += flat[j][c] / (2 * k + 1);
    return { x: sum[0], y: sum[1], z: sum[2], s: sum[3] };
  });
}
/** Samples it every STEP pixels: x, y, z, and a width that breathes. */
export function sample(points, square, alive = false) {
  let dense = smoothPath(points, square);
  if (!square) for (let pass = 0; pass < 3; pass++) dense = even(dense);
  const list = [],
    joints = [];
  let rest = 0;
  for (let i = 0; i < dense.length - 1; i++) {
    const a = dense[i],
      b = dense[i + 1],
      l = Math.hypot(b.x - a.x, b.y - a.y);
    if (a.joint) joints.push(list.length);
    for (; rest < l; rest += STEP) {
      const t = rest / l;
      list.push([
        mix(a.x, b.x, t),
        mix(a.y, b.y, t),
        mix(a.z || 0, b.z || 0, t),
        square
          ? 1
          : mix(a.s, b.s, t) *
            (alive
              ? 0.8 +
                0.28 * Math.sin(list.length * 0.013) +
                0.12 * Math.sin(list.length * 0.041)
              : 1),
      ]);
    }
    rest -= l;
  }
  return { list, joints };
}

const trace = {
  make(kit, look, first) {
    const { colour, face } = look,
      night = colour.deep.field,
      line = LINES.find(({ id }) => id === look.pick.trait) ?? LINES[0],
      { gl } = kit,
      tube = kit.grid(SPAN, 18),
      ring = kit.grid(8, 24);
    // A joint's profile needs its corners: the same grid, squeezed to its edges.
    for (let i = 0; i < ring.points.length; i += 2)
      ring.points[i] = [0, 0.005, 0.1, 0.2, 0.5, 0.8, 0.9, 0.995, 1][
        Math.round(ring.points[i] * 8)
      ];
    const body = kit.program(BODY, SKIN),
      joint = line.square ? kit.program(JOINT, SKIN) : null,
      ground = kit.program(FULL, GROUND),
      pieces = kit.mesh([{ size: 2, data: tube.points }], tube.index),
      rings = line.square
        ? kit.mesh([{ size: 2, data: ring.points }], ring.index)
        : null;
    const lamp = [new Spring(0, 0.9, 1), new Spring(0, 0.9, 1)],
      tip = new Spring(0, 1.1, 1),
      tip2 = new Spring(0, 1.1, 0.9),
      plucks = Array.from({ length: 4 }, () => [0, 0, 9, 0]);
    let page = null,
      frame = null,
      key = "",
      key2 = "",
      next = 0,
      stage = 0,
      flash = 0,
      from = [0, 0],
      lit = first.still ? 1 : 0,
      tied = false,
      last = null;
    const store = (made, was) => {
      const n = made.list.length,
        rows = Math.ceil(n / WIDE),
        data = new Float32Array(WIDE * rows * 4);
      made.list.forEach((p, i) => data.set(p, i * 4));
      const t = was?.t || kit.texture();
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA32F,
        WIDE,
        rows,
        0,
        gl.RGBA,
        gl.FLOAT,
        data,
      );
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // half floats are two pixels wide at the bottom of a long page
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      let far = -1e9;
      made.reach = made.list.map((p) => (far = Math.max(far, p[1])));
      return { ...made, t, n };
    };

    /** The way through her page, read from the page itself. */
    function route(f) {
      const doc = f.root,
        top = (el) => {
          const b = el.getBoundingClientRect();
          return {
            x: b.left,
            y: b.top + scrollY,
            w: b.width,
            h: b.height,
            r: b.right,
            b: b.bottom + scrollY,
          };
        },
        wide = f.w > 900,
        w = f.w,
        m = wide ? 60 : 26,
        pts = [],
        go = (x, y, z = 0, s = 1) => pts.push({ x, y, z, s }),
        sq = line.square,
        draw = seeded(look.name),
        words = [...doc.querySelectorAll("[data-zone=opening] h1 span")],
        name = top(doc.querySelector("[data-zone=opening] h1")),
        rows = words.map(top);
      const right = Math.max(
        ...words.map((s) => {
          const r = document.createRange();
          r.selectNodeContents(s);
          return r.getBoundingClientRect().right;
        }),
      );
      // Around her name: in from above, behind the first word, back behind the next, and out below.
      if (sq) {
        go(w * (wide ? 0.72 : 0.8), -40);
        go(w * (wide ? 0.72 : 0.8), name.y - 46);
        go(m, name.y - 46);
        rows.forEach((r, i) => {
          const y = r.y + r.h * 0.56,
            left = i % 2 === 0;
          go(left ? m : w - m, y);
          go(left ? w - m : m, y);
        });
        const l = rows.length % 2 ? w - m : m;
        go(l, name.b + 64);
        go(w * 0.5, name.b + 64);
        go(w * 0.5, f.h + 60);
      } else {
        go(w * 0.86, -60);
        go(w * 0.62, name.y * 0.42);
        go(w * 0.16, name.y * 0.62);
        go(m * 0.4, name.y + rows[0].h * 0.3, -20);
        rows.forEach((r, i) => {
          const y = r.y + r.h * 0.56,
            a = i % 2 ? right : r.x,
            b = i % 2 ? r.x : right;
          go(mix(a, b, 0.28), y - r.h * (0.1 + 0.2 * draw()), -40);
          go(mix(a, b, 0.7), y + r.h * (0.12 + 0.14 * draw()), -40);
          const below = rows[i + 1],
            drop = below ? (below.y + below.h * 0.56 - y) / 2 : r.h * 0.42,
            out = clamp(b + (i % 2 ? -1 : 1) * 60, 4, w - 4);
          go(mix(b, out, 0.7), y + drop * 0.3);
          go(out, y + drop);
        });
        const e = rows.length % 2 ? 1 : 0,
          cx = w * (e ? 0.62 : 0.38),
          cy = name.b + (f.h - name.b) * 0.3,
          r = Math.min(74, (f.h - name.b) * 0.18),
          d = e ? 1 : -1;
        if (r > 40) {
          go(cx + d * r, cy - r * 0.5);
          go(cx + d * r * 0.2, cy + r, 30);
          go(cx - d * r * 1.1, cy, 60);
          go(cx, cy - r, 70);
          go(cx + d * r * 1.1, cy + r * 0.5);
        }
        go(w * 0.5, f.h - 70);
        go(w * 0.5, f.h + 60);
      }
      const zone = (id) => f.zones[id],
        intro = zone("intro");
      let side = 1;
      const edge = (s, out = 0) =>
        s > 0 ? w - m * 0.42 + out : m * 0.42 - out;
      if (intro) {
        const a = intro.top + intro.height;
        if (sq) {
          go(pts.at(-1).x, a - 40);
        } else {
          go(edge(1, 10), intro.top + intro.height * 0.3);
          go(edge(1, -10), intro.top + intro.height * 0.62);
          go(w * 0.5, a - 34);
        }
      }
      const photo = (s) => {
        const c = s.y + s.h / 2,
          l = pts.at(-1);
        side = s.x + s.w / 2 > w / 2 + 4 ? -1 : 1;
        if (wide) side = s.x > w / 2 ? 1 : -1;
        if (sq) {
          const x =
            side > 0
              ? Math.min(w - 16, s.x + s.w + 26)
              : Math.max(16, s.x - 26);
          go(l.x, s.y - 26);
          go(x, s.y - 26);
          go(x, c);
        } else {
          go(side > 0 ? s.x + s.w * 0.9 : s.x + s.w * 0.1, s.y - 22);
          go(clamp(side > 0 ? s.x + s.w + 30 : s.x - 30, 4, w - 4), c, 10);
          go(s.x + s.w * 0.5, s.y + s.h * 0.86, -40);
        }
      };
      const plates = [...doc.querySelectorAll("[data-plate]")].filter(
          (el) => el.offsetParent,
        ),
        foot = doc.querySelector("[data-zone=end] button");

      const service = (el, i) => {
        // each service hangs on the line: a turn around its price
        const b = top(el),
          price = top(el.querySelector("[data-price]")),
          x = price.x + price.w / 2,
          y = price.y + price.h / 2,
          rx = price.w / 2 + 20,
          ry = price.h / 2 + 15;
        if (sq) {
          if (!i) {
            go(pts.at(-1).x, b.y - 24);
            go(m * 0.6, b.y - 24);
          }
          go(m * 0.6, b.b + 8);
          return;
        }
        const thin = [0.5, 0.62, 1, 1, 0.6][line.kind],
          R = rx + 10,
          V = ry + 12,
          up = i ? 0.5 : 0.8;
        go(Math.min(w - 8, x + R * 0.7), mix(y - V, b.y, up), 0, thin);
        go(x + R, y - V * 0.1, 0, thin);
        go(x + R * 0.55, y + V * 0.85, 10, thin);
        go(x - R * 0.45, y + V * 0.95, 20, thin);
        go(x - R, y + V * 0.05, 30, thin);
        go(x - R * 0.5, y - V * 0.9, 36, thin);
        go(x + R * 0.45, y - V * 0.95, 40, thin);
        go(x + R * 0.98, y, 40, thin);
        go(x + R * 0.8, y + V * 1.15, 20, thin);
      };
      const person = () => {
        const me = zone("portrait"),
          h = top(doc.querySelector("[data-zone=portrait] h2"));
        if (sq) {
          go(pts.at(-1).x, h.y - 24);
          go(w - m * 0.6, h.y - 24);
          go(w - m * 0.6, me.top + me.height - 10);
        } else {
          go(w * 0.3, h.y - 40);
          go(w * 0.9, h.y - 14);
          go(edge(1, 16), mix(h.b, me.top + me.height, 0.3));
          go(edge(1, 16), me.top + me.height - 14);
        }
      };
      // Long texts: along the edge, never across them.
      const beside = (r) => {
        const s = pts.at(-1).x > w / 2 ? 1 : -1,
          x = sq ? (s > 0 ? w - m * 0.5 : m * 0.5) : edge(s, 22);
        if (sq) go(pts.at(-1).x, r.top - 10);
        go(x, r.top + (sq ? -10 : Math.min(90, r.height * 0.3)));
        if (!sq && r.height > 600) go(x, r.top + r.height * 0.5);
        go(x, r.top + r.height - 10);
      };
      const portrait = doc.querySelector("[data-zone=portrait] h2");
      [
        ...f.slots.map((s) => [s.y, () => photo(s)]),
        ...plates.map((el, i) => [top(el).y, () => service(el, i)]),
        ...f.rests
          .filter((r) => !intro || Math.abs(r.top - intro.top) > 4)
          .map((r) => [r.top, () => beside(r)]),
        ...(portrait && zone("portrait") ? [[top(portrait).y, person]] : []),
      ]
        .sort((a, b) => a[0] - b[0])
        .forEach(([, go_]) => go_());
      if (foot) {
        const c = top(foot),
          x = c.x + c.w / 2,
          big = Math.min(w * 0.34, f.h * 0.2),
          cy = mix(zone("end").top, c.y, 0.45);
        if (sq) {
          const k = big * 0.9;
          go(pts.at(-1).x, cy - k);
          go(w / 2 - k, cy - k);
          go(w / 2 - k, cy + k);
          go(w / 2 + k * 0.4, cy + k);
          go(w / 2 + k * 0.4, c.y - 6);
        } else {
          go(w / 2 + big, cy - big * 0.6);
          go(w / 2 + big * 0.9, cy + big * 0.4, 10);
          go(w / 2, cy + big * 0.86, 20);
          go(w / 2 - big, cy, 34);
          go(w / 2 - big * 0.1, cy - big * 0.86, 44);
          go(w / 2 + big * 0.62, cy - big * 0.1, 40);
          go(w / 2 + big * 0.1, cy + big * 0.42, 34);
          go(w / 2 - big * 0.42, cy, 40);
          go(w / 2 - big * 0.2, cy - big * 0.3, 44);
          go(w / 2 + big * 1.0, cy + big * 1.1, 10);
          go(x, c.y - 4);
        }
      }
      return pts;
    }
    /** While booking: the line frames the screen, a little further at each answer, and ties itself when it is done. */
    function around(f) {
      const w = f.w,
        h = f.h,
        i = 16 - line.thick * (w > 900 ? 0 : 1),
        r = 46,
        pts = [],
        go = (x, y, z = 0, s = 1) => pts.push({ x, y, z, s }),
        k = Math.min(w * 0.26, clamp(h - f.room - 60, 90, 260) * 0.42),
        cx = w / 2,
        cy = Math.max(f.room + k + 10, h - k * 1.5 - 30);
      if (line.square) {
        go(i, h + 40);
        go(i, i + 44);
        go(w - i, i + 44);
        go(w - i, cy + k);
        go(cx - k * 0.2, cy + k);
        go(cx - k * 0.2, cy);
      } else {
        go(i, h + 60);
        go(i, h * 0.82);
        go(i, h * 0.45);
        go(i + 4, r);
        go(w * 0.5, i - 4);
        go(w - i - 4, r);
        go(w - i, h * 0.45);
        go(w - i, cy - k * 0.4);
        go(cx + k * 0.9, cy + k * 0.7);
        go(cx - k * 0.3, cy + k * 0.2, 14);
        go(cx - k * 1.15, cy - k * 0.45, 24);
        go(cx - k * 0.8, cy - k * 0.95, 26);
        go(cx - k * 0.1, cy, 30);
        go(cx + k * 0.8, cy - k * 0.95, 34);
        go(cx + k * 1.15, cy - k * 0.45, 34);
        go(cx + k * 0.3, cy + k * 0.2, 30);
        go(cx - k * 0.9, cy + k * 0.8, 10);
      }
      return pts;
    }
    {
      // the longest word sets the size of the name
      first.root.style.setProperty("--word", widest(look.name, face));
    }
    const build = (f) => {
      const now = `${f.w}|${f.page}|${Math.round([...f.slots, ...f.plates].reduce((sum, b, i) => sum + b.y * (i + 1), 0))}`;
      if (now === key || !f.zones.opening) return;
      key = now;
      page = store(sample(route(f), line.square, line.flat < 1), page);
    };
    const pick = (list, x, y, base) => {
      let best = 1e9,
        at = -1;
      for (let i = 0; i < list.length; i += 2) {
        const d = Math.hypot(list[i][0] - x, list[i][1] - y);
        if (d < best) {
          best = d;
          at = i;
        }
      }
      return best < base ? at : -1;
    };
    const pluck = (i, force) => {
      plucks[next] = [i, force, 0, 0];
      next = (next + 1) % 4;
    };
    return {
      free() {
        first.root.style.removeProperty("--word");
      },
      measure: build,
      press(f) {
        if (f.cover < 0.05) from = [f.hand.x, f.hand.y];
        if (!page) return;
        const inside = f.cover > 0.5,
          made = inside ? frame : page,
          i = made
            ? pick(made.list, f.hand.x, f.hand.y + (inside ? 0 : f.scroll), 60)
            : -1;
        if (i >= 0) {
          pluck(i, 15);
          if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6);
        }
      },
      moment(what) {
        flash = what === "booked" ? 1 : 0.35;
        if (what === "booked") tied = true;
        else stage = Math.min(stage + 1, 4);
        if (frame) pluck(tip2.v, 9);
      },
      step(f) {
        build(f);
        const over = f.hand.x > -900 && !f.hand.down;
        lamp[0].to = clamp(
          f.tilt[0] * 1.6 +
            (over ? (f.hand.x / f.w - 0.5) * 1.4 : Math.sin(f.t * 0.4) * 0.4),
          -1,
          1,
        );
        lamp[1].to = clamp(
          f.tilt[1] * 1.3 +
            (over ? (f.hand.y / f.h - 0.5) * 1.1 : Math.cos(f.t * 0.3) * 0.3),
          -1,
          1,
        );
        flash *= Math.exp(-f.dt * 2.6);
        lit = Math.min(1, lit + f.dt / 1.6);
        plucks.forEach((p) => (p[2] += f.dt));
        if (page) {
          // it runs ahead of the reader, never back
          const goal = f.scroll + f.h * (f.scroll < 4 ? 1.02 : 0.8),
            end = f.scroll + f.h > f.page - 40;
          let lo = 0,
            hi = page.n - 1;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (page.reach[mid] < goal) lo = mid + 1;
            else hi = mid;
          }
          tip.to = Math.max(
            tip.to > page.n ? 0 : tip.to,
            end ? page.n - 1 : lo,
          );
        }
        if (f.cover < 0.02) {
          stage = 0;
          tied = false;
          tip2.v = tip2.to = 0;
          tip2.speed = 0;
          key2 = "";
        } else {
          const now = `${f.w}|${f.h}|${Math.round(f.room)}`;
          if (now !== key2 && f.room) {
            key2 = now;
            frame = store(sample(around(f), line.square, line.flat < 1), frame);
          }
          if (frame)
            tip2.to =
              frame.n *
              (tied ? 1 : [0.2, 0.32, 0.42, 0.5, 0.56][stage]) *
              smooth(0.5, 0.95, f.cover);
        }
        for (const s of [...lamp, tip, tip2]) {
          if (f.still) {
            s.v = s.to;
            s.speed = 0;
          } else {
            s.step(f.dt / 2);
            s.step(f.dt / 2);
          }
        }
        // Passing over it makes it hum.
        if (
          page &&
          over &&
          f.cover < 0.05 &&
          Math.hypot(f.hand.vx, f.hand.vy) > 260 &&
          f.t - (last || 0) > 0.35
        ) {
          const i = pick(page.list, f.hand.x, f.hand.y + f.scroll, 16);
          if (i >= 0) {
            pluck(i, 8);
            last = f.t;
          }
        }
      },
      draw(f) {
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        const far =
            Math.hypot(
              Math.max(from[0], f.w - from[0]),
              Math.max(from[1], f.h - from[1]),
            ) + 30,
          screen = [f.w, f.h];
        ground.use({
          res: screen,
          from,
          lamp: lamp.map((s) => s.v),
          grow: f.cover >= 0.98 ? far : -200,
          only: 0,
          scroll: f.scroll,
          field: rgb(colour.field),
          night: rgb(night),
        });
        kit.quad();
        const glow = line.id === "lumiere",
          on = glow
            ? (lit >= 1
                ? 1
                : lit < 0.25
                  ? 0.12
                  : Math.sin(lit * 90) > 0.2 - lit
                    ? 1
                    : 0.3) *
              (0.96 + 0.04 * Math.sin(f.t * 47))
            : 1;
        const run = (made, head, scroll, tint, field) => {
          let a = made.n,
            b = 0;
          for (let i = 0; i < Math.min(made.n, head + 1); i += 8) {
            const y = made.list[i][1] - scroll;
            if (y > -90 && y < f.h + 90) {
              a = Math.min(a, i);
              b = Math.max(b, i);
            }
          }
          if (b < a) return;
          const start = Math.max(0, a - 16),
            n = Math.ceil((Math.min(b + 16, head) - start) / SPAN);
          if (n <= 0) return;
          const common = {
            path: made.t,
            count: made.n,
            res: screen,
            from: start,
            tip: head,
            thick: line.thick * (f.w > 900 ? 1.5 : 1),
            flat_: line.flat,
            scroll,
            t: f.t,
            kind: line.kind,
            halo: 1,
            zoom: 1,
            pluck: new Float32Array(plucks.flat()),
            tint: rgb(tint),
            field: rgb(field),
            lamp: lamp.map((s) => s.v),
            shadow: 0,
            flash,
            on,
          };
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          if (glow) {
            gl.blendFunc(gl.ONE, gl.ONE);
            for (const h of [11, 5]) {
              body.use({ ...common, halo: h, on: on * (h > 9 ? 0.4 : 0.7) });
              pieces(n);
            }
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          } else if (line.id !== "pinceau") {
            body.use({
              ...common,
              tip: Math.max(start, head - 5),
              scroll: scroll - 13,
              res: screen,
              halo: 1.5,
              shadow: line.id === "ruban" ? 0.24 : 0.34,
            });
            pieces(n);
          }
          if (line.id !== "pinceau") {
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
          }
          body.use(common);
          pieces(n);
          if (joint) {
            const seen = made.joints
              .filter((i) => i >= start - 20 && i <= b + 20 && i < head)
              .slice(0, 48);
            if (seen.length) {
              joint.use({
                ...common,
                joints: new Float32Array([
                  ...seen,
                  ...Array(48 - seen.length).fill(1e6),
                ]),
              });
              rings(seen.length);
            }
          }
          gl.disable(gl.DEPTH_TEST);
        };
        if (page && f.cover < 0.98)
          run(page, tip.v, f.scroll, colour.main, colour.field);
        if (f.cover > 0) {
          if (f.cover < 0.98) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            ground.use({
              res: screen,
              from,
              grow: f.cover * far,
              only: 1,
              scroll: f.scroll,
              field: rgb(night),
              night: rgb(night),
            });
            kit.quad();
            return;
          }
          if (frame && tip2.v > 2)
            run(
              frame,
              tip2.v,
              0,
              line.dark
                ? colour.main
                : contrast(colour.main, night) > 2.4
                  ? colour.main
                  : blend(colour.field, colour.main, 0.08),
              night,
            );
        }
      },
    };
  },
};

export default trace;
