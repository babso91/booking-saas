// Floraison: one flower, grown from her name. It opens as the page scrolls,
// lets its petals go through the page, and opens again when a visit is booked.
import { Spring, clamp, mix, seeded, smooth } from "../engine";
import { FULL, GLSL, light } from "../gl";
import { widest } from "../letters";

const GROW = `
uniform float t,count,open,sizeP,wide,curl,ruffle,cup,layers,spin,lean,zoom,lose; uniform vec2 res,at; uniform mat3 view;
float h1(float n){ return fract(sin(n*91.17)*4375.5); }
/** A point of petal i: u across (-1..1), v from the heart (0) to the tip (1). */
vec3 petal(float i,float u,float v){
  float k=(i+.5)/count, a=i*2.39996+h1(i)*.22, o=smoothstep(0.,1.,clamp(open*1.7-(1.-k)*.7,0.,1.)); // outer petals open first
  float len=sizeP*mix(.46,1.,pow(k,.7))*(1.+.12*(h1(i+4.)-.5))*mix(.55,1.,o), th=mix(.06+.18*k,mix(.70,1.44,pow(k,.80)),o)+lean*(h1(i+9.)-.5)*.3; // angle from the axis
  float bend=mix(-.70,mix(-.45,curl,k),o), w=min(wide,mix(.26,.60,smoothstep(.05,.6,k)))*len*1.12*pow(sin(3.14159*(v*.60+.05)),.85)*sqrt(max(1.-pow(v,6.),0.));
  float s=v*len, ang=th+bend*v*v*.5, r=s*sin(th+bend*v*.5), z=s*cos(th+bend*v*.5)+(1.-k)*.03; 
  float side=u*w, hollow=cup*mix(1.3,.62,o)*u*u*w*(1.-v*v*.92); hollow+=u*w*.16; r-=hollow*cos(ang); z+=hollow*sin(ang)*1.05; // each petal slides one edge under its neighbour
  float wave=ruffle*len*v*v*v*(sin(u*7.+i*2.1)*.5+sin(u*13.+i)*.25)*(.4+.6*abs(u)); z+=wave*sin(ang); r+=wave*cos(ang)*-.6; r+=.035*len;
  float c=cos(a),n=sin(a); return vec3(c*r-n*side,n*r+c*side,z-.12); }
/** A petal that let go: it falls and turns on its own. */
vec3 loose(vec3 p,float i,float gone){ float g=gone*gone; vec3 o=vec3(h1(i+1.)-.5,-1.2*g-.3*gone,.4*gone)*vec3(2.2*gone,1.,1.); float a=gone*(3.+4.*h1(i)),c=cos(a),s=sin(a); p.xz=mat2(c,s,-s,c)*p.xz; p.yz=mat2(c,-s,s,c)*p.yz; return p+o; }`;

const PETAL =
  `layout(location=0) in vec2 g; out vec3 n,wp; out vec2 uv,px; out float k,id;
` +
  GROW +
  `
void main(){ float i=float(gl_InstanceID); k=(i+.5)/count; id=h1(i+2.); uv=vec2(g.x*2.-1.,1.-pow(1.-g.y,1.8)); float e=.02, vv=clamp(uv.y,.03,.95); float gone=clamp(lose*1.5-(1.-k)*1.1-h1(i+7.)*.3,0.,1.);
  vec3 p=petal(i,uv.x,uv.y), x=petal(i,uv.x+e,vv)-petal(i,uv.x-e,vv), y=petal(i,uv.x,vv+e)-petal(i,uv.x,vv-e);
  vec3 q=loose(p,i,gone); n=cross(x,y); if(gone>0.) n=loose(n*1.,i,gone)-loose(vec3(0),i,gone); p=view*q; n=normalize(view*n); wp=p; 
  float d=3.2/(3.2-p.z); vec2 s=at+p.xy*vec2(1,-1)*zoom*d; px=s; gl_Position=vec4((s/res*2.-1.)*vec2(1,-1),-p.z*.3,1); }`;
