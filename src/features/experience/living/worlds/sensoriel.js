// Sensoriel: the whole page is a basin. Her name and her photos lie under the
// surface; a finger makes real waves; scrolling goes down, from light to deep.
import { clamp, seeded } from "../engine";
import { FULL, GLSL, light, rgb } from "../gl";
import { fontOf } from "../letters";

/** The surface, simulated: height and speed, pushed by drops. */
const WAVES = `in vec2 uv; out vec4 o; uniform sampler2D was; uniform vec2 cell; uniform vec4 drops[6]; uniform float ratio,shift;
void main(){ vec2 at=uv+vec2(0.,shift); vec4 c=texture(was,at); 
  float l=texture(was,at-vec2(cell.x,0)).x,r=texture(was,at+vec2(cell.x,0)).x,d=texture(was,at-vec2(0,cell.y)).x,u=texture(was,at+vec2(0,cell.y)).x;
  float v=(c.y+((l+r+d+u)*.25-c.x)*1.55)*.985, h=(c.x+v)*.9985;
  for(int i=0;i<6;i++){ vec2 q=(uv-drops[i].xy)*vec2(1.,ratio); h+=drops[i].w*exp(-dot(q,q)/(drops[i].z*drops[i].z)); }
  o=vec4(h,v,(r-l)*.5,(u-d)*.5); }`;

