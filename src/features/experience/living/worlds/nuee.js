// Nuée: tens of thousands of living grains, and one swarm for the whole page. It
// writes her name, becomes her sign, rebuilds her photographs in their own
// colours, counts the hours of each service, then writes the time that is booked.
import { hex, readable, rgb01 } from "@/features/sites/living";

import { Spring, clamp, mix, seeded, smooth } from "../engine";
import { rgb } from "../gl";
import { fontOf, stack } from "../letters";

// What each of her choices (sites/living.ts) does to the swarm.
const MANY = { poussiere: 1, confettis: 0.42, etoiles: 0.2, signe: 0.16 };
const MOODS = {
  souffle: { pull: 46, drag: 10, flow: 9 },
  vif: { pull: 120, drag: 9, flow: 5 },
  tourbillon: { pull: 34, drag: 7, flow: 8, turn: 1 },
  maree: { pull: 52, drag: 10, flow: 4, tide: 1 },
};

const RND = `float rnd(int i,float s){ uint n=uint(i)*747796405u+uint(s*977.)*2891336453u+1u; n=((n>>((n>>28u)+4u))^n)*277803737u; n=(n>>22u)^n; return float(n>>8u)/16777216.; }`;
const TARGET =
  RND +
  `uniform sampler2D A,B,cola,colb; uniform vec3 at,to; uniform mat3 spin,spin2; uniform float k,t; uniform vec2 res; uniform int side;
float part(int i){ float r=rnd(i,1.)*.55; return smoothstep(r,r+.45,k); } bool loose(int i){ return rnd(i,7.)<.035; } ivec2 cell(int i){ return ivec2(i%side,i/side); }`;
const MOVE =
  TARGET +
  `layout(location=0) in vec3 p; layout(location=1) in vec3 v; out vec3 P,V; uniform float dt,roll,pull,drag,flow,turn,tide,burst,grip; uniform vec4 hand;
void main(){ int i=gl_VertexID; ivec2 c=cell(i); float r=rnd(i,2.), m=part(i), s=rnd(i,3.); vec3 a=texelFetch(A,c,0).xyz, b=texelFetch(B,c,0).xyz;
  if(tide>.5){ a.z+=sin(a.x*.021+t*1.5)*17.; a.y+=sin(a.x*.016+t*1.2)*5.; b.z+=sin(b.x*.021+t*1.5)*17.; b.y+=sin(b.x*.016+t*1.2)*5.; }
  vec3 goal=mix(at+spin*a,to+spin2*b,m); float fly=4.*m*(1.-m); vec3 mid2=mix(at,to,m); goal+=fly*vec3(sin(r*40.)*res.x*.36,cos(r*63.)*res.y*.14,sin(r*91.)*300.);
  if(turn>.5&&fly>.001){ vec2 q=goal.xy-mid2.xy; float an=fly*(1.6+r); goal.xy=mid2.xy+mat2(cos(an),sin(an),-sin(an),cos(an))*q; }
  bool free_=loose(i); if(free_) goal=vec3(fract(r*17.+t*.007*(s-.4))*res.x*1.2-res.x*.1,fract(s*31.-t*.006*r)*res.y,(rnd(i,5.)-.5)*560.);
  float stiff=pull*(.55+.9*s)*grip; vec3 V0=v*exp(-drag*(.8+.4*r)*dt)+(goal-p)*stiff*dt;
  V0+=vec3(sin(p.y*.013+t*.9+r*.7)+sin(p.y*.031-t*.6),sin(p.x*.014-t*.8+r*.7)+cos(p.x*.027+t*.5),sin((p.x+p.y)*.011+t+r*6.)*1.6)*flow*(free_?6.:3.6)*dt*(1.+6.*fly);
  vec2 q=p.xy-hand.xy; float l=length(q)+.01, f=exp(-l*l/(hand.w*hand.w))*hand.z; V0.xy+=(q/l*5200.+vec2(-q.y,q.x)/l*2600.*(turn>.5?1.6:.6))*f*dt*(.4+1.1*s); V0.z+=f*5600.*dt*(r-.2);
  if(burst>0.){ vec3 d=normalize(vec3((p.xy-at.xy)*.35+vec2(rnd(i,8.)-.5,rnd(i,9.)-.62)*420.,(s-.3)*260.)+.01); V0+=d*burst*(260.+1500.*r*r)*vec3(1.,1.,1.2); }
  float sp=length(V0); if(sp>3800.) V0*=3800./sp; V=V0; P=p+V*dt; if(!free_) P.y-=roll; }`;