const PETAL_INK =
  GLSL +
  `in vec3 n,wp; in vec2 uv,px; in float k,id; out vec4 o; uniform sampler2D words; uniform float print; uniform vec2 res; uniform vec3 inkc; uniform vec3 colour,heart,tip,air; uniform float fade,open,adrift;
void main(){ vec3 m=normalize(n); bool back=m.z<0.; if(back) m=-m; vec3 l=normalize(vec3(-.45,.75,.65)); float d=dot(m,l), v=uv.y;
  vec3 b=mix(heart,colour,smoothstep(.10,.72,v)); b=mix(b,tip,smoothstep(.62,1.05,v+.06*abs(uv.x))*(.26+.26*id)); 
  // Fine veins that fan out to the edge.
  float vein=sin(uv.x*26.+vn(uv*vec2(6.,3.))*2.)*.5+.5; b*=1.-.075*pow(vein,3.)*smoothstep(.1,.6,v)*(1.-.4*abs(uv.x)); b*=1.+.05*(vn(uv*60.)-.5);
  float ao=mix(.24,1.,smoothstep(-.02,.70,v))*mix(.70,1.,k)*mix(.8,1.,open); ao=mix(ao,1.,adrift*.85); // deep between the petals
  vec2 spot=px/res; ao=mix(ao,1.,min(1.,textureLod(words,spot,5.).a*1.6)*print*.7); // lighter right around the letters
  float wrap=clamp(d*.55+.45,0.,1.), through=pow(clamp(-d*.5+.5,0.,1.),1.4)*(.30+.7*v); // light coming through the petal
  vec3 c=b*(wrap*wrap*1.10+.16)*ao+b*b*vec3(1.25,1.,.95)*through*.60*ao; c=mix(c*mix(heart/max(max(heart.r,heart.g),heart.b),vec3(1),.45),c,smoothstep(.05,.55,wrap*ao)); c+=pow(1.-m.z,3.)*b*.22*ao; 
  vec3 h=normalize(l+vec3(0,0,1)); c+=pow(max(dot(m,h),0.),26.)*.11*ao; if(back) c*=.92;
  c=mix(c,inkc*(.8+.4*wrap),texture(words,spot).a*print); // her name, printed on the petals
  o=vec4(srgb(shoulder(c)),1)*fade; }`;

const STAMEN =
  `layout(location=0) in vec2 g; out vec3 n; out float head; ` +
  GROW +
  `
void main(){ float i=float(gl_InstanceID), a=i*2.39996, f=sqrt((i+.5)/46.), o=smoothstep(0.,1.,clamp(open*1.7-.7,0.,1.)), th=f*mix(.05,.56,o)+.02, L=sizeP*.36*o*(1.-.18*h1(i)); // kept inside the heart's petals, grown only once they part
  bool ball=g.y>.5; head=ball?1.:0.;
  vec3 dir=vec3(cos(a)*sin(th),sin(a)*sin(th),cos(th)), x=normalize(cross(dir,vec3(.1,.2,1.))), y=cross(dir,x); float an=g.x*6.28318; vec3 p;
  if(ball){ float ph=(g.y-.5)*2.*3.14159; vec3 b=(x*cos(an)+y*sin(an))*sin(ph)+dir*cos(ph); n=b; p=dir*L+b*vec3(.022*sizeP*1.05); } else { n=x*cos(an)+y*sin(an); p=dir*L*g.y*2.+n*.0055*sizeP; }
  p.z-=.05; p=view*p; n=normalize(view*n); float d=3.2/(3.2-p.z); vec2 s=at+p.xy*vec2(1,-1)*zoom*d; gl_Position=vec4((s/res*2.-1.)*vec2(1,-1),-p.z*.3-.002,1); }`;
const STAMEN_INK =
  GLSL +
  `in vec3 n; in float head; out vec4 o; uniform vec3 loud,heart; uniform float fade; void main(){ vec3 m=normalize(n); float d=clamp(dot(m,normalize(vec3(-.45,.75,.65)))*.6+.45,0.,1.); vec3 b=mix(mix(heart,vec3(1),.35),loud,head); vec3 c=b*(d+.12)+pow(max(m.z,0.),30.)*.25*head; o=vec4(srgb(shoulder(c)),1)*fade; }`;

/** The air behind the flower: her ground colour, a soft light, and the flower's own shade. */
const AIR =
  GLSL +
  `in vec2 uv; out vec4 o; uniform vec2 res,at; uniform float zoom,cover,open,seen,print; uniform vec3 field,veil,on; uniform sampler2D words;
void main(){ vec2 p=vec2(uv.x,1.-uv.y)*res; vec2 q=(p-at-vec2(zoom*.10,zoom*.22))/zoom; float s=exp(-dot(q,q)*mix(2.4,.95,open)); float a=max(0.,.24*s*seen*(1.-cover)+(hash(gl_FragCoord.xy)-.5)/90.*step(.004,s*seen)); // the page's own ground shows through, with her name on it
  vec3 c=srgb(field)*(1.-cover-a)+srgb(veil)*cover+srgb(field*.12)*a; o=vec4(mix(c,srgb(on),texture(words,vec2(uv.x,1.-uv.y)).a*print),1.); }`;