const BASIN =
  GLSL +
  `
in vec2 uv; out vec4 o; uniform vec2 res; uniform float t,scroll,sim,cover,shallow,abyss,sunk; uniform sampler2D waves,words; uniform vec4 text; uniform vec3 pale,stone,deep,inkc,sun;
uniform sampler2D photos[5]; uniform vec4 slot[5]; uniform vec2 fit[5]; uniform vec2 focus[5]; uniform int count;
const float TAU=6.2831853;
/** Still water breathing: a dozen crossing waves. Returns its slope, and its curvature in h (xx, yy, xy). */
vec2 ripple(vec2 p,out vec3 h){ vec2 g=vec2(0); h=vec3(0); p+=46.*vec2(vn(p*.0052+t*.03),vn(p*.0052+7.-t*.03));
  for(int i=0;i<12;i++){ float k=float(i), a=k*2.399+.6*sin(k*1.7), l=mix(250.,64.,k/11.), f=TAU/l; vec2 d=vec2(cos(a),sin(a))*f; float s=dot(d,p)+t*(.34+.95*sqrt(f*3.))+k*4.1, m=l*l*.00052*(1.-.35*k/11.);
    g+=d*m*cos(s); float c=-m*sin(s); h+=vec3(d.x*d.x,d.y*d.y,d.x*d.y)*c; }
  return g; }
float round_(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p=vec2(uv.x,1.-uv.y)*res, page=p+vec2(0,scroll), px=1./vec2(textureSize(waves,0)); vec4 w=texture(waves,uv); vec3 h; vec2 g=ripple(page,h);
  // The finger's waves bend light exactly like the others.
  vec2 cell=res*px; vec4 wx=texture(waves,uv+vec2(px.x,0)), wy=texture(waves,uv-vec2(0,px.y)); vec2 gs=vec2(w.z,-w.w)*sim*4.2;
  g+=gs; h+=sim*4.2*vec3((wx.z-w.z)/cell.x,-(wy.w-w.w)/cell.y,(wy.z-w.z)/cell.y);
  float down=mix(smoothstep(shallow,abyss,page.y),1.,cover), depth=mix(20.,34.,down);
  vec2 q=page+g*depth; // where this ray lands on the bottom
  float D=54., det=(1.+D*h.x)*(1.+D*h.y)-D*D*h.z*h.z, caustic=clamp(.42/(abs(det)+.13)-.34,0.,2.3);
  // Handmade tiles: each has its own tone and a softened edge.
  float side=res.x/max(6.,floor(res.x/62.)); vec2 tq=q/side, id=floor(tq), e=abs(fract(tq)-.5); float tone=hash(id+3.), joint=smoothstep(.472,.5,max(e.x,e.y)), swell=smoothstep(.30,.48,max(e.x,e.y));
  vec3 floor_=mix(pale,stone,.10+tone*.34+vn(q*.012)*.16); floor_*=1.-swell*.05; floor_=mix(floor_,mix(stone*.8,pale,.35),joint*.6);
  // Leaves above the basin, out of frame: their shade drifts.
  float leaf=smoothstep(.36,.60,fbm(page*.0031+vec2(t*.030,sin(t*.21)*.09)));
  vec3 c=floor_*mix(.70,.93,leaf)+sun*floor_*caustic*mix(.16,.62,leaf);
  // Her name floats just under the surface and throws its shade on the stone.
  vec2 at=(q-text.xy)/text.zw; if(text.w>0.&&at.y>-.2&&at.y<1.2){
    float sh=textureLod(words,at-vec2(.020,.034),3.4).a; c*=1.-.40*sh;
    vec2 near=(page+g*depth*.28-text.xy)/text.zw; float a=textureLod(words,near,0.).a; vec3 letter=inkc+sun*caustic*.035*leaf; c=mix(c,letter,a*.96); }
  float lit=0.; for(int i=0;i<count;i++){ vec4 s=slot[i]; vec2 m=s.xy+s.zw*.5; vec2 near=page+g*9.; float top=min(s.z*.5,s.w*.5); vec2 l=near-m;
    float d=round_(l,s.zw*.5,mix(26.,top,sunk*step(l.y,0.))); vec2 l2=q-m-vec2(-14.,26.); c*=1.-.42*(1.-smoothstep(-34.,30.,round_(l2,s.zw*.5,mix(26.,top,sunk*step(l2.y,0.)))));
    vec2 z=(near-s.xy)/s.zw; z=z*fit[i]+(1.-fit[i])*focus[i]; vec3 k=vec3(0);
    if(i==0) k=texture(photos[0],z).rgb; else if(i==1) k=texture(photos[1],z).rgb; else if(i==2) k=texture(photos[2],z).rgb; else if(i==3) k=texture(photos[3],z).rgb; else k=texture(photos[4],z).rgb;
    k=lin(k); k=mix(k,k*mix(vec3(1),pale*1.5,.5),.38)*mix(.94,1.04,leaf)+k*sun*caustic*.22; float in_=1.-smoothstep(-1.,1.,d); c=mix(c,k,in_); lit=max(lit,in_); }
  down*=1.-lit*(1.-cover)*.86; // a photo keeps its own light in the deep
  // Going down, the water keeps its own colour and lets less light through.
  vec3 body=deep*(.86+.2*tone-.25*joint)+deep*sun*caustic*.42*(1.-cover*.45); c=mix(c*mix(vec3(1),deep*3.+.3,down),body,down);
  // The sky on the surface.
  vec3 n=normalize(vec3(-g*2.2,1.)); float spark=pow(max(dot(n,normalize(vec3(-.42,.62,1.))),0.),260.); c+=sun*spark*mix(.5,.12,down);
  float ring=length(gs); c+=mix(pale,sun,.6)*clamp(-gs.y*1.3-gs.x*.7,0.,.6)*mix(.55,.35,down)+sun*ring*.05; c*=1.-clamp(gs.y+gs.x*.5,0.,.4)*.55;
  o=vec4(srgb(shoulder(c))+(hash(gl_FragCoord.xy)-.5)/170.,1); }`;

