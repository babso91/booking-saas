// Expressif: her name in inflated gel, and lacquer that pours down the page.
import { Spring, clamp, mix } from "../engine";
import { FULL, GLSL, light } from "../gl";

const GLYPH = 176; // grid of the inflation, on the glyph's long side

/** A letter blown up like a balloon: solves ∇²u = -1 inside its shape. √(2u) is
 *  then exactly a round tube along each stroke, and N = (-∇u, √(2u)) its normal. */
function inflate(kit, char, font, w, h, stretch, size) {
  const scale = Math.min(1, GLYPH / Math.max(w, h)),
    gw = Math.ceil(w * scale) + 6,
    gh = Math.ceil(h * scale) + 6,
    fine = 3;
  const draw = (k) => {
    const c = document.createElement("canvas");
    c.width = gw * k;
    c.height = gh * k;
    const x = c.getContext("2d", { willReadFrequently: k === 1 });
    x.setTransform(
      scale * k,
      0,
      0,
      scale * stretch * k,
      3 * k,
      (3 + h * scale) * k,
    );
    x.font = font.replace("SIZE", size);
    x.fillStyle = "#fff";
    x.textBaseline = "alphabetic";
    x.lineJoin = "round";
    x.fillText(char.text, char.left, -char.down);
    return c;
  };
  const alpha = draw(1).getContext("2d").getImageData(0, 0, gw, gh).data,
    n = gw * gh,
    u = new Float32Array(n),
    mask = new Float32Array(n);
  for (let i = 0; i < n; i++) mask[i] = alpha[i * 4 + 3] / 255;
  for (let pass = 0; pass < 110; pass++)
    for (let y = 1; y < gh - 1; y++)
      for (
        let i = y * gw + 1 + ((y + pass) & 1), end = y * gw + gw - 1;
        i < end;
        i += 2
      )
        if (mask[i] > 0.02)
          u[i] =
            Math.max(
              0,
              u[i] +
                1.86 *
                  ((u[i - 1] + u[i + 1] + u[i - gw] + u[i + gw] + 1) / 4 -
                    u[i]),
            ) * Math.min(1, mask[i] * 1.6);
  const out = new Float32Array(n * 4);
  for (let y = 1; y < gh - 1; y++)
    for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x;
      out[i * 4] = u[i];
      out[i * 4 + 1] = (u[i + 1] - u[i - 1]) / 2;
      out[i * 4 + 2] = (u[i + gw] - u[i - gw]) / 2;
      out[i * 4 + 3] = 1;
    }
  return {
    shape: kit.data(kit.texture(), gw, gh, out),
    mask: kit.fill(kit.texture({ mips: true }), draw(fine), true),
    w: gw / scale,
    h: gh / scale,
  };
}