const FALL = `layout(location=0) in vec2 g; uniform vec2 res,at; uniform float size,bend; uniform vec3 turn; out vec3 n; out vec2 uv,px; out float k,id;
vec3 leaf(float u,float v){ float w=.60*pow(sin(3.14159*(v*.60+.05)),.85)*sqrt(max(1.-pow(v,6.),0.)); return vec3(u*w,v-.5,bend*(v-.5)*(v-.5)*1.6+u*u*w*.55); }
void main(){ uv=vec2(g.x*2.-1.,1.-pow(1.-g.y,1.8)); k=1.; id=.5; float vv=clamp(uv.y,.04,.94); vec3 p=leaf(uv.x,uv.y), x=leaf(uv.x+.03,vv)-leaf(uv.x-.03,vv), y=leaf(uv.x,vv+.03)-leaf(uv.x,vv-.03); vec3 s=sin(turn),c=cos(turn);
  mat3 m=mat3(c.z,s.z,0,-s.z,c.z,0,0,0,1)*mat3(1,0,0,0,c.x,s.x,0,-s.x,c.x)*mat3(c.y,0,-s.y,0,1,0,s.y,0,c.y); p=m*p; n=normalize(m*cross(x,y)); vec2 w=at+p.xy*vec2(1,-1)*size*(1.+p.z*.25); px=w; gl_Position=vec4((w/res*2.-1.)*vec2(1,-1),0,1); }`;

