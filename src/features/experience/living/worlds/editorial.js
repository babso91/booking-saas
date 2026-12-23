// Éditorial: a sheet of satin hangs over the cover, her name woven in it.
// Scrolling lifts it by a corner and shows the lining. Booking lets it fall.
import { Spring, clamp, mix } from "../engine";
import { GLSL, light } from "../gl";
import { fontOf } from "../letters";

const FOLDS = `
uniform float t,calm; uniform vec3 poke; uniform float ratio;
float wob(float x){ return sin(x)+.5*sin(x*2.17+1.3)+.28*sin(x*3.9+.4); }
/** Height of the satin at p (0..1 across, 0..ratio down): folds gathered at the top, loose below, a slow breath. */
float fold(vec2 p){
  float y=p.y/ratio, lean=p.x+.10*sin(p.y*1.6+t*.23)+.05*p.y; float open=mix(.35,1.,smoothstep(0.,.8,y));
  float a=wob(lean*9.+.5*sin(p.y*1.1)+t*.10)*.0250*open, b=wob(lean*19.+p.y*1.4-t*.13)*.0062*mix(1.,.45,y);
  float c=wob((p.x*.9-p.y*.8)*4.2+t*.19)*.0200*smoothstep(.1,.9,y);
  vec2 q=(p-poke.xy)/.17; float d=poke.z*(exp(-dot(q,q))*.055-.02*exp(-dot(q,q)*.3)*(1.+sin(length(q)*5.-t*3.)*.4));
  return a+b+c-d; }`;

const VERTEX =
  `layout(location=0) in vec2 g; uniform vec2 res; uniform float peel,sway; out vec2 p; out float back,depthz; out vec3 across;
` +
  FOLDS +
  `
void main(){ p=vec2(g.x,g.y*ratio); vec2 q=p;
  // A page curl along a slanted line that climbs: past the line the cloth rolls over and shows its lining.
  vec2 d=normalize(vec2(.42,1.)); float far=dot(vec2(1.,ratio),d), R=.10+.05*sin(t*.4)*calm, line=mix(far+.12,-1.25,peel)+.05*sin(p.x*3.+t*.5)*calm*smoothstep(0.,.1,peel); float s=dot(q,d)-line, z=0.; back=0.; float a=clamp(s/R,0.,3.14159);
  if(s>0.){ float along=s<R*3.14159?R*sin(a):-(s-R*3.14159); q+=d*(along-s); z=R*(1.-cos(a)); back=a; }
  z+=fold(p)*(1.-step(1.6,a)*1.6); q.x+=sway*.02*g.y; across=vec3(d,a); depthz=z;
  float k=1.9/(1.9-z); vec2 c=vec2(.5,ratio*.5); vec2 w=(q-c)*k+c; gl_Position=vec4((w.x*2.-1.)*1.05,(1.-w.y/ratio*2.)*1.05,-z*1.4,1.); }`;

const SATIN =
  GLSL +
  `
in vec2 p; in float back,depthz; in vec3 across; out vec4 o; uniform sampler2D woven; uniform vec3 face,lining,thread; uniform float fade,peel; ` +
  FOLDS +
  `
void main(){
  float e=.0016, h=fold(p); vec3 n=normalize(vec3(-(fold(p+vec2(e,0))-h)/e,(fold(p+vec2(0,e))-h)/e,1.));
  float a=across.z; vec2 d=across.xy; bool under=a>1.5708; 
  // The roll tilts the cloth away from us, then we see its other side.
  vec3 axis=vec3(d.x,-d.y,0.); float side=under?-1.:1.; vec3 m=normalize(n-axis*sin(a)*2.2*(under?-.55:1.)); if(under) m.x=-m.x;
  vec3 base=under?lining:face; vec3 v=vec3(0,0,1), r=reflect(-v,m);
  // Satin: long highlights across the thread, never a point.
  float hl=exp(-pow((m.x+.30)*6.,2.))*.95+exp(-pow((m.x-.34)*9.,2.))*.60+exp(-pow((m.y-.42)*4.,2.))*.40; float sky=pow(clamp(r.y*.5+.5,0.,1.),5.);
  float weave=(vn(p*vec2(1400.,260.))-.5)*.05+(vn(p*vec2(300.,1500.))-.5)*.04;
  float lit=.16+.84*clamp(dot(m,normalize(vec3(-.45,.55,.8))),0.,1.);
  float grey=dot(base,vec3(.33)); vec3 sheen=mix(base*3.+.10,base*.9+.20,smoothstep(.0,.30,grey));
  vec3 c=base*lit*(under?1.05:1.)+sheen*hl*(under?.62:.80)*(1.+weave*3.)+sheen*sky*.10; c*=1.+weave;
  if(!under){ vec2 uv=vec2(p.x,p.y/ratio)+n.xy*vec2(.004,-.003); float k=texture(woven,uv).a; vec3 ink=thread*(.40+.52*lit+.40*hl)*(1.+weave*2.); c=mix(c,ink,k); }
  c*=1.-.55*smoothstep(.9,1.57,a)*(1.-step(1.5708,a)); if(under) c*=mix(.42,1.,smoothstep(1.57,2.4,a));
  o=vec4(srgb(shoulder(c)),1)*fade; }`;