/** Petals adrift: one quad each, a curved shape lit from above, its shade below. */
const DRIFT = `uniform vec2 res,at; uniform float size,turn,grow; out vec2 g; void main(){ vec2 q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*grow; g=q; float s=sin(turn),c=cos(turn); vec2 w=at+mat2(c,s,-s,c)*q*size; gl_Position=vec4((w/res*2.-1.)*vec2(1,-1),0,1); }`;
const PETAL =
  GLSL +
  `in vec2 g; out vec4 o; uniform vec3 colour; uniform float shade,fade,seed,turn;
void main(){ vec2 p=g*1.04; float v=clamp((1.-p.y)*.5,0.,1.); // 0 at the foot, 1 at the tip
  float wide=(.60+.12*seed)*pow(v,.62)*pow(max(1.-v,0.),.30)*1.55, tip=.93-.20*exp(-p.x*p.x/.018); float d=max(abs(p.x+.10*(seed-.5)*(1.-v))-wide,-p.y-tip);
  if(shade>.5){ float k=(1.-smoothstep(-.30,.30,d))*.30*fade; o=vec4(vec3(.05,.08,.07)*k,k); return; }
  float m=1.-smoothstep(-.025,.015,d), x=p.x/max(wide,.05), s=sin(turn),c=cos(turn); vec3 n=normalize(vec3(x*.85,-(v-.55)*1.1,1.)); n.xy=mat2(c,s,-s,c)*n.xy;
  float l=dot(n,normalize(vec3(-.45,-.65,.75))); vec3 base=lin(colour), k=mix(base*base*.75,mix(base,vec3(1),.34),smoothstep(-.02,.75,v)); k*=.62+.50*l; k*=1.-.05*smoothstep(.6,1.,sin(x*13.))*v; k+=pow(max(l,0.),14.)*.12;
  o=vec4(srgb(shoulder(k)),1)*m*fade; }`;

/** Leaves by one side, comes back by the other. */
const around = (v, from, span) => ((((v - from) % span) + span) % span) + from;

