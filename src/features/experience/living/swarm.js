// Tens of thousands of grains that move themselves on the graphics chip: each
// springs to its place in a drawing (texture A, on its way to B), flows a
// little, flees the finger. Nuée writes her site with them; her day, her hours.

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
const DOT = `in vec4 col; flat in vec2 rot; flat in float soft,own; uniform sampler2D stamp; uniform float round_,veil; out vec4 o; void main(){ vec2 q=gl_PointCoord-.5; float a, k=abs(col.a); if(soft>.5){ float d=max(0.,1.-length(q)*2.); a=d*d; } else if(round_>.5){ a=smoothstep(.5,.36,length(q)); } else { q=mat2(rot.x,rot.y,-rot.y,rot.x)*q*1.36+.5; a=q.x<0.||q.y<0.||q.x>1.||q.y>1.?0.:texture(stamp,q).a; } a*=k; if(a<.0015) discard; o=vec4(clamp(col.rgb,0.,1.)*a,col.a<0.?a*(soft>.5?veil:mix(.72,1.,max(own,veil))):a); }`;

export function flock(kit, N, rnd) {
  const { gl } = kit,
    mover = kit.program(MOVE, `out vec4 o; void main(){ o=vec4(0); }`, [
      "P",
      "V",
    ]),
    seen = kit.program(SHOW, DOT),
    tf = gl.createTransformFeedback(),
    // Two copies of the swarm: one is read while the other is written.
    herd = [0, 1].map(() => ({
      b: gl.createBuffer(),
      v: gl.createVertexArray(),
    }));
  const a = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(rnd()) * Math.max(innerWidth, innerHeight),
      q = rnd() * 6.283;
    a.set(
      [
        innerWidth / 2 + Math.cos(q) * r,
        innerHeight / 2 + Math.sin(q) * r,
        (rnd() - 0.5) * 900,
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
  let [now, next] = herd;
  return {
    /** `times` steps of `dt` seconds; a scroll and a burst are felt once. */
    move(uniforms, alive, dt, times = 1) {
      for (let n = 0; n < times; n++) {
        mover.use({ ...uniforms, dt, ...(n ? { roll: 0, burst: 0 } : null) });
        gl.bindVertexArray(now.v);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, next.b);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, alive);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        [now, next] = [next, now];
      }
    },
    /** `clear`: on a see-through canvas, laid over what is behind it. */
    show(uniforms, alive, clear) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA,
        clear ? gl.ONE : gl.ZERO,
        clear ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE,
      );
      seen.use(uniforms);
      gl.bindVertexArray(now.v);
      gl.drawArrays(gl.POINTS, 0, alive);
      gl.disable(gl.BLEND);
    },
    free() {
      gl.deleteTransformFeedback(tf);
      for (const h of herd) {
        gl.deleteVertexArray(h.v);
        gl.deleteBuffer(h.b);
      }
    },
  };
}