const RIBBON = `layout(location=0) in vec2 g; uniform vec2 res; uniform float t,scroll,shown,len,lag; out vec2 q; out float face_,shade_;
vec3 path(float s){ float y=s*len, x=.5+.62*sin(y*.0021+.6)*mix(1.,.86,sin(y*.0007)); return vec3(x*res.x+sin(y*.006-t*.8)*10.+lag*sin(y*.004+1.)*26.,y,0.); }
void main(){ float s=g.y*shown; vec3 a=path(s), b=path(s+.0008); vec2 dir=normalize(b.xy-a.xy), nor=vec2(-dir.y,dir.x); float tw=s*len*.0052+.9*sin(s*len*.0026-t*.5)+lag*.6, c=cos(tw);
  float w=min(res.x*.085,58.)*(1.-smoothstep(.985,1.,g.y)*.0); vec2 at=a.xy+nor*(g.x-.5)*w*c; face_=c; shade_=sin(tw)*(g.x-.5)*2.; q=vec2(g.x,s*len); at.y-=scroll; gl_Position=vec4((at/res*2.-1.)*vec2(1,-1),0,1); }`;
const RIBBON_INK =
  GLSL +
  `in vec2 q; in float face_,shade_; out vec4 o; uniform vec3 face,lining; uniform float len,shown;
void main(){ if(q.y>len*shown-46.*(1.-abs(q.x*2.-1.))) discard; // swallowtail
  vec3 b=face_>0.?face:lining; float n=face_>0.?shade_:-shade_, w=(vn(q*vec2(60.,.9))-.5)*.10; float turn=1.-abs(face_); float hl=exp(-pow((abs(face_)-.72)*5.,2.)); 
  vec3 c=b*(.80+.34*abs(face_)+.12*n)+mix(b*1.8+.05,vec3(1),.12)*hl*.38*(1.+w); c*=1.-.2*turn; float e=smoothstep(0.,.03,q.x)*smoothstep(1.,.97,q.x); o=vec4(srgb(shoulder(c)),1)*mix(e,1.,turn); }`;