const sensoriel = {
  make(kit, look, first) {
    const { colour, face } = look,
      { stone, sun, petal } = colour.matter,
      { gl } = kit,
      N = 176;
    const basin = kit.program(FULL, BASIN),
      drift = kit.program(DRIFT, PETAL),
      waves = kit.program(FULL, WAVES),
      words = kit.texture({ mips: true }),
      empty = kit.texture(),
      rand = seeded(look.name);
    let a = null,
      b = null,
      key = "",
      box = [0, 0, 1, 1],
      drops = [],
      next = 1.2,
      lastScroll = first.scroll,
      slots = [],
      textures = new Map();
    const petals = Array.from({ length: 9 }, (_, i) => ({
      x: rand(),
      y: rand() * 1.1,
      size: 15 + rand() * 15,
      turn: rand() * 6.3,
      spin: (rand() - 0.5) * 0.25,
      vx: 0,
      vy: 0,
      seed: rand(),
      far: 0.8 + rand() * 0.5,
      i,
    }));
    for (const p of petals) p.rest = p.spin;

    /** Her name, set large and light, on one to three lines. */
    function write(f) {
      const zone = f.zones.opening,
        now = `${f.w}|${f.h}|${zone?.top}`;
      if (!zone || now === key) return;
      key = now;
      if (a) {
        gl.deleteFramebuffer(a.f);
        gl.deleteFramebuffer(b.f);
      }
      const m = Math.round(N * clamp(f.h / f.w, 0.5, 2.2));
      a = kit.target(f.w > f.h ? Math.round(N * 1.6) : N, m);
      b = a && kit.target(a.w, a.h);
      const c = document.createElement("canvas"),
        k = Math.min(2, 2048 / Math.max(f.w, 600)),
        wide = f.w > 900,
        W = f.w,
        H = Math.min(f.h * 0.62, wide ? 640 : 520);
      c.width = W * k;
      c.height = H * k;
      const x = c.getContext("2d");
      x.scale(k, k);
      const parts = (face.upper ? look.name.toUpperCase() : look.name)
          .trim()
          .split(/\s+/),
        lines = [];
      for (const p of parts)
        if (lines.length && (lines.at(-1) + " " + p).length <= (wide ? 14 : 6))
          lines[lines.length - 1] += " " + p;
        else lines.push(p);
      let size = Math.min((H / lines.length) * 0.92, 420);
      for (const l of lines) {
        x.font = fontOf(face, 100);
        x.letterSpacing = `${face.track * 100}px`;
        size = Math.min(
          size,
          ((W - (wide ? 160 : 36)) / x.measureText(l).width) * 100,
        );
      }
      x.font = fontOf(face, size);
      x.letterSpacing = `${face.track * size}px`;
      x.textAlign = "center";
      x.fillStyle = "#fff";
      const lead = size * 0.86,
        y0 = H / 2 - (lead * (lines.length - 1)) / 2 + size * 0.3;
      lines.forEach((l, i) =>
        x.fillText(l, W / 2 - size * 0.02, y0 + i * lead),
      );
      kit.fill(words, c, true);
      box = [0, zone.top + (f.h - H) * (wide ? 0.46 : 0.42), W, H];
    }
    const drop = (x, y, size, force) => {
      drops.push([x, 1 - y, size, force]);
    };

    return {
      measure(f) {
        write(f);
        slots = [];
        for (const s of f.slots) {
          // Another photo, or another size of it: read again.
          const src = s.img.currentSrc,
            had = textures.get(s.img);
          if (had?.src !== src) {
            if (had) gl.deleteTexture(had.t);
            textures.delete(s.img);
            try {
              textures.set(s.img, { src, t: kit.fill(kit.texture(), s.img) });
            } catch {
              /* From elsewhere, unreadable: the page shows it itself. */
            }
          }
          const tex = textures.get(s.img)?.t;
          s.img.style.opacity = tex ? 0 : "";
          if (!tex) continue;
          const r = s.img.naturalWidth / s.img.naturalHeight / (s.w / s.h);
          slots.push({
            ...s,
            tex,
            fit: r > 1 ? [1 / r, 1] : [1, r],
            focus: getComputedStyle(s.img)
              .objectPosition.split(" ")
              .map((v) => parseFloat(v) / 100),
          });
        }
      },
      press(f) {
        if (f.cover > 0.9) return;
        drop(f.hand.x / f.w, f.hand.y / f.h, 0.045, -0.62);
        for (const p of petals) push(p, f.hand.x / f.w, f.hand.y / f.h, 0.34);
        if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6);
      },
      moment(name) {
        if (name === "choose") drop(0.5, 0.5, 0.05, -0.3);
        if (name === "booked") {
          [0, 0.16, 0.34].forEach((d, i) =>
            setTimeout(
              () => drop(0.5, 0.42, 0.05 + i * 0.012, -0.55),
              d * 1000,
            ),
          );
          for (const p of petals) push(p, 0.5, 0.42, 0.7);
        }
      },
      step(f) {
        write(f);
        const h = f.hand;
        const pace = Math.hypot(h.vx, h.vy);
        if (h.x > -900 && pace > 60)
          drop(h.x / f.w, h.y / f.h, 0.024, -clamp(pace / 1800, 0, 1) * 0.11);
        next -= f.dt;
        if (next < 0 && !f.still) {
          next = 2.6 + rand() * 3.4;
          drop(rand(), rand() * 0.8 + 0.1, 0.018 + rand() * 0.014, -0.2);
        }
        for (const p of petals) {
          const breeze = Math.sin(f.t * 0.11 + p.i) * 0.0022;
          p.vx += (breeze + 0.0012) * f.dt;
          p.vy += Math.cos(f.t * 0.09 + p.i * 2.1) * 0.0016 * f.dt;
          const calm = Math.exp(-f.dt * 1.1),
            fast = Math.hypot(p.vx, p.vy),
            keep = calm * Math.min(1, 0.055 / (fast || 1));
          p.vx *= keep;
          p.vy *= keep;
          p.spin += (p.rest - p.spin) * (1 - calm);
          if (!f.still) {
            p.x += p.vx * f.dt * 6;
            p.y += p.vy * f.dt * 6;
            p.turn += (p.spin * 0.25 + p.vx * 6) * f.dt;
          }
          p.x = around(p.x, -0.15, 1.3);
          p.y = around(p.y, -0.1, 1.3);
        }
        if (!a || f.still) {
          drops = [];
          return;
        }
        const shift = (f.scroll - lastScroll) / f.h;
        lastScroll = f.scroll;
        if (Math.abs(f.speed) > 300)
          drop(
            rand(),
            f.speed > 0 ? 0.97 : 0.03,
            0.09,
            -clamp(Math.abs(f.speed) / 9000, 0, 0.12),
          );
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        for (let i = 0; i < 2; i++) {
          const now = i ? [] : drops.splice(0, 6);
          while (now.length < 6) now.push([0, 0, 1, 0]);
          gl.bindFramebuffer(gl.FRAMEBUFFER, b.f);
          gl.viewport(0, 0, b.w, b.h);
          waves.use({
            was: a.t,
            cell: [1 / a.w, 1 / a.h],
            drops: new Float32Array(now.flat()),
            ratio: f.h / f.w,
            shift: i ? 0 : -shift,
          });
          kit.quad();
          [a, b] = [b, a];
        }
      },
      draw(f) {
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        const dark = Math.min(f.deep, f.page),
          seenSlots = slots
            .filter(
              (s) =>
                s.y - f.scroll < f.h + 80 &&
                s.y + s.h - f.scroll > -80 &&
                s.x < f.w + 40 &&
                s.x + s.w > -40,
            )
            .slice(0, 5),
          pad = [...seenSlots];
        while (pad.length < 5) pad.push(null);
        basin.use({
          res: [f.w, f.h],
          t: f.t,
          scroll: f.scroll,
          sim: a ? 1 : 0,
          cover: f.cover,
          shallow: dark - f.h * 0.1,
          abyss: dark + 150,
          sunk: 1,
          waves: a ? a.t : empty,
          words,
          text: Math.abs(f.scroll - box[1]) < f.h * 1.4 ? box : [0, 0, 1, 0],
          pale: light(colour.field),
          stone: light(stone),
          deep: light(colour.deep.field),
          inkc: light(colour.ink),
          sun: light(sun),
          photos: pad.map((s) => s?.tex || empty),
          slot: new Float32Array(
            pad.flatMap((s) => (s ? [s.x, s.y, s.w, s.h] : [0, 0, 1, 1])),
          ),
          fit: new Float32Array(pad.flatMap((s) => s?.fit || [1, 1])),
          focus: new Float32Array(pad.flatMap((s) => s?.focus || [0.5, 0.5])),
          count: seenSlots.length,
        });
        kit.quad();
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (const p of petals) {
          // Petals stay on the light water; they do not cross the texts of the deep.
          const y = p.y * f.h - f.scroll * p.far;
          if (y < -60 || y > f.h + 60 || f.cover > 0.98) continue;
          const at = [p.x * f.w, y],
            base = {
              res: [f.w, f.h],
              size: p.size,
              turn: p.turn,
              seed: p.seed,
              fade: 1 - f.cover,
            };
          drift.use({
            ...base,
            at: [at[0] - 9, at[1] + 20],
            grow: 1.35,
            shade: 1,
            colour: [0, 0, 0],
          });
          kit.quad();
          drift.use({ ...base, at, grow: 1, shade: 0, colour: rgb(petal) });
          kit.quad();
        }
      },
    };
    function push(p, x, y, force) {
      const ratio = first.h / first.w,
        dx = p.x - x,
        dy = (p.y - y - (first.scroll * p.far) / first.h) * ratio,
        d = Math.hypot(dx, dy) + 0.05;
      if (d > 0.9) return;
      setTimeout(() => {
        const k = (force * 0.09) / (0.25 + d * 3);
        p.vx += (dx / d) * k;
        p.vy += ((dy / d) * k) / ratio;
        p.spin += (rand() - 0.5) * k * 30;
      }, d * 900);
    }
  },
};

export default sensoriel;