const GROUND =
  GLSL +
  `
in vec2 uv; out vec4 o; uniform vec2 res; uniform float t,cover,drip; uniform vec3 field[6]; uniform float edge[6]; uniform int count; uniform vec3 pour;
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
/** Distance to a sheet of lacquer that hangs down to y=e, with its drips. */
float sheet(vec2 p,float e,float seed,float len){
  float d=p.y-e, w=res.x/max(5.,floor(res.x/74.)), c=floor(p.x/w);
  for(float i=-1.;i<=1.;i++){ float k=c+i, a=hash(vec2(k,seed)), b=hash(vec2(k+7.,seed*1.7)); if(a<.22) continue;
    float r=w*(.17+.2*b), x=(k+.5+(b-.5)*.3)*w, l=(14.+a*a*92.)*(.55+len)+sin(t*.7+a*20.)*4.;
    vec2 q=vec2(p.x-x,p.y-clamp(p.y,e-200.,e+l)); d=smin(d,length(q)-r,34.); }
  return d; }
void main(){
  vec2 p=vec2(uv.x,1.-uv.y)*res; vec3 c=lin(field[0]); 
  c*=1.+.16*(1.-length((p-res*vec2(.32,.2))/res.y));
  for(int i=0;i<count;i++){
    bool last=i==count-1; float e=edge[i]; vec3 col=lin(last?pour:field[i+1]);
    if(!last && (e>res.y+260.||e<-260.)){ if(e<-260.) c=col; continue; }
    // A section is poured upward from its own top edge: the drips belong to the colour above.
    float s=last?1.:-1., seed=float(i)*3.1+1.; 
    float d=last?sheet(p,e,seed,1.):-sheet(p,e,seed,drip);
    vec2 q=vec2(1.,0.); float dx=last?sheet(p+q.xy,e,seed,1.)-d:-sheet(p+q.xy,e,seed,drip)-d, dy=last?sheet(p+q.yx,e,seed,1.)-d:-sheet(p+q.yx,e,seed,drip)-d;
    vec3 up=last?col:c, down=last?c:col; float in_=last?-d:d; // depth inside the upper lacquer
    vec2 g=(last?1.:-1.)*vec2(dx,dy);
    float a=smoothstep(-.8,.8,in_), rim=1.-smoothstep(0.,20.,in_);
    vec3 n=normalize(vec3(g.x,-g.y,.35+pow(clamp(in_/20.,0.,1.),.5)*2.));
    down*=1.-.34*exp(-max(-in_-0.,0.)/16.)*step(in_,0.);
    vec3 lac=up*(1.-.24*rim)+studio(reflect(vec3(0,0,-1),n))*.55*rim*smoothstep(0.,3.,in_);
    c=mix(down,lac,a);
  }
  o=vec4(srgb(shoulder(c))+(hash(gl_FragCoord.xy)-.5)/200.,1); }`;

const PLACE = `
uniform vec2 res,at,size,tilt,squash; uniform float turn,grow; out vec2 g,w;
void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); g=mix(vec2(-grow),vec2(1.+grow),q); vec2 l=(g-.5)*size*squash; float s=sin(turn),c=cos(turn);
  vec3 p=vec3(l*cos(tilt),dot(l,sin(tilt))); p.xy=mat2(c,s,-s,c)*p.xy; float k=900./(900.-p.z); w=at+p.xy*k;
  gl_Position=vec4((w/res*2.-1.)*vec2(1,-1)/k,0,1./k); }`;

const SHADOW = `in vec2 g,w; out vec4 o; uniform sampler2D mask; uniform float soft,dark,under; uniform vec3 tint;
void main(){ float a=0.; for(int i=0;i<4;i++) a+=textureLod(mask,g+vec2(i&1,i>>1)*.02*soft-.01*soft,soft).a; vec2 b=smoothstep(-.3,.06,g)*smoothstep(1.3,.94,g); o=vec4(tint,1.)*a*.25*dark*b.x*b.y*smoothstep(under-30.,under+46.,w.y); }`;