const SHOW =
  TARGET +
  `layout(location=0) in vec3 p; layout(location=1) in vec3 v; uniform float dpr,dim,turn2,glow,fat; uniform vec2 solid,faith; out vec4 col; flat out float own; flat out vec2 rot; flat out float soft;
void main(){ int i=gl_VertexID; ivec2 c=cell(i); float m=part(i), r=rnd(i,4.), s=min(1000./max(1000.-p.z,120.),7.), size=mix(texelFetch(A,c,0).w,texelFetch(B,c,0).w,m); size*=fat; if(loose(i)) size=max(size*.8,1.3); vec2 q=res*.5+(p.xy-res*.5)*s;
  gl_Position=vec4(q.x/res.x*2.-1.,1.-q.y/res.y*2.,0.,1.); vec4 a=mix(texelFetch(cola,c,0),texelFetch(colb,c,0),m); float fly=4.*m*(1.-m), z=clamp(p.z/170.,-1.,1.); a.rgb*=1.+.34*z*(z>0.?.5:1.);
  // The sign is lit like a body: one lamp above on the left, a rim, and its far side falls back.
  float body=mix(solid.x,solid.y,m)*(1.-fly); vec3 n=normalize(p-mix(at,to,m)+.01); float lam=max(dot(n,normalize(vec3(-.5,-.72,.62))),0.), rim=pow(1.-abs(n.z),3.); a.rgb=mix(a.rgb,a.rgb*(.3+1.15*lam)+vec3(.55)*pow(lam,14.)+a.rgb*rim*.35,body); a.a*=mix(1.,.16+.84*smoothstep(-.35,.25,n.z),body);
  // On a dark ground one grain in thirty is a wide, faint halo: the swarm gives light.
  own=mix(faith.x,faith.y,m); soft=glow>.5&&own<.5&&i%30==0&&!loose(i)?1.:0.; if(soft>.5){ size=res.x>900.?62.:44.; a.a*=.1; }
  float px=size*s*dpr*(1.-.25*fly); gl_PointSize=clamp(px,1.,190.); float w=(px<1.?px:1.)*dim*(1.-.45*fly)*(1.-smoothstep(3.4,6.5,s)); if(loose(i)) w*=.4; col=vec4(a.rgb,a.a*w); float an=turn2*(r*6.2832+t*(r-.5)*1.6+v.x*.004); rot=vec2(cos(an),sin(an)); if(glow>.5) col.a=-col.a; }`;
const DOT = `in vec4 col; flat in vec2 rot; flat in float soft,own; uniform sampler2D stamp; uniform float round_; out vec4 o; void main(){ vec2 q=gl_PointCoord-.5; float a, k=abs(col.a); if(soft>.5){ float d=max(0.,1.-length(q)*2.); a=d*d; } else if(round_>.5){ a=smoothstep(.5,.36,length(q)); } else { q=mat2(rot.x,rot.y,-rot.y,rot.x)*q*1.36+.5; a=q.x<0.||q.y<0.||q.x>1.||q.y>1.?0.:texture(stamp,q).a; } a*=k; if(a<.0015) discard; o=vec4(clamp(col.rgb,0.,1.)*a,col.a<0.?a*(soft>.5?0.:mix(.72,1.,own)):a); }`;

const spinOf = (y, x) => {
  const a = Math.cos(y),
    b = Math.sin(y),
    c = Math.cos(x),
    d = Math.sin(x);
  return [a, b * d, -b * c, 0, c, d, b, -a * d, a * c];
};