const editorial = {
  make(kit, look) {
    const { colour, face } = look,
      { lining, thread } = colour.matter,
      satinField = colour.deep.field,
      { gl } = kit,
      grid = kit.grid(110, 190),
      sheet = kit.mesh([{ size: 2, data: grid.points }], grid.index),
      strip = kit.grid(1, 900),
      band = kit.mesh([{ size: 2, data: strip.points }], strip.index);
    const satin = kit.program(VERTEX, SATIN),
      ribbon = kit.program(RIBBON, RIBBON_INK),
      woven = kit.texture({ mips: true }),
      blank = kit.texture();
    const poke = new Spring(0, 0.45, 0.6),
      sway = new Spring(0, 0.8, 0.35),
      lift = new Spring(0, 0.28, 1),
      lag = new Spring(0, 0.9, 0.4),
      grow = new Spring(0, 0.5, 1);
    let at = [0.5, 0.8],
      key = "",
      breath = 0;

    function weave(f) {
      const now = `${f.w}|${f.h}`;
      if (now === key) return;
      key = now;
      const c = document.createElement("canvas"),
        k = Math.min(2, 2048 / Math.max(f.w, f.h));
      c.width = f.w * k;
      c.height = f.h * k;
      const x = c.getContext("2d");
      x.scale(k, k);
      const words = (face.upper ? look.name.toUpperCase() : look.name)
          .trim()
          .split(/\s+/),
        wide = f.w > 900,
        pad = wide ? 70 : 24;
      x.fillStyle = "#fff";
      x.textBaseline = "alphabetic";
      x.fontKerning = "normal";
      // The last word is the masthead: as wide as the cover allows. The others sit above it, small.
      const big = words.pop(),
        small = words.join(" ");
      x.font = fontOf(face, 100);
      x.letterSpacing = `${face.track * 100}px`;
      const m = x.measureText(big),
        size = Math.min(
          ((f.w - pad * 2) /
            (m.actualBoundingBoxRight + m.actualBoundingBoxLeft)) *
            100,
          f.h * 0.52,
        );
      x.font = fontOf(face, size);
      x.letterSpacing = `${face.track * size}px`;
      const b = x.measureText(big),
        y = wide
          ? f.h * 0.56 + b.actualBoundingBoxAscent * 0.3
          : Math.max(f.h * 0.44, b.actualBoundingBoxAscent + 180);
      x.fillText(
        big,
        pad +
          b.actualBoundingBoxLeft +
          (wide
            ? (f.w -
                pad * 2 -
                b.actualBoundingBoxRight -
                b.actualBoundingBoxLeft) /
              2
            : 0),
        y,
      );
      if (small) {
        const s = Math.min(size * 0.42, wide ? 150 : 74);
        x.font = fontOf(face, s);
        x.letterSpacing = `${face.track * s * 0.7}px`;
        x.fillText(
          small,
          pad + 4 + (wide ? f.w * 0.06 : 0),
          y - b.actualBoundingBoxAscent - s * 0.34,
        );
      }
      kit.fill(woven, c, true);
    }
    return {
      measure: weave,
      press(f) {
        at = [f.hand.x / f.w, f.hand.y / f.w];
        poke.to = 1;
      },
      release() {
        poke.to = 0;
      },
      moment(name) {
        if (name === "choose") {
          at = [0.5, 0.9];
          poke.speed += 7;
        }
        if (name === "booked") breath = 1;
      },
      step(f) {
        weave(f);
        breath *= Math.exp(-f.dt * 0.9);
        const zone = f.zones.opening,
          way = zone ? zone.height - f.h : 1;
        if (f.hand.x > -900 && !poke.to && f.hand.near > 0.5)
          at = [
            mix(at[0], f.hand.x / f.w, 0.12),
            mix(at[1], f.hand.y / f.w, 0.12),
          ];
        else if (poke.to)
          at = [
            mix(at[0], f.hand.x / f.w, 0.35),
            mix(at[1], f.hand.y / f.w, 0.35),
          ];
        lift.to = clamp(
          (f.scroll - (zone?.top ?? 0) - 4) / Math.max(way * 0.92, 1),
        );
        sway.to = clamp(f.speed / 1600, -1, 1);
        lag.to = clamp(f.speed / 1400, -1, 1);
        const end = f.zones.end,
          from = zone ? zone.top + zone.height : 0;
        grow.to =
          zone && end
            ? clamp(
                (f.scroll + f.h * 0.78 - from) /
                  (end.top + end.height * 0.5 - from),
                0,
                1,
              )
            : 0;
        for (const s of [poke, sway, lift, lag, grow]) {
          if (f.still) s.v = s.to;
          else {
            s.step(f.dt / 2);
            s.step(f.dt / 2);
          }
        }
      },
      draw(f) {
        const { opening, end } = f.zones,
          from = opening ? opening.top + opening.height : 0,
          ratio = f.h / f.w;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.DEPTH_TEST);
        const c = {
          face: light(satinField),
          lining: light(lining),
          thread: light(thread),
          t: f.t,
        };
        if (opening && end && f.scroll + f.h > from && f.cover < 1) {
          const len = end.top + end.height * 0.5 - from;
          ribbon.use({
            ...c,
            face: light(lining),
            lining: light(lining).map((v) => v * 0.7),
            res: [f.w, f.h],
            scroll: f.scroll - from,
            shown: grow.v,
            len,
            lag: lag.v,
          });
          band();
        }
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const drape = (peel, extra) => {
          satin.use({
            ...c,
            res: [f.w, f.h],
            ratio,
            calm: f.still ? 0 : 1,
            poke: [...at, poke.v],
            sway: sway.v,
            peel,
            fade: 1,
            woven: extra.woven,
            ...extra,
          });
          sheet();
        };
        if (lift.v < 0.995 && f.cover < 1) drape(lift.v, { woven });
        if (f.cover > 0.001) {
          gl.clear(gl.DEPTH_BUFFER_BIT);
          drape(1 - f.cover, {
            woven: blank,
            thread: c.face,
            poke: [...at, poke.v + breath * 0.8 * Math.sin(f.t * 2)],
          });
        }
      },
    };
  },
};

export default editorial;