const GEL =
  GLSL +
  `
in vec2 g,w; out vec4 o; uniform sampler2D shape,mask; uniform vec2 tilt,res; uniform float turn,chrome,dent,t; uniform vec3 colour,ground,flash; uniform vec3 hand; uniform float under; uniform vec2 pool;
void main(){
  float a=texture(mask,g).a*smoothstep(under-30.,under+46.,w.y); if(a<.004) discard; // the lacquer that pours over the page covers the letters too
  vec4 u=texture(shape,g); vec3 n=vec3(-u.y,u.z,sqrt(max(2.*u.x,.0))*.92+.02);
  // The finger presses into the gel.
  vec2 q=(w-hand.xy)/120.; float push=hand.z*dent*exp(-dot(q,q)*1.6); n.xy+=vec2(q.x,-q.y)*push*n.z*1.3; n=normalize(n);
  float s=sin(-turn),c=cos(-turn); n.xy=mat2(c,s,-s,c)*n.xy; n=normalize(n+vec3(tilt.x,-tilt.y,0)*.85*n.z);
  vec3 v=normalize(vec3((res*.5-w)*vec2(1,-1)/1500.,1.)), r=reflect(-v,n); float f=pow(1.-max(dot(n,v),0.),4.), nl=dot(n,normalize(vec3(-.35,.7,.6)));
  vec3 base=lin(colour), gr=lin(ground), k; float soft=studio(r);
  if(chrome>.5){
    float h=r.y+.12*sin(r.x*4.+t*.3); vec3 sky=mix(vec3(.62,.66,.74),vec3(1.05),smoothstep(.05,.75,h)), low=mix(gr*.35,mix(gr,vec3(1),.35),smoothstep(-.05,-.95,h));
    k=mix(low,sky,smoothstep(-.05,.06,h)); k*=1.-.8*exp(-pow((h-.02)*9.,2.)); k+=soft*.55+base*.12; k=mix(k,k*(.55+base),.25);
  } else {
    float thick=clamp(sqrt(2.*u.x)/26.,0.,1.);
    // Light enters the gel and comes out on the far side: brighter, more saturated edges.
    vec3 deep=base*base*.62+base*.3; k=mix(base*1.05,deep,(1.-smoothstep(-.35,.75,nl))*.9);
    k+=base*pow(clamp(-nl*.5+.6,0.,1.),3.)*.35*(1.-thick)+gr*.16*smoothstep(.1,-.9,n.y);
    k=mix(k,vec3(1),clamp(soft*(.5+.5*f)*.86,0.,1.)); k+=f*.22; 
  }
  k+=flash*(.25+f);
  o=vec4(srgb(shoulder(k)),1)*smoothstep(.2,.75,a); if(pool.y>0.) o*=pool.y*exp(-max(w.y-pool.x,0.)/34.)*step(pool.x,w.y); }`;