const nuee = {
  make(kit, look, first) {
    const { gl } = kit,
      { colour, sign, face, pick } = look,
      { forme: form, grain, teintes: colours } = pick,
      mood = MOODS[pick.humeur],
      big = innerWidth > 900,
      side = Math.round(Math.sqrt((big ? 120000 : 56000) * MANY[grain])),
      N = side * side,
      rnd = seeded(look.name + form),
      DIM = 0.96;
    const move = kit.program(MOVE, `out vec4 o; void main(){ o=vec4(0); }`, [
        "P",
        "V",
      ]),
      show = kit.program(SHOW, DOT),
      tf = gl.createTransformFeedback(),
      stamp = kit.texture({ mips: true });
    const mark = sign.image
      ? null
      : sign.text || [...look.name.trim()][0] || "•";
    {
      const c = document.createElement("canvas"),
        s = 128;
      c.width = c.height = s;
      const x = c.getContext("2d");
      x.fillStyle = "#fff";
      x.translate(s / 2, s / 2);
      if (grain === "etoiles") {
        x.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 ? 13 : 62,
            a = (i * Math.PI) / 4;
          x.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
        }
        x.fill();
      } else if (grain === "signe") {
        if (sign.image) {
          const k = 112 / Math.max(sign.image.width, sign.image.height);
          x.drawImage(
            sign.image,
            (-sign.image.width * k) / 2,
            (-sign.image.height * k) / 2,
            sign.image.width * k,
            sign.image.height * k,
          );
          clear(x, s);
        } else {
          x.font = fontOf(face, 108);
          x.textAlign = "center";
          const m = x.measureText(mark),
            k =
              112 /
              Math.max(
                m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
                m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
              );
          x.scale(k, k);
          x.fillText(
            mark,
            (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
            (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
          );
        }
      } else x.fillRect(-46, -30, 92, 60);
      kit.fill(stamp, c, true);
    }
    // Two copies of the swarm: one is read while the other is written.
    const herd = [0, 1].map(() => ({
      b: gl.createBuffer(),
      v: gl.createVertexArray(),
    }));
    {
      const a = new Float32Array(N * 6);
      for (let i = 0; i < N; i++) {
        const r = Math.sqrt(rnd()) * Math.max(innerWidth, innerHeight),
          q = rnd() * 6.283;
        a.set(
          [
            innerWidth / 2 + Math.cos(q) * r,
            innerHeight / 2 + Math.sin(q) * r,
            (rnd() - 0.5) * 900,
            0,
            0,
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
    const main = rgb(colour.main),
      other = rgb(colour.other),
      ink = rgb(colour.ink),
      jitter = () => (rnd() - 0.5) * 0.17;
    let sample = null; // her photographs as a colour field, when she asks for their colours
    const tone = (u, v) => {
      if (colours === "photos" && sample) {
        return sample(clamp(u), clamp(v));
      }
      const j = jitter(),
        m =
          colours === "deux"
            ? smooth(0.2, 0.8, u * 0.75 + v * 0.35 + j)
            : rnd() < 0.12
              ? 0.7
              : 0.16 * (1 - v);
      return (
        colours === "deux"
          ? main.map((c, i) =>
              mix(
                mix(c, other[i], m),
                ink[i],
                (colour.dark ? 0.42 : 0.1) * Math.sin(Math.PI * clamp(m)),
              ),
            )
          : main.map((c, i) => mix(c, ink[i], m))
      ).map((c) => clamp(c + j));
    };
    /** A colour taken from a photograph: livelier, then pushed until it reads on this ground. Where the photograph is black, her own colour. */
    const lift = (c) => {
      const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11,
        want = colour.dark ? Math.max(l, 0.5 + l * 0.4) : Math.min(l, 0.5),
        k = Math.min(want / Math.max(l, 0.04), 3),
        own = smooth(0.12, 0.02, l);
      return rgb01(
        readable(
          hex(c.map((v, i) => mix(want + (v - l) * 1.7 * k, main[i], own))),
          colour.field,
          colour.dark ? 4 : 5,
        ),
      );
    };
    const make = (fill) => {
      // fill(i) → [x, y, z, size, r, g, b, a]
      const p = new Float32Array(N * 4),
        c = new Uint8Array(N * 4);
      for (let i = 0; i < N; i++) {
        const g = fill(i);
        p.set(g.slice(0, 4), i * 4);
        for (let j = 0; j < 4; j++)
          c[i * 4 + j] = Math.round(clamp(g[4 + j] ?? 1) * 255);
      }
      const tex = (inner, type, data) => {
        const t = gl.createTexture();
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.bindTexture(gl.TEXTURE_2D, t);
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
        return t;
      };
      const s = {
        p: tex(gl.RGBA32F, gl.FLOAT, p),
        c: tex(gl.RGBA8, gl.UNSIGNED_BYTE, c),
      };
      s.drop = () => {
        gl.deleteTexture(s.p);
        gl.deleteTexture(s.c);
      };
      return s;
    };
    const bodyOf = (area) =>
      clamp(
        Math.sqrt(area / N) *
          (grain === "poussiere"
            ? 2.05
            : grain === "confettis"
              ? 2.1
              : grain === "etoiles"
                ? 3.1
                : 2.5),
        1.4,
        34,
      );
    /** Points inside a drawing: more of them on its edge, so that it reads sharp. */
    const inside = (c, q, draw) => {
      const x = c.getContext("2d", { willReadFrequently: true });
      draw(x);
      const { data } = x.getImageData(0, 0, c.width, c.height),
        full = [],
        edge = [];
      const at = (i) => data[i * 4 + 3] > 127;
      for (let y = 1; y < c.height - 1; y++)
        for (let X = 1; X < c.width - 1; X++) {
          const i = y * c.width + X;
          if (!at(i)) continue;
          full.push(i);
          if (!at(i - 1) || !at(i + 1) || !at(i - c.width) || !at(i + c.width))
            edge.push(i);
        }
      let x0 = c.width,
        x1 = 0,
        y0 = c.height,
        y1 = 0;
      for (const i of full) {
        const X = i % c.width,
          y = Math.floor(i / c.width);
        x0 = Math.min(x0, X);
        x1 = Math.max(x1, X);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      let n = 0;
      return {
        area: full.length / q / q,
        data,
        pick() {
          if (full.length && rnd() > 0.24)
            for (let t = 0; t < 400; t++) {
              n++;
              const X = x0 + ((n * 0.7548776662466927) % 1) * (x1 - x0 + 1),
                y = y0 + ((n * 0.5698402909980532) % 1) * (y1 - y0 + 1),
                i = Math.floor(y) * c.width + Math.floor(X);
              if (at(i)) return [X / q, y / q, i];
            }
          const i = edge.length
            ? edge[Math.floor(rnd() * edge.length)]
            : (full[Math.floor(rnd() * full.length)] ?? 0);
          return [
            ((i % c.width) + rnd()) / q,
            (Math.floor(i / c.width) + rnd()) / q,
            i,
          ];
        },
      };
    };
    const word = (text, w, h, most, type = face) => {
      const set = stack(text, type, w, h, most),
        q = Math.min(2, Math.sqrt(1400000 / (set.w * set.h))),
        c = document.createElement("canvas");
      c.width = Math.ceil(set.w * q) + 4;
      c.height = Math.ceil(set.h * q) + 4;
      const ins = inside(c, q, (x) => {
          x.scale(q, q);
          x.fillStyle = "#fff";
          for (const r of set.lines) {
            x.font = fontOf(type, r.size);
            x.letterSpacing = `${type.track * r.size}px`;
            x.fillText(r.text, r.x + 1, r.base + 1);
          }
        }),
        size = Math.min(
          bodyOf(ins.area),
          Math.min(...set.lines.map((l) => l.size)) * 0.085,
        );
      return {
        ...make(() => {
          const [x, y] = ins.pick();
          return [
            x - set.w / 2,
            y - set.h / 2,
            (rnd() - 0.5) * 26,
            size * (0.7 + rnd() * rnd() * 1.1),
            ...tone(x / set.w, y / set.h),
            1,
          ];
        }),
        w: set.w,
        h: set.h,
      };
    };
    // Drawn in any order: the first half of the swarm is still the whole picture, only lighter.
    const order = Uint32Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const picture = (s) => {
      const c = document.createElement("canvas"),
        W = 300,
        H = Math.round((W * s.h) / s.w);
      c.width = W;
      c.height = H;
      const x = c.getContext("2d", { willReadFrequently: true }),
        { naturalWidth: iw, naturalHeight: ih } = s.img,
        k = Math.max(W / iw, H / ih),
        // Framed as the page frames it: on the point she chose.
        [fx, fy] = getComputedStyle(s.img)
          .objectPosition.split(" ")
          .map((v) => parseFloat(v) / 100);
      x.drawImage(s.img, (W - iw * k) * fx, (H - ih * k) * fy, iw * k, ih * k);
      let data;
      try {
        data = x.getImageData(0, 0, W, H).data;
      } catch {
        return null;
      }
      const cols = Math.ceil(Math.sqrt((N * s.w) / s.h)),
        rows = Math.ceil(N / cols),
        size = Math.sqrt((s.w * s.h) / N) * 1.42;
      return Object.assign(
        make((i) => {
          const n = order[i],
            u = ((n % cols) + rnd()) / cols,
            v = clamp((Math.floor(n / cols) + rnd()) / rows, 0, 0.999),
            o =
              (Math.floor(v * H) * W + Math.floor(clamp(u, 0, 0.999) * W)) * 4,
            l = (data[o] + data[o + 1] + data[o + 2]) / 765;
          return [
            (u - 0.5) * s.w,
            (v - 0.5) * s.h,
            (l - 0.5) * 60,
            size,
            data[o] / 255,
            data[o + 1] / 255,
            data[o + 2] / 255,
            1,
          ];
        }),
        { own: 1 },
      );
    };
    /** Behind a long text: a few faint stars, the others put out. */
    const quiet = (w, h) =>
      make((i) => [
        (rnd() - 0.5) * w,
        (rnd() - 0.5) * h,
        (rnd() - 0.5) * 300,
        1.6,
        ...main,
        i % 200 ? 0 : 0.5,
      ]);
    const symbol = (R) => {
      if (form === "signe") {
        const q = 1.6,
          S = Math.ceil(R * 2 * q),
          c = document.createElement("canvas");
        c.width = c.height = S;
        const own = sign.image;
        const ins = inside(c, q, (x) => {
            x.translate(S / 2, S / 2);
            x.fillStyle = "#fff";
            if (own) {
              const k = (S * 0.94) / Math.max(own.width, own.height);
              x.drawImage(
                own,
                (-own.width * k) / 2,
                (-own.height * k) / 2,
                own.width * k,
                own.height * k,
              );
              clear(x, S);
            } else {
              x.font = fontOf(face, 100);
              const m = x.measureText(mark),
                k =
                  (S * 0.94) /
                  Math.max(
                    m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
                    m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
                  );
              x.scale(k, k);
              x.fillText(
                mark,
                (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
                (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
              );
            }
          }),
          size = bodyOf(ins.area * 1.6),
          painted = own || /\p{Extended_Pictographic}/u.test(mark);
        return Object.assign(
          make(() => {
            const [x, y, i] = ins.pick(),
              z = (rnd() - 0.5) * R * 0.34;
            return [
              x - R,
              y - R,
              z,
              size,
              ...(painted
                ? [
                    ins.data[i * 4] / 255,
                    ins.data[i * 4 + 1] / 255,
                    ins.data[i * 4 + 2] / 255,
                  ]
                : tone(x / R / 2, y / R / 2)),
              1,
            ];
          }),
          { own: painted ? 1 : 0 },
        );
      }
      const size = bodyOf(R * R * 4.2);
      return make((i) => {
        let x,
          y,
          z,
          u = rnd(),
          v = rnd(),
          s = 0.6 + rnd() * 0.8;
        if (form === "sphere") {
          const j = order[i],
            a = j * 2.399963,
            h = 1 - (2 * (j + 0.5)) / N,
            r = Math.sqrt(1 - h * h),
            k =
              rnd() < 0.16
                ? 0.35 + 0.6 * Math.cbrt(rnd())
                : 1 + 0.035 * Math.sin(a * 3 + h * 9);
          x = Math.cos(a) * r * k;
          y = h * k;
          z = Math.sin(a) * r * k;
          u = x * 0.5 + 0.5;
          v = h * 0.5 + 0.5;
        } else if (form === "galaxie") {
          const r = Math.pow(rnd(), 0.62),
            arm = Math.floor(rnd() * 3) * 2.0944,
            a = arm + r * 5.4 + (rnd() + rnd() - 1) * (1.15 - r * 0.6),
            fat = (rnd() + rnd() + rnd() - 1.5) * 0.2 * Math.exp(-r * 3.2) * 2;
          const X = Math.cos(a) * r * 1.16,
            Z = Math.sin(a) * r * 1.16;
          x = X;
          y = fat + Z * 0.52;
          z = Z * 0.86;
          u = r;
          v = 0.4;
          s *= 1.2 - r * 0.5;
        } else if (form === "noeud") {
          const a = u * 6.2832,
            b = v * 6.2832,
            k = 0.2,
            P = (t) => {
              const c = 0.62 + 0.3 * Math.cos(3 * t);
              return [
                c * Math.cos(2 * t),
                c * Math.sin(2 * t),
                0.36 * Math.sin(3 * t),
              ];
            },
            p = P(a),
            q = P(a + 0.01),
            T = q.map((c, j) => c - p[j]),
            l = Math.hypot(...T),
            t = T.map((c) => c / l),
            n = [-t[1], t[0], 0],
            nl = Math.hypot(...n) || 1;
          n.forEach((_, j) => (n[j] /= nl));
          const m = [
            t[1] * n[2] - t[2] * n[1],
            t[2] * n[0] - t[0] * n[2],
            t[0] * n[1] - t[1] * n[0],
          ];
          [x, y, z] = p.map(
            (c, j) => c + (n[j] * Math.cos(b) + m[j] * Math.sin(b)) * k,
          );
        } else {
          x = (u - 0.5) * 3;
          z = (v - 0.5) * 2;
          y =
            0.24 * Math.sin(x * 3.2 + z * 2.1) +
            0.15 * Math.sin(x * 1.4 - z * 4.2) +
            z * 0.42;
        }
        return [x * R, y * R, z * R, size * s, ...tone(u, v), 1];
      });
    };
    /** Around each price, one turn is one hour. */
    const dials = (plates, w, top, h) => {
      const arcs = [];
      plates.forEach((p) => {
        const el = p.el.querySelector("[data-price]").getBoundingClientRect(),
          x = el.left + el.width / 2 - w / 2,
          y = el.top + scrollY + el.height / 2 - top - h / 2;
        let left = Math.min(+p.el.dataset.minutes || 0, 300),
          r = Math.min(el.width, el.height) / 2;
        while (left > 0) {
          arcs.push({ x, y, r, part: Math.min(1, left / 60) });
          left -= 60;
          r += 8;
        }
      });
      const total = arcs.reduce((s, a) => s + a.part * a.r, 0),
        size = bodyOf(total * 6.3 * 4),
        pool = [];
      arcs.forEach((a) => {
        const n = Math.ceil(((a.part * a.r) / total) * N);
        for (let j = 0; j < n; j++) pool.push(a);
      });
      return make(() => {
        const a = pool[Math.floor(rnd() * pool.length)],
          turn = rnd() * a.part,
          q = turn * 6.2832 - Math.PI / 2,
          r = a.r + (rnd() + rnd() - 1) * 3;
        return [
          a.x + Math.cos(q) * r,
          a.y + Math.sin(q) * r,
          (rnd() - 0.5) * 12,
          size,
          ...tone(turn * 1.25 - 0.15, 0.4),
          1,
        ];
      });
    };

    let stops = [],
      key = "",
      said = "",
      night = null,
      last = null,
      now = 0,
      swap = false;
    const cache = new Map(),
      lean = [new Spring(0, 0.8, 1), new Spring(0, 0.8, 1)],
      shown = new Map();
    let burst = 0,
      share = 1,
      grip = first.still ? 1 : 0.02,
      view = null;
    /** One texture by place: made again only when what it shows changed. */
    const keep = (id, what, build) => {
      const had = cache.get(id);
      if (had?.what === what) return had.s;
      had?.s.drop();
      const s = build();
      cache.set(id, { what, s });
      return s;
    };
    const empty = () => {
      for (const { s } of cache.values()) s.drop();
      cache.clear();
    };
    return {
      // Opaque: light added over a clear canvas gives colours brighter than their own alpha, which Safari turns inside out.
      behind: true,
      ground: [...rgb(colour.field), 1],
      measure(f) {
        if (!f.zones.opening) return;
        const at = `${f.w}|${f.h}`;
        if (at !== key) {
          empty();
          key = at;
          said = "";
        }
        const pics = f.slots.filter((s) => s.img.naturalWidth);
        if (colours === "photos" && !sample && pics.length) {
          const c = document.createElement("canvas");
          c.width = 120;
          c.height = 40;
          const x = c.getContext("2d", { willReadFrequently: true }),
            n = Math.min(3, pics.length);
          pics
            .slice(0, n)
            .forEach((s, i) =>
              x.drawImage(s.img, (i * 120) / n, 0, 120 / n + 1, 40),
            );
          try {
            const d = x.getImageData(0, 0, 120, 40).data,
              shades = Array.from({ length: 4800 }, (_, i) =>
                lift([d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255]),
              );
            sample = (u, v) =>
              shades[Math.floor(v * 39) * 120 + Math.floor(u * 119)];
            empty();
          } catch {
            // Photographs from elsewhere: her own colour stays.
          }
        }
        const wide = f.w > 900,
          R = Math.min(f.w * (wide ? 0.24 : 0.41), f.h * 0.34),
          z = f.zones,
          up = z.opening.top,
          list = [],
          // Made when the page comes near them, never all at once.
          later = (id, what, build, more) =>
            list.push({
              ...more,
              get s() {
                return keep(id, what, build);
              },
              get made() {
                return cache.get(id)?.what === what;
              },
            }),
          name = (more) =>
            later(
              "name",
              "",
              () =>
                word(
                  look.name,
                  f.w - (wide ? f.w * 0.16 : 40),
                  f.h * (f.h < 480 ? 0.5 : wide ? 0.62 : 0.54),
                  wide || f.h < 480 ? 13 : 8,
                ),
              { sway: 1, ...more },
            );
        name({
          y: up + f.h * (f.h < 480 ? 0.34 : wide ? 0.44 : 0.43),
          hold: f.h * 0.06,
        });
        if (z.sign)
          later(
            "sign",
            "",
            () =>
              Object.assign(symbol(R), {
                body: form === "sphere" ? 1 : form === "noeud" ? 0.55 : 0,
              }),
            {
              y: z.sign.top + z.sign.height * 0.48,
              hold: f.h * 0.14,
              spin: form === "signe" || form === "vague" ? 0 : 1,
              sway: 1,
              sign: true,
            },
          );
        pics.forEach((p) =>
          later(
            p.img,
            `${p.img.currentSrc}|${Math.round(p.w)}|${p.img.style.objectPosition}`,
            () => picture(p) || quiet(f.w, f.h),
            {
              y: p.y + p.h / 2,
              x: p.x + p.w / 2,
              hold: Math.min(p.h * 0.3, f.h * 0.26),
              slot: p,
            },
          ),
        );
        const S = z.services,
          plates = f.plates;
        if (S && plates.length)
          later(
            "dials",
            plates
              .map((p) => [Math.round(p.y - S.top), p.h, p.el.dataset.minutes])
              .join(),
            () => dials(plates, f.w, S.top, S.height),
            {
              y: S.top + S.height / 2,
              hold: Math.max(0, S.height / 2 - f.h * 0.3),
            },
          );
        for (const t of f.rests)
          later("quiet", "", () => quiet(f.w, f.h), {
            y: t.top + t.height / 2,
            hold: Math.max(0, t.height / 2 - f.h * 0.3),
            fixed: true,
            dim: 0.5,
          });
        if (z.end) name({ y: z.end.top + f.h * 0.4, hold: f.h * 0.2 });
        stops = list.sort((a, b) => a.y - b.y);
        view = { R, wide };
      },
      moment(what) {
        if (what === "booked") {
          burst = 1;
          grip = 0.02;
        }
      },
      step(f) {
        if (!stops.length) return;
        const over = f.hand.x > -900 && !f.hand.down;
        lean[0].to = clamp(
          f.tilt[0] * 1.4 +
            (over ? (f.hand.x / f.w - 0.5) * 1.5 : Math.sin(f.t * 0.4) * 0.5),
          -1,
          1,
        );
        lean[1].to = clamp(
          f.tilt[1] +
            (over ? f.hand.y / f.h - 0.5 : Math.sin(f.t * 0.27) * 0.3),
          -1,
          1,
        );
        lean.forEach((s) => (f.still ? (s.v = 0) : s.step(f.dt)));
        grip = Math.min(1, grip + f.dt * (grip < 0.3 ? 0.42 : 1.3));
        const c = f.scroll + f.h / 2,
          i = Math.max(
            0,
            stops.findLastIndex((s) => s.y <= c),
          ),
          a = stops[i],
          b = stops[Math.min(i + 1, stops.length - 1)],
          from = a.y + a.hold,
          to = b.y - b.hold;
        let k =
          b === a
            ? 0
            : to > from
              ? clamp((c - from) / (to - from))
              : c > (a.y + b.y) / 2
                ? 1
                : 0;
        if (i === 0 && c < a.y) k = 0;
        const put = (s) => [
            s.x ?? f.w / 2,
            s.fixed ? f.h / 2 : s.y - f.scroll,
            0,
          ],
          turn = (s) =>
            f.still
              ? spinOf(0, 0)
              : spinOf(
                  (s.spin ? f.t * 0.32 : 0) + (s.sway ? lean[0].v * 0.34 : 0),
                  s.sway ? lean[1].v * 0.22 : 0,
                );
        now = {
          A: a.s,
          B: b.s,
          at: put(a),
          to: put(b),
          spin: turn(a),
          spin2: turn(b),
          k,
          dim: DIM * mix(a.dim ?? 1, b.dim ?? 1, k),
        };
        // Between two gestures, the next ones are made ready, one an image.
        if (Math.abs(f.speed) < 60) void stops.find((s) => !s.made)?.s;
        // Booking: the swarm leaves the page and writes the day, then the hour.
        const inside2 = f.cover > 0.12;
        if (inside2) {
          const p = f.pick || {},
            free = f.pick ? f.h - f.room - 34 : 0,
            text = !p.day
              ? null
              : p.hour
                ? p.hour.replace(":", " h ")
                : `${p.day.getDate()} ${p.day.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "")}`,
            room = Math.max(free, 74),
            W = Math.min(f.w - 56, 620),
            // By steps: scrolling her booking does not write it again at every pixel.
            tall = Math.floor(room / 40) * 40,
            id = `${text}|${tall}`;
          if (id !== said) {
            said = id;
            night?.drop();
            night = text
              ? word(text, W, Math.min(tall, f.h * 0.34), 12, {
                  ...face,
                  track: 0.02,
                })
              : null;
          }
          // Her steps fill the page: the swarm keeps quiet behind them.
          const tight = free < 120,
            s = tight
              ? keep("quiet", "", () => quiet(f.w, f.h))
              : night || stops.find((s) => s.sign)?.s || a.s,
            y = f.h - room / 2 - 14,
            at = [
              f.w / 2,
              tight
                ? f.h / 2
                : night
                  ? y
                  : f.h - Math.max(room * 0.5, view.R * 0.45),
              0,
            ],
            m = tight ? turn({}) : turn({ sway: 1, spin: night ? 0 : 1 });
          now = {
            A: s,
            B: s,
            at,
            to: at,
            spin: m,
            spin2: m,
            k: 0,
            dim: tight ? DIM * 0.5 : DIM,
          };
        } else said = f.cover > 0 ? said : "";
        for (const s of stops)
          if (s.slot) {
            const v =
                shown.get(s.slot.img) ||
                shown
                  .set(s.slot.img, { o: first.still ? 1 : 0 })
                  .get(s.slot.img),
              here =
                !inside2 && ((s === a && k < 0.02) || (s === b && k > 0.98)),
              y = f.hand.y + f.scroll,
              held =
                f.hand.down &&
                f.hand.x > s.slot.x &&
                f.hand.x < s.slot.x + s.slot.w &&
                y > s.slot.y &&
                y < s.slot.y + s.slot.h;
            v.wait = here && !held ? (v.wait || 0) + f.dt : 0;
            const goal = f.still ? 1 : v.wait > 0.55 ? 1 : 0;
            v.o += (goal - v.o) * (1 - Math.exp(-f.dt * (goal ? 4.5 : 11)));
            if (Math.abs(v.o - (v.set ?? 9)) > 0.004) {
              s.slot.img.style.opacity = v.set = +v.o.toFixed(3);
            }
          }
        // A phone that struggles moves fewer grains, each a little larger.
        share = Math.max(0.35, f.quality ** 1.6);
        const alive = Math.round(N * share);
        // Without motion the swarm is simply where it should be.
        const times = f.still ? 40 : 1,
          dt = f.still ? 0.03 : f.dt,
          roll =
            last === null || inside2
              ? 0
              : clamp(f.scroll - last, -f.h * 0.8, f.h * 0.8);
        last = f.scroll;
        for (let n = 0; n < times; n++) {
          const [r, w] = swap ? [herd[1], herd[0]] : herd;
          move.use({
            A: now.A.p,
            B: now.B.p,
            at: now.at,
            to: now.to,
            spin: now.spin,
            spin2: now.spin2,
            k: now.k,
            t: f.t,
            res: [f.w, f.h],
            side,
            dt,
            roll: n ? 0 : roll,
            pull: mood.pull,
            drag: mood.drag,
            flow: f.still ? 0 : mood.flow,
            turn: mood.turn || 0,
            tide: f.still ? 0 : mood.tide || 0,
            burst: n ? 0 : f.still ? 0 : burst,
            grip: f.still ? 1 : grip,
            hand: [
              f.hand.x,
              f.hand.y,
              f.still ? 0 : f.hand.near * (f.hand.down ? 1.5 : 0.7),
              f.hand.down ? 92 : 62,
            ],
          });
          burst = 0;
          gl.bindVertexArray(r.v);
          gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
          gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, w.b);
          gl.enable(gl.RASTERIZER_DISCARD);
          gl.beginTransformFeedback(gl.POINTS);
          gl.drawArrays(gl.POINTS, 0, alive);
          gl.endTransformFeedback();
          gl.disable(gl.RASTERIZER_DISCARD);
          gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
          gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
          swap = !swap;
        }
      },
      draw(f) {
        if (!now) return;
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        show.use({
          A: now.A.p,
          B: now.B.p,
          cola: now.A.c,
          colb: now.B.c,
          at: now.at,
          to: now.to,
          k: now.k,
          t: f.t,
          res: [f.w, f.h],
          side,
          dpr: f.dpr,
          fat: 1 / Math.sqrt(share),
          dim: now.dim,
          glow: colour.dark ? 1 : 0,
          solid: [now.A.body || 0, now.B.body || 0],
          faith: [now.A.own || 0, now.B.own || 0],
          stamp,
          round_: grain === "poussiere" ? 1 : 0,
          turn2: grain === "signe" ? 0.12 : 1,
        });
        gl.bindVertexArray((swap ? herd[1] : herd[0]).v);
        gl.drawArrays(gl.POINTS, 0, Math.round(N * share));
        gl.disable(gl.BLEND);
      },
      free() {
        empty();
        night?.drop();
        gl.deleteTransformFeedback(tf);
        for (const h of herd) {
          gl.deleteVertexArray(h.v);
          gl.deleteBuffer(h.b);
        }
      },
    };
  },
};
export default nuee;

/** A logo on a plain ground: the ground goes, the drawing stays. */
function clear(x, S) {
  const g = x.getImageData(0, 0, S, S),
    d = g.data;
  let solid = 0;
  for (let i = 3; i < d.length; i += 4) solid += d[i] > 250;
  let X0 = S,
    Y0 = S,
    X1 = 0,
    Y1 = 0;
  for (let y = 0; y < S; y++)
    for (let X = 0; X < S; X++)
      if (d[(y * S + X) * 4 + 3] > 20) {
        X0 = Math.min(X0, X);
        X1 = Math.max(X1, X);
        Y0 = Math.min(Y0, y);
        Y1 = Math.max(Y1, y);
      }
  if (solid < (X1 - X0) * (Y1 - Y0) * 0.94) return;
  const o = ((Y0 + 2) * S + X0 + 2) * 4,
    b = [d[o], d[o + 1], d[o + 2]];
  for (let i = 0; i < d.length; i += 4) {
    const e = Math.hypot(d[i] - b[0], d[i + 1] - b[1], d[i + 2] - b[2]);
    d[i + 3] = Math.min(d[i + 3], clamp((e - 70) / 50) * 255);
  }
  x.putImageData(g, 0, 0);
}