const floraison = {
  make(kit, look, f0) {
    const { colour } = look,
      { gl } = kit,
      rand = seeded(look.name),
      pick = (a, b) => mix(a, b, rand());
    const air = kit.program(FULL, AIR),
      petals = kit.program(PETAL, PETAL_INK),
      stamens = kit.program(STAMEN, STAMEN_INK),
      fall = kit.program(FALL, PETAL_INK);
    const g1 = kit.grid(14, 22),
      leaf = kit.mesh([{ size: 2, data: g1.points }], g1.index),
      g2 = kit.grid(12, 21),
      pin = kit.mesh([{ size: 2, data: g2.points }], g2.index),
      g3 = kit.grid(8, 12),
      one = kit.mesh([{ size: 2, data: g3.points }], g3.index);
    // Her flower: how many petals, how broad, how ruffled. Her name decides, always the same.
    const kinds = [
        { count: 46, wide: 0.5, curl: 0.45, ruffle: 0.075, cup: 0.55 },
        { count: 60, wide: 0.3, curl: 0.25, ruffle: 0.02, cup: 0.9 },
        { count: 26, wide: 0.58, curl: 0.9, ruffle: 0.11, cup: 0.32 },
        { count: 36, wide: 0.44, curl: 0.62, ruffle: 0.05, cup: 0.5 },
      ],
      own = kinds[Math.floor(rand() * kinds.length)],
      kind =
        {
          pivoine: kinds[0],
          dahlia: kinds[1],
          pavot: kinds[2],
          camelia: kinds[3],
        }[look.pick.fleur] ?? own;
    const dna = {
      count: Math.round(kind.count * pick(0.92, 1.08)),
      wide: kind.wide * pick(0.94, 1.08),
      curl: kind.curl * pick(0.8, 1.2),
      ruffle: kind.ruffle * pick(0.7, 1.3),
      cup: kind.cup * pick(0.85, 1.15),
      sizeP: 1,
      layers: 5,
      lean: pick(0.3, 1),
    };
    const open = new Spring(f0.still ? 0.6 : 0, 1.5, 1),
      yaw = new Spring(0, 0.9, 0.7),
      pitch = new Spring(0, 0.6, 0.8),
      puff = new Spring(0, 0.55, 0.4),
      low = new Spring(f0.h, 0.7, 1);
    let spin = pick(0, 6),
      pace = 0.05,
      grab = false,
      born = 0,
      boom = 0;
    const loose = Array.from({ length: 14 }, (_, i) => ({
      x: rand(),
      y: rand(),
      z: pick(0.6, 1.25),
      size: pick(34, 74),
      turn: [rand() * 6, rand() * 6, rand() * 6],
      s: [pick(0.1, 0.5), pick(0.1, 0.6), pick(-0.4, 0.4)],
      bend: pick(0.2, 0.9),
      i,
    }));
    // The page's texts lie behind the flower in light; the same letters, at the same place, are printed in ink on the petals that cover them.
    const words = kit.texture({ mips: true });
    let print = 1,
      said = "";
    f0.root.style.setProperty("--word", widest(look.name, look.face));
    function write(f) {
      const front = f.root.querySelector("[data-zone=opening]");
      if (!front) return;
      said = front.textContent;
      const k = Math.min(2, f.dpr || 2),
        c = document.createElement("canvas"),
        o = front.getBoundingClientRect(),
        one = document.createRange();
      c.width = Math.round(f.w * k);
      c.height = Math.round(f.h * k);
      const x = c.getContext("2d");
      x.scale(k, k);
      x.fillStyle = "#fff";

      for (const el of front.querySelectorAll("h1, p"))
        for (
          let all = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), node;
          (node = all.nextNode());
        ) {
          const s = getComputedStyle(node.parentElement);
          x.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
          const up = x.measureText("x").fontBoundingBoxAscent,
            text =
              s.textTransform === "uppercase"
                ? node.data.toUpperCase()
                : node.data;
          if (text.length !== node.length) continue;
          for (let i = 0; i < node.length; i++) {
            if (!text[i].trim()) continue;
            one.setStart(node, i);
            one.setEnd(node, i + 1);
            const b = one.getBoundingClientRect();
            x.fillText(text[i], b.left - o.left, b.top - o.top + up);
          }
        }
      kit.fill(words, c, true);
    }
    return {
      free() {
        f0.root.style.removeProperty("--word");
      },
      measure: write,
      press(f) {
        if (
          f.scroll < f.h * 1.3 ||
          f.scroll > (f.zones.end?.top ?? 1e9) - f.h * 0.5
        ) {
          grab = true;
          puff.speed += 2.2;
        }
      },
      release() {
        grab = false;
      },
      moment(name) {
        puff.speed += name === "booked" ? 5 : 1.6;
        if (name === "booked") boom = 1;
      },
      step(f) {
        if (f.root.querySelector("[data-zone=opening]")?.textContent !== said)
          write(f);
        print = mix(
          print,
          f.scroll > f.h * 0.14 || f.cover > 0.3 ? 0 : 1,
          f.still ? 1 : 1 - Math.exp(-f.dt * 9),
        );
        born += f.dt;
        const z = f.zones,
          end = z.end,
          far = z.opening ? z.opening.height - f.h : f.h,
          p = clamp(f.scroll / Math.max(far, 1)),
          last = end && f.scroll > end.top - f.h * 1.2;
        boom *= Math.exp(-f.dt * 0.6);
        open.to = last
          ? smooth(end.top - f.h, end.top - f.h * 0.15, f.scroll)
          : mix(born > 0.2 ? 0.62 : 0, 1, p);
        if (f.cover > 0.5) open.to = boom > 0.02 ? 1 : 0.86;
        if (grab && f.hand.down) {
          pace = mix(pace, f.hand.vx / 130, 0.4);
          pitch.to = clamp(f.hand.vy / 1500, -0.5, 0.5);
        } else {
          pace = mix(pace, 0.07, 1 - Math.exp(-f.dt * 1.3));
          pitch.to = f.tilt[1] * 0.3;
        }
        // Under her steps, never behind them.
        low.to = clamp(f.room + 12 + Math.max(f.w, f.h) * 0.42, f.h, f.h * 1.6);
        yaw.to =
          f.tilt[0] * 0.5 +
          (f.hand.x > -900 ? (f.hand.x / f.w - 0.5) * 0.35 : 0);
        if (!f.still) spin += pace * f.dt;
        for (const s of [open, yaw, pitch, puff, low]) {
          if (f.still) s.v = s.to;
          else {
            s.step(f.dt / 2);
            s.step(f.dt / 2);
          }
        }
        const breeze = f.speed / 5200;
        if (!f.still)
          for (const l of loose) {
            l.x += (Math.sin(f.t * 0.4 + l.i) * 0.012 + 0.006) * f.dt * 2;
            l.y += (0.02 * l.z + Math.abs(breeze) * 0.02) * f.dt * 2;
            l.turn = l.turn.map((v, k) => v + (l.s[k] + breeze * 2) * f.dt);
            if (l.y > 1.12) l.y -= 1.24;
            if (l.x > 1.1) l.x -= 1.2;
          }
      },
      draw(f) {
        const z = f.zones,
          wide = f.w > 900,
          far = z.opening ? z.opening.height - f.h : 0,
          end = z.end,
          last = end && f.scroll > end.top - f.h * 1.2,
          p = clamp(f.scroll / Math.max(far, 1)),
          after = Math.max(0, f.scroll - far);
        const base = Math.min(f.w * (wide ? 0.21 : 0.43), f.h * 0.3),
          zoomIn = mix(1.3, 1.46, p);
        let at = [
            f.w * mix(wide ? 0.47 : 0.5, wide ? 0.6 : 0.5, p),
            f.h * mix(0.54, 0.52, p) - after,
          ],
          zoom = base * zoomIn,
          lose = 0;
        if (last) {
          at = [f.w * 0.5, end.top + f.h * (wide ? 0.4 : 0.36) - f.scroll];
          zoom = base * (wide ? 1.3 : 1.05);
        } else lose = smooth(0, f.h * 0.9, after);
        const c = f.cover,
          center = [f.w * (wide ? 1 : 0.5), wide ? f.h * 0.55 : low.v];
        if (c > 0) {
          at = [
            mix(at[0] > -9e3 ? at[0] : center[0], center[0], c),
            mix(clamp(at[1], -f.h, f.h * 2), center[1], c),
          ];
          zoom = mix(zoom, Math.max(f.w, f.h) * (wide ? 0.33 : 0.46), c);
          lose *= 1 - c;
        }
        const visible = at[1] > -zoom * 1.9 && at[1] < f.h + zoom * 1.9;
        zoom *= 1 + puff.v * 0.05;
        const L = {
          colour: light(colour.main),
          heart: light(colour.matter.heart),
          tip: light(colour.matter.tip),
          loud: light(colour.matter.dust),
          air: light(colour.field),
        };
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        air.use({
          res: [f.w, f.h],
          at,
          zoom,
          cover: c,
          open: open.v,
          seen: visible ? 1 - lose : 0,
          words,
          print,
          on: light(colour.ink),
          field: light(colour.field),
          veil: light(colour.deep.field),
        });
        kit.quad();
        const rx = 0.62 + pitch.v - 0.34 * p,
          ry = yaw.v,
          [sx, cx, sy, cy, sz, cz] = [
            Math.sin(-rx),
            Math.cos(rx),
            Math.sin(ry),
            Math.cos(ry),
            Math.sin(spin),
            Math.cos(spin),
          ],
          mul = (a, b) => {
            const o = [];
            for (let i = 0; i < 3; i++)
              for (let j = 0; j < 3; j++)
                o.push(
                  a[j] * b[i * 3] +
                    a[3 + j] * b[i * 3 + 1] +
                    a[6 + j] * b[i * 3 + 2],
                );
            return o;
          };
        const view = new Float32Array(
            mul(
              mul(
                [cy, 0, -sy, 0, 1, 0, sy, 0, cy],
                [1, 0, 0, 0, cx, sx, 0, -sx, cx],
              ),
              [cz, sz, 0, -sz, cz, 0, 0, 0, 1],
            ),
          ),
          g = {
            ...dna,
            ...L,
            res: [f.w, f.h],
            at,
            view,
            zoom,
            t: f.t,
            adrift: 0,
            words,
            print,
            inkc: light(colour.deep.ink),
            open: clamp(open.v + puff.v * 0.06, 0, 1.1),
            lose,
            spin,
            fade: 1,
          };
        if (visible && lose < 0.99) {
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LEQUAL);
          petals.use(g);
          leaf(dna.count);
          if (lose < 0.4) {
            stamens.use(g);
            pin(46);
          }
        }
        // Petals adrift, in the margins, once the flower let them go.
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        const free = last ? 1 - open.v : lose,
          show = Math.max(free * (1 - c), boom);
        if (show > 0.02)
          for (const l of loose) {
            const inset =
                (wide ? 0.05 : -0.015) - Math.abs((l.x + 0.1) / 0.6 - 1) * 0.08,
              edge = l.i % 2 ? inset : 1 - inset;
            fall.use({
              ...g,
              at: [
                f.w * (boom > 0.05 ? l.x : edge),
                ((((l.y * 1.24 * f.h - f.scroll * 0.12 * l.z) % (f.h * 1.24)) +
                  f.h * 1.24) %
                  (f.h * 1.24)) -
                  f.h * 0.12,
              ],
              size: l.size * (wide ? 1.4 : 1),
              turn: l.turn,
              bend: l.bend,
              fade: show,
              open: 1,
              adrift: 1,
              print: 0,
            });
            one();
          }
      },
    };
  },
};

export default floraison;