const expressif = {
  make(kit, look, first) {
    const { colour, face } = look,
      night = colour.deep.field,
      paper = colour.paper.field,
      tones = [colour.matter.a, colour.matter.b, colour.matter.c],
      ground = kit.program(FULL, GROUND),
      shadow = kit.program(PLACE, SHADOW),
      gel = kit.program(PLACE, GEL),
      { gl } = kit;
    let letters = [],
      glyphs = new Map(),
      key = "",
      home = 0,
      born = first.still ? 9 : 0,
      flash = 0,
      standing = false,
      floor = 0,
      seat = "";
    const drip = new Spring(0, 0.9, 0.55);

    /** Fits her name in the opening: tall condensed letters, stretched to fill the phone. */
    function set(f) {
      const zone = f.zones.opening;
      if (!zone) return;
      const now = `${f.w}|${Math.round(zone.height)}`;
      if (now === key) return;
      key = now;
      const words = (face.upper ? look.name.toUpperCase() : look.name)
          .trim()
          .split(/\s+/),
        wide = f.w > 900,
        lines = [];
      const most = wide ? 16 : 7;
      for (const word of words) {
        const lastLine = lines.at(-1);
        if (lastLine && (lastLine + " " + word).length <= most)
          lines[lines.length - 1] += " " + word;
        else lines.push(word);
      }
      const pen = document.createElement("canvas").getContext("2d"),
        font = `${face.weight} SIZEpx ${face.family}`;
      pen.font = font.replace("SIZE", 200);
      const gap = 10,
        sideways = wide ? f.w * 0.07 : 20,
        top = wide ? 90 : 92,
        room = f.h - top - (wide ? 190 : 214),
        old = letters;
      letters = [];
      const each = (room - gap * (lines.length - 1)) / lines.length,
        plans = lines.map((text) => {
          const chars = [...text].map((c) => {
            const m = pen.measureText(c);
            return {
              text: c,
              adv: m.width,
              left: m.actualBoundingBoxLeft,
              w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
              up: m.actualBoundingBoxAscent,
              down: m.actualBoundingBoxDescent,
            };
          });
          const total =
            chars.reduce((s, c) => s + (c.text === " " ? 46 : c.w), 0) +
            7 * (chars.length - 1);
          const size = Math.min(
            ((f.w - sideways * 2) / total) * 200,
            (each * 200) / 144 / 0.8,
          );
          return { chars, total, size };
        });
      const heights = plans.map((p) =>
          Math.min(each, (p.size / 200) * 144 * 1.75),
        ),
        all = heights.reduce((a, b) => a + b, 0) + gap * (lines.length - 1);
      let y = top + (room - all) / 2,
        i = 0;
      plans.forEach((plan, row) => {
        const k = plan.size / 200,
          cap = plan.chars.find((c) => /[A-Z0-9]/.test(c.text))?.up || 144,
          stretch = heights[row] / (cap * k);
        let x = (f.w - plan.total * k) / 2,
          first = true;
        for (const c of plan.chars) {
          if (c.text === " ") {
            x += (46 + 7) * k;
            first = true;
            continue;
          }
          const w = c.w * k,
            h = (c.up + c.down) * k * stretch,
            id = `${c.text}|${Math.round(w)}|${Math.round(h)}`;
          if (!glyphs.has(id))
            glyphs.set(
              id,
              inflate(
                kit,
                { text: c.text, left: c.left * k, down: c.down * k },
                font,
                w,
                h,
                stretch,
                plan.size,
              ),
            );
          const shape = glyphs.get(id),
            hx = x + w / 2,
            hy = y + heights[row] - ((c.up - c.down) * k * stretch) / 2,
            was = old[i],
            tone = tones[(i * 2 + row) % tones.length];
          letters.push({
            first,
            k: 1,
            rest: 0,
            page: null,
            shape,
            hx,
            hy,
            w,
            h,
            r: Math.min(w, h) * 0.42,
            x: was ? was.x : hx,
            y: was ? was.y : hy - f.h * 1.15,
            a: was ? was.a : (i % 2 ? 1 : -1) * 0.5,
            vx: 0,
            vy: 0,
            va: 0,
            tx: new Spring(0, 0.5, 0.42),
            ty: new Spring(0, 0.5, 0.42),
            sq: new Spring(0, 0.34, 0.3),
            dent: new Spring(0, 0.3, 0.5),
            chrome: tone === "chrome",
            colour: tone === "chrome" ? "#ffffff" : tone,
            row,
            wait: (lines.length - 1 - row) * 0.2 + (i % 7) * 0.05,
            late: (lines.length - 1 - row) * 0.16 + (i % 7) * 0.04,
          });
          x += (c.w + 7) * k;
          i++;
          first = false;
        }
        y += heights[row] + gap;
      });
      standing = false;
      seat = "";
      if (f.still || home)
        letters.forEach((l) => {
          l.x = l.hx;
          l.y = l.hy;
          l.a = 0;
        });
    }

    /** While she is being booked, her letters stand on the lacquer under the form, or sink when the form needs the room. */
    function stand(f) {
      const up = f.cover > 0.9;
      if (up !== standing) {
        standing = up;
        held = null;
        seat = "";
        letters.forEach((l, i) => {
          if (up) {
            l.page = { hx: l.hx, hy: l.hy, w: l.w, h: l.h, row: l.row };
            l.x = null;
            l.wait = born + i * 0.06;
          } else {
            Object.assign(l, l.page, {
              k: 1,
              rest: 0,
              a: 0,
              vx: 0,
              vy: 0,
              va: 0,
            });
            l.x = l.hx;
            l.y = l.hy;
          }
        });
      }
      if (!standing) return;
      const now = `${f.w}|${f.h}|${Math.round(f.room)}`;
      if (now === seat) return;
      seat = now;
      const wide = f.w > 900,
        gap = wide ? 8 : 4,
        free = f.h - 58 - f.room - 34,
        tall = Math.max(...letters.map((l) => l.page.h)),
        space = (l, i) => (l.first && i ? 0.34 * l.page.w : 0);
      const width = (list) =>
          list.reduce((s, l, i) => s + l.page.w + space(l, i), 0),
        fit = (list) =>
          Math.min(
            (f.w - (wide ? 160 : 44) - gap * list.length) / width(list),
            clamp(free, 46, wide ? 190 : 150) / tall,
          );
      floor = f.h - 58;
      let cast = letters;
      if (fit(cast) * tall < Math.min(70, free))
        cast = letters.slice(letters.findLastIndex((l) => l.first)); // a long name: only its last word fits
      const k = fit(cast),
        total = width(cast);
      let x = (f.w - total * k - gap * (cast.length - 1)) / 2;
      letters.forEach((l) => {
        const i = cast.indexOf(l);
        l.k = k;
        if (i > 0) x += space(l, i) * k;
        l.w = l.page.w * k;
        l.h = l.page.h * k;
        l.row = 0;
        l.hx = i < 0 ? f.w / 2 : x + l.w / 2;
        l.out = i < 0;
        l.hy = free < 46 || l.out ? f.h + l.h * 1.5 : floor - l.h / 2;
        l.rest = Math.sin(i * 2.4 + 1) * 0.05;
        if (!l.out) x += l.w + gap;
        if (l.x === null) {
          l.x = l.hx;
          l.y = l.out ? l.hy : -l.h - i * 24;
          l.vx = l.vy = 0;
          l.a = (i % 2 ? 1 : -1) * 0.7;
        }
      });
    }

    let held = null;
    return {
      measure: set,
      press(f) {
        const y = f.hand.y + (standing ? 0 : f.scroll - home);
        let best = null;
        for (const l of letters)
          if (
            Math.abs(f.hand.x - l.x) < l.w * 0.6 &&
            Math.abs(y - l.y) < l.h * 0.55
          )
            best = l;
        if (!best || (f.cover > 0.1 && !standing) || y > f.h * 1.05) return;
        held = { l: best, dx: f.hand.x - best.x, dy: y - best.y, at: f.t };
        best.sq.speed -= 5;
        best.dent.to = 1;
        best.tx.speed += (held.dx / best.w) * 9;
        best.ty.speed += (held.dy / best.h) * 9;
        // The blow travels to its neighbours.
        for (const l of letters)
          if (l !== best) {
            const d = Math.hypot(l.x - best.x, l.y - best.y),
              p = 420 / (1 + d / 90);
            l.vx += ((l.x - best.x) / d) * p;
            l.vy += ((l.y - best.y) / d) * p;
            l.va += ((l.x > best.x ? 1 : -1) * p) / 260;
          }
        if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8);
      },
      release() {
        if (held) held.l.dent.to = 0;
        held = null;
      },
      moment(name) {
        if (name === "choose") {
          drip.speed += 6;
          if (standing)
            letters.forEach((l, i) => {
              l.vy -= 380 + ((i * 37) % 5) * 70;
              l.va += (i % 2 ? 1 : -1) * 3;
            });
        }
        if (name === "booked") {
          flash = 1;
          letters.forEach((l) => {
            l.vy -= 700 + Math.random() * 500;
            l.vx += (Math.random() - 0.5) * 900;
            l.va += (Math.random() - 0.5) * 14;
          });
        }
      },
      step(f) {
        set(f);
        stand(f);
        born += f.dt;
        flash *= Math.exp(-f.dt * 3);
        drip.to = clamp(Math.abs(f.speed) / 900, 0, 1.6);
        drip.step(f.dt);
        // The name comes back at the very end of the page.
        const foot = f.zones.end,
          nextHome =
            foot && f.scroll > foot.top - f.h * 1.6
              ? foot.top + foot.height - f.h
              : 0;
        if (nextHome !== home && !standing) {
          home = nextHome;
          if (!f.still)
            letters.forEach((l, i) => {
              l.x = l.hx;
              l.y = l.hy - f.h * 1.1;
              l.vx = l.vy = 0;
              l.a = (i % 2 ? 1 : -1) * 0.5;
              l.wait = born + l.late;
            });
        }
        if (f.still) {
          letters.forEach((l) => {
            l.x = l.hx;
            l.y = l.hy;
            l.a = l.rest;
          });
          return;
        }
        const n = 3,
          dt = f.dt / n,
          lean = f.tilt[0] * 900;
        for (let s = 0; s < n; s++) {
          for (const l of letters) {
            if (born < l.wait) continue;
            if (held?.l === l && f.hand.down) {
              const gx = f.hand.x - held.dx,
                gy = f.hand.y + (standing ? 0 : f.scroll - home) - held.dy;
              l.vx += (gx - l.x) * 900 * dt;
              l.vy += (gy - l.y) * 900 * dt;
              l.vx *= Math.exp(-26 * dt);
              l.vy *= Math.exp(-26 * dt);
            } else {
              l.vx += ((l.hx - l.x) * 62 + lean) * dt;
              l.vy += ((l.hy - l.y) * 62 - (standing ? 0 : f.speed * 0.9)) * dt;
              const drag = Math.exp(-5.2 * dt);
              l.vx *= drag;
              l.vy *= drag;
            }
            l.va += ((l.rest - l.a) * 58 + (l.x - l.hx) * 0.05) * dt;
            l.va *= Math.exp(-4.6 * dt);
            l.x += l.vx * dt;
            l.y += l.vy * dt;
            l.a += l.va * dt;
            if (standing && l.y > l.hy && l.vy > 0 && l.hy < f.h) {
              l.y = l.hy;
              l.sq.speed -= Math.min(3.5, l.vy / 260);
              l.vy *= -0.36;
            } // the lacquer is hard enough to bounce on
          }
          // They are solid: they push each other instead of overlapping.
          for (let i = 0; i < letters.length; i++)
            for (let j = i + 1; j < letters.length; j++) {
              const a = letters[i],
                b = letters[j];
              if (standing && (a.out || b.out)) continue;
              const free = held?.l !== a && held?.l !== b,
                cross = a.row !== b.row;
              if (
                free &&
                (cross
                  ? (b.y - a.y) * (b.hy - a.hy) < 0
                  : (b.x - a.x) * (b.hx - a.hx) < 0)
              )
                continue;
              const dx = b.x - a.x,
                reach = (a.w + b.w) * 0.43,
                over = reach - Math.abs(dx),
                dy = Math.abs(b.y - a.y),
                tall = (a.h + b.h) * 0.43 - dy;
              if (over > 0 && tall > 0) {
                if (over < tall && !cross) {
                  const p = over * 0.32 * Math.sign(dx || 1);
                  a.x -= p;
                  b.x += p;
                  const v = (b.vx - a.vx) * 0.45;
                  if (v * Math.sign(dx) < 0) {
                    a.vx += v;
                    b.vx -= v;
                    const hit = Math.min(1, Math.abs(v) / 500);
                    a.sq.speed -= hit * 3;
                    b.sq.speed -= hit * 3;
                  }
                } else {
                  const p = tall * 0.32 * Math.sign(b.y - a.y || 1);
                  a.y -= p;
                  b.y += p;
                }
              }
            }
        }
        for (const l of letters) {
          l.tx.to =
            clamp(l.vx / 1500, -0.6, 0.6) +
            f.tilt[0] * 0.35 +
            (f.hand.x > -900 && !f.hand.down
              ? ((f.hand.x - f.w / 2) / f.w) * 0.3
              : Math.sin(f.t * 0.7 + l.hx * 0.01) * 0.07);
          l.ty.to =
            clamp(l.vy / 2200, -0.6, 0.6) +
            f.tilt[1] * 0.25 +
            Math.sin(f.t * 0.55 + l.hy * 0.01) * 0.05;
          for (const k of ["tx", "ty", "sq", "dent"]) {
            l[k].step(f.dt / 2);
            l[k].step(f.dt / 2);
          }
        }
      },
      draw(f) {
        // Each time the ground changes, a sheet of lacquer comes down over the one before: only those in sight, and the one that covers the top.
        const sheets = [];
        for (const { kind, top } of f.grounds) {
          const tone = { field: colour.field, paper, deep: night }[kind],
            at = top - f.scroll;
          if (tone === sheets.at(-1)?.tone) continue;
          if (at < -240) sheets.length = 0;
          if (at < f.h + 60) sheets.push({ tone, at });
        }
        sheets.length = Math.min(sheets.length, 6);
        const list = sheets.length ? sheets.map((s) => s.tone) : [colour.field],
          cuts = sheets.slice(1).map((s) => s.at);
        cuts.push(f.cover <= 0 ? -1e4 : mix(-190, f.h + 60, f.cover));
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        const pad = (a, n, v) => [
          ...a,
          ...Array(Math.max(0, n - a.length)).fill(v),
        ];
        ground.use({
          res: [f.w, f.h],
          t: f.t,
          cover: f.cover,
          drip: drip.v,
          field: new Float32Array(
            pad(list, 6, list[0]).flatMap((h) =>
              [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255),
            ),
          ),
          edge: new Float32Array(pad(cuts, 6, 1e5)),
          count: cuts.length,
          pour: rgbOf(night),
        });
        kit.quad();
        const top = standing ? 0 : home - f.scroll;
        if (top < -f.h * 1.1 || top > f.h * 1.3) return;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const under =
            standing || f.cover <= 0 ? -1e4 : mix(-190, f.h + 60, f.cover),
          show = standing ? clamp((f.cover - 0.9) / 0.07) : 1;
        const order = held
          ? [...letters.filter((l) => l !== held.l), held.l]
          : letters;
        for (const l of order) {
          if (standing && l.out) continue;
          const at = [l.x, l.y + top],
            sq = l.sq.v,
            place = {
              res: [f.w, f.h],
              size: [l.shape.w * l.k * show, l.shape.h * l.k * show],
              tilt: [l.tx.v * 0.7, l.ty.v * 0.7],
              squash: [1 - sq * 0.35, 1 + sq * 0.35],
              turn: l.a,
            };
          const far = held?.l === l ? 30 : 17;
          const skin = {
            under,
            grow: 0,
            shape: l.shape.shape,
            mask: l.shape.mask,
            chrome: l.chrome ? 1 : 0,
            dent: l.dent.v,
            t: f.t,
            colour: rgbOf(
              standing && !l.chrome && near(l.colour, night)
                ? colour.loud
                : l.colour,
            ),
            ground: standing ? rgbOf(night) : rgbOf(colour.field),
            flash: light(colour.loud).map((c) => c * flash),
            hand: [f.hand.x, f.hand.y, f.hand.near],
          };
          if (standing)
            gel.use({
              ...place,
              ...skin,
              at: [l.x, 2 * floor - l.y],
              squash: [place.squash[0], -place.squash[1]],
              turn: -l.a,
              pool: [floor, 0.5 * show],
            });
          else
            shadow.use({
              ...place,
              under,
              at: [at[0] + far * 0.55, at[1] + far],
              grow: 0.35,
              mask: l.shape.mask,
              soft: 3.4,
              dark: 0.42,
              tint: rgbOf(colour.field).map((c) => c * 0.12),
            });
          kit.quad();
          gel.use({ ...place, ...skin, at, pool: [0, 0] });
          kit.quad();
        }
      },
    };
  },
};

const rgbOf = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const near = (a, b) =>
  rgbOf(a).every((v, i) => Math.abs(v - rgbOf(b)[i]) < 0.3);

export default expressif;
