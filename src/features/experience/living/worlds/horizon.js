// Horizon: her name stands in a landscape as tall as buildings, and the light is
// the light of an hour. Outside, the real one; in the booking, the one chosen.
// Nothing here is a picture: place, sky, air and matter are computed, and the
// relief is drawn from her name, so no two professionals share the same view.
import { blend, readable } from "@/features/sites/living";
import { contrast } from "@/features/sites/contrast";
import { lerp3, skyAt, skyColours, srgbHex } from "@/features/sites/living-sky";

import { Spring, clamp, mix, seeded, smooth } from "../engine";
import { FULL, GLSL, light } from "../gl";
import { relief, solid, stack } from "../letters";

/** The hours of the light she sets; else the one it is. */
const HOURS = { aube: 6.7, jour: 10.4, couchant: 19.1, nuit: 22.6 };
const EYE = 1.15,
  THICK = 0.34,
  UNIT = 100; // camera height, half depth of the letters, page pixels in one unit

// ——— Shaders ———
const NOISE = `in vec2 uv; out vec4 o; float h(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
float v(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(mod(i,n)),h(mod(i+vec2(1,0),n)),f.x),mix(h(mod(i+vec2(0,1),n)),h(mod(i+vec2(1,1),n)),f.x),f.y); }
float s(vec2 p,float n){ float r=0.,a=.5; for(int i=0;i<6;i++){ r+=a*v(p*n,n); p+=.37; n*=2.; a*=.5; } return r; }
void main(){ o=vec4(s(uv,4.),s(uv+.5,9.),s(uv+.2,28.),v(uv*200.,200.)); }`;
const CAM = `uniform vec3 eye; uniform vec4 lens; uniform float mir; vec4 proj(vec3 P){ P.y*=mir; vec3 v=P-eye; float d=-v.z; return vec4(v.x*lens.x+lens.z*d,v.y*lens.y+lens.w*d,1.00025*d-.1,d); }`;
const SKY = (kind) =>
  GLSL +
  `
#define ECLIPSE ${+(kind === "eclipse")}
#define PLANETE ${+(kind === "planete")}
#define AURORE ${+(kind === "aurore")}
uniform sampler2D noise; uniform vec3 top,mid,low,sun,S,tint,field; uniform float night,t,calm,seed,disc,guard,capped; uniform vec2 res; uniform vec3 veil; uniform float foot_;
vec3 sky(vec3 d,float full){ d=normalize(d); float e=max(d.y,0.), s=dot(d,S), sp=max(s,0.); vec3 c=mix(low,mid,smoothstep(0.,.26,e)); c=mix(c,top,smoothstep(.12,.72,e));
  c+=sun*(pow(sp,9.)*.09+pow(sp,90.)*.2);
  if(full>.5){
    vec2 g=d.xy/(1.4-d.z)*74.+seed, i=floor(g), f=fract(g)-.5; float r=hash(i); vec2 o=(vec2(hash(i+3.1),hash(i+7.7))-.5)*.6; float w=fwidth(g.x)*.9+.02; if(r>.8) c+=smoothstep(w*1.5,0.,length(f-o))*night*(.25+1.3*pow(hash(i+1.7),4.))*(.75+.25*sin(t*(1.+r*2.)+r*90.))*smoothstep(0.,.14,e)*vec3(.9,.95,1.1);
#if AURORE
    for(int k=0;k<3;k++){ float fk=float(k); float x=d.x*(2.2+fk*.7)+fk*3.+seed; float bend=texture(noise,vec2(x*.09+t*.004,fk*.31+t*.003)).r; float y=e-.1-bend*.42-fk*.05; float ray=.45+.9*texture(noise,vec2(x*.62+bend*.9-t*.006,.2+fk*.2)).g; float a=smoothstep(-.012,.02,y)*exp(-max(y,0.)*(8.-fk*1.6))*ray; c+=mix(vec3(.08,.95,.5),lin(tint)*1.5+.06,smoothstep(0.,.24,y))*a*(.22+.6*night); }
#endif
#if PLANETE
    { vec3 C=normalize(vec3(-.1-lensw*.35,.33,-1.)); vec2 q=vec2(dot(d,normalize(cross(vec3(0,1,0),C))),dot(d,normalize(cross(C,normalize(cross(vec3(0,1,0),C))))))/(.17+lensw*.12); q.x=-q.x; float rr=length(q); mat2 m=mat2(.93,-.36,.36,.93); vec2 k=m*q; float ring=length(k*vec2(1.,3.7)); float band=smoothstep(1.3,1.36,ring)*smoothstep(2.15,2.05,ring)*(.45+.55*texture(noise,vec2(ring*.55,.3)).g*1.5);
      vec3 pc=mix(lin(tint),vec3(1.),.25); float on=smoothstep(1.,1.-fwidth(rr)*1.6,rr); vec3 n=vec3(q,sqrt(max(0.,1.-rr*rr))); float lit=max(dot(n,normalize(vec3(.75,.45,.55))),0.); vec3 body=pc*(.7+.6*texture(noise,vec2(k.x*.05,k.y*.33+seed)).r)*(lit*1.1+.03); float haze=mix(1.,.55,1.-night);
      float front=step(k.y,0.); c=mix(c,c*.3+pc*band*.95,band*.8*(1.-on*(1.-front))*haze); c=mix(c,mix(c,body,haze),on*(1.-band*front*.85)); c+=pc*pow(max(1.-abs(rr-1.),0.),14.)*.1*step(1.,rr); }
#endif
    float R=.036, a=s>0.?length(cross(d,S)):9., aa=min(fwidth(a),.006)+.0008, up=clamp(dot(sun,vec3(.8)),0.,1.);
#if ECLIPSE
    float ang=atan(d.y-S.y,d.x-S.x), st=texture(noise,vec2(ang/6.2832*2.,.13+t*.002)).g; float co=exp(-max(a-R*1.25,0.)*(15.-st*9.))*smoothstep(R*1.2,R*1.3,a); c+=(mix(vec3(1.),lin(tint),.35)*co*1.25+vec3(1.,.9,.8)*exp(-abs(a-R*1.27)*420.)*1.4)*up*disc; c=mix(c,vec3(.004,.004,.008),smoothstep(R*1.25+aa,R*1.25-aa,a)*disc);
#else
    vec2 lp=(d.xy-S.xy)/R; float moon=.5+.75*texture(noise,lp*.05+.3).g; c=mix(c,mix(sun*1.15+.42,vec3(.8,.84,.92)*moon,smoothstep(.55,.9,night)),smoothstep(R+aa,R-aa,a)*disc*smoothstep(0.,.25,up));
#endif
    vec2 q=d.xz/(e+.14)*.07+seed*.13; float n=texture(noise,q+t*.0011).r*.6+texture(noise,q*2.6-t*.0016).g*.4, k=smoothstep(.47,.7,n)*smoothstep(.015,.17,e); vec3 lit=mix(mid,low,.55)*1.12+sun*(.08+.24*pow(sp,6.)); c=mix(c,mix(lit,mid*.75,smoothstep(.55,.8,n)*.6),k*mix(.62,.34,night)*(1.-smoothstep(R*2.4,R*1.1,a)*disc*.75));
  }
  return c; }
/** Everything ends the same way: haze, the calm behind text, the ceiling of light in the booking. */
vec3 finish(vec3 c,vec2 px){ c=mix(c,veil,smoothstep(foot_-110.,foot_+20.,px.y)*.62*step(1.,foot_)); c=mix(c,lin(field),calm); float l=dot(c,vec3(.2126,.7152,.0722)), g=guard*(1.-smoothstep(capped-90.,capped+120.,px.y)); vec3 dp=mix(top,mid,.25); dp*=.085/max(dot(dp,vec3(.2126,.7152,.0722)),.001); dp=mix(dp,vec3(.085),.12); c=mix(c,mix(c*min(1.,.135/max(l,.001)),dp,smoothstep(.1,.32,l)),g); return c; }
vec4 put(vec3 c,vec2 px){ return vec4(srgb(shoulder(finish(c,px)))+(hash(gl_FragCoord.xy)-.5)/170.,1.); }
vec3 haze(vec3 c,vec3 v,float k){ float d=length(v); vec3 f=mix(sky(vec3(v.x,max(v.y,0.)*.25+d*.012,v.z),0.),low,.25); return mix(c,f,1.-exp(-max(d-6.,0.)*k)); }
`;
/** Shadow of the name on the point P: the ray to the sun crosses the plane of the letters. */
const SHADE = `uniform sampler2D word; uniform vec4 wall; float letters(vec2 p){ vec2 q=vec2((p.x+wall.x)*${UNIT}.,(wall.y-p.y)*${UNIT}.)+110.; vec2 z=q/wall.zw; if(z.x<0.||z.y<0.||z.x>1.||z.y>1.) return -60.; return texture(word,z).r; }
float shade(vec3 P){ if(P.z<=0.&&S.z<0.||P.z>=0.&&S.z>0.) return 1.; float k=-P.z/S.z, r=0.; for(int i=0;i<3;i++){ float kk=k+(float(i)-1.)*${THICK}/max(abs(S.z),.2)*.9; r=max(r,smoothstep(-1.5-min(kk*2.4,22.),1.5+min(kk*2.4,22.),letters(P.xy+S.xy*kk))); } return 1.-r*.88; }`;
const vn3 = `float h2(vec2 p){ p=fract(p*vec2(.1031,.1130)+.17); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*17.); } float vv(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); } float ff(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vv(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }`;
const LAND = (place) =>
  CAM +
  vn3 +
  `layout(location=0) in vec2 g; uniform float seed,t,half_; uniform vec2 span; out vec3 P,N; out float tall;
float relief(vec2 p){ vec2 q=p+seed*37.; float back=smoothstep(3.,15.,-p.y), far=smoothstep(9.,42.,-p.y), near=clamp(1.-(eye.z-p.y)/9.,0.,1.), side=smoothstep(1.5,9.,abs(p.x)-half_);
${
  {
    lac: `return -.5+far*(.5+7.*pow(ff(q*.06),1.7)*(.45+.55*smoothstep(0.,26.,abs(p.x-sin(seed*9.)*9.))));`,
    prairie: `return (ff(q*.09)-.35)*(.1+back*1.5+far*5.+side*.6)-.03;`,
    dunes: `float w=ff(q*.07)*7.; float r=1.-abs(sin(p.y*.21+p.x*.09+w)); r=pow(r,1.5)*(.6+.4*vv(q*.3)); return r*(.13*near+.04+back*1.5+far*3.4+side*.7)-.05;`,
    nuages: `float s=0.,a=.55; vec2 z=q*.26+vec2(t*.03,0.); for(int i=0;i<5;i++){ float v=vv(z)*2.-1.; s+=a*(1.-v*v); z=mat2(1.5,1.1,-1.1,1.5)*z+t*.012; a*=.46; } s-=.62; return s*(.5*near+.24+back*1.7+far*4.+side*1.1)-.06;`,
    sommets: `float s=0.,a=.5,w=1.; vec2 z=q*.05; for(int i=0;i<7;i++){ float v=1.-abs(vv(z)*2.-1.); v*=v*w; w=clamp(v*1.6,0.,1.); s+=a*v; z=mat2(1.6,1.2,-1.2,1.6)*z; a*=.5; } return far*(17.*pow(s,1.5)*(.5+.5*smoothstep(-6.,20.,abs(p.x+sin(seed*7.)*14.))))+(ff(q*.35)-.45)*(.2+.3*near+back*.9);`,
    ville: `return -.5;`,
  }[place]
} }
void main(){ float d=span.x*pow(span.y/span.x,g.y); vec2 p=vec2(eye.x+(g.x*2.-1.)*d*(1./lens.x)*1.35-lens.z/lens.x*d,eye.z-d); float e=.012*d+.02; tall=relief(p); N=normalize(vec3(tall-relief(p+vec2(e,0.)),e,tall-relief(p+vec2(0.,e)))); P=vec3(p.x,tall,p.y); gl_Position=proj(P); }`;
const GROUND = (place, kind) =>
  SKY(kind).replaceAll("lensw", ".2") +
  SHADE +
  `in vec3 P,N; in float tall; uniform vec3 eye; out vec4 o;
void main(){ vec3 v=P-eye; float d=length(v), sp=max(dot(v/d,S),0.); vec3 n=normalize(N), a; vec4 z=texture(noise,P.xz*.37), y=texture(noise,P.xz*.061); float gloss=0.,k=.012,wrap=0.;
${
  {
    lac: `a=mix(vec3(.05,.075,.06),lin(tint)*.2,.3)*(.7+.6*y.g); k=.02;`,
    prairie: `a=mix(vec3(.075,.14,.03),lin(tint)*.35+vec3(.03,.06,.01),.22)*(.6+.8*z.g); k=.016;`,
    dunes: `a=mix(vec3(.72,.46,.24),lin(tint)*.75+.1,.42)*(.86+.28*z.b); float rp=sin((P.z*1.1+P.x*.35+y.r*7.)*21.)*smoothstep(9.,1.,d); n=normalize(n+vec3(rp*.05,0.,rp*.16)+vec3(z.a-.5,0.,z.b-.5)*.12*smoothstep(8.,1.,d)); gloss=step(.93,texture(noise,P.xz*1.7).a)*smoothstep(6.,1.,d); k=.014;`,
    nuages: `a=mix(vec3(.74),lin(tint),.1); n=normalize(n+vec3(z.r-.5,0.,y.g-.5)*.7); wrap=.55; k=.017;`,
    sommets: `float s=smoothstep(.52,.74,n.y+(z.g-.5)*.35+(P.y>1.?0.:.5)); a=mix(mix(vec3(.12,.12,.14),lin(tint)*.3,.2)*(.6+.8*z.g),vec3(.6,.66,.76),s); n=normalize(n+vec3(z.g-.5,0.,z.b-.5)*.3+vec3(y.g-.5,0.,y.r-.5)*.9); gloss=step(.955,texture(noise,P.xz*1.9).a)*smoothstep(7.,1.,d)*.6; k=.0105;`,
    ville: `a=vec3(.03);`,
  }[place]
}
  float lam=max((dot(n,S)+wrap)/(1.+wrap),0.), sh=shade(P); vec3 amb=mix(mid,top,.35)*(.42+.5*n.y)+low*.16*(1.-n.y); vec3 c=a*(amb+sun*lam*sh*1.05);
  if(wrap>0.) c+=sun*pow(sp,5.)*.22*smoothstep(-.3,.5,tall)*(.4+.6*sh)+low*.1; c+=sun*gloss*.7*sh*pow(sp,2.);
  c+=glowOf(P)*a*3.; c=haze(c,v,k); o=put(c,gl_FragCoord.xy/res.y*0.+vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr); }`;
/** At night the name lights what is around it. */
const GLOW = `uniform vec3 lampc; uniform float dpr; vec3 glowOf(vec3 P){ vec2 q=vec2(max(abs(P.x)-wall.x*.75,0.),P.z); return lampc*exp(-dot(q,q)*.16)*exp(-max(P.y,0.)*.4); }`;
const PX = "vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr";
const LETTER =
  CAM +
  `layout(location=0) in vec3 g; layout(location=1) in vec2 e; uniform vec4 wall; uniform float rise; out vec3 P; out vec2 E; out float f; void main(){ P=vec3(g.x/${UNIT}.-wall.x,wall.y-g.y/${UNIT}.,g.z*${THICK}); E=vec2(e.x,-e.y); f=dot(e,e)<.01?1.:0.; P.y+=(rise-1.)*(wall.y+.6); gl_Position=proj(P); }`;
const FACE = (matter, kind) =>
  SKY(kind).replaceAll("lensw", ".2") +
  SHADE +
  GLOW +
  `in vec3 P; in vec2 E; in float f; uniform vec3 eye,paint; uniform float flash; out vec4 o;
void main(){ if(P.y<-.02) discard; vec2 q=(vec2((P.x+wall.x)*${UNIT}.,(wall.y-P.y)*${UNIT}.)+110.)/wall.zw; vec4 w=texture(word,q); vec3 v=normalize(P-eye), n; float edge=f>.5?1.-smoothstep(0.,5.5,w.r):0.; vec2 out2=vec2(-w.g,w.b); n=f>.5?normalize(vec3(out2*edge*1.1,1.)):normalize(vec3(E,.0001));
  vec4 z=texture(noise,P.xy*.31+P.z*.4), y=texture(noise,P.xy*.09+.4); float foot=smoothstep(0.,1.1,P.y); vec3 a=lin(paint), c; 
${
  {
    couleur: `float lam=max(dot(n,S),0.); n=normalize(n+vec3(z.b-.5,z.g-.5,0.)*.05); vec3 r=reflect(v,n); c=a*(mix(mid,top,.45)*(.42+.4*n.y)+low*.3*(1.-foot*.7)+sun*lam*1.1+.1)+sky(vec3(r.x,abs(r.y),r.z),0.)*(.05+.32*pow(1.-max(dot(n,-v),0.),4.));`,
    pierre: `n=normalize(n+vec3(z.g-.5,z.b-.5,0.)*.62); a=mix(vec3(.5,.46,.4),lin(paint),.22)*(.5+.95*z.g)*(.8+.4*y.r); c=a*(mix(mid,top,.3)*(.6+.35*n.y)+low*.42*(1.-foot*.6)+sun*max(dot(n,S),0.)*1.15+.03);`,
    miroir: `n=normalize(n+vec3(y.r-.5,z.r-.5,0.)*.16); vec3 r=reflect(v,n); vec3 e=sky(vec3(r.x*1.6,abs(r.y)+.02,r.z>0.?-r.z:r.z),0.); c=e*mix(vec3(.96),a*1.3+.12,.28)*(r.y<0.?.42:1.)+studio(vec3(r.x*1.2,r.y,abs(r.z)))*mix(vec3(.5),a*1.2+.1,.4)*mix(.5,.8,night)+pow(max(dot(r,S),0.),90.)*sun*1.6+pow(max(dot(n,normalize(S-v)),0.),60.)*sun; c*=mix(.62,1.,foot); c+=pow(1.-max(dot(n,-v),0.),3.)*mix(low,mid,.4)*.4;`,
    lumiere: `float tube=f>.5?smoothstep(1.,7.,w.r):.0; c=f>.5?mix(a*.55,a*1.3+.13,tube):a*(.32+.5*smoothstep(-1.,1.,P.z/${THICK})); c*=.93+.07*sin(t*31.)*step(.985,hash(vec2(floor(t*9.),2.)));`,
  }[matter]
}
${matter === "lumiere" || matter === "miroir" ? "" : `  c+=sun*pow(max(1.-abs(dot(n,v)),0.),3.)*pow(max(dot(v,S),0.),3.)*.9;  c+=a*lampc*(f>.5?1.:.3)*(1.35*exp(-P.y*.62)+.42)*1.15;`}
  c+=(a*.6+.25)*flash*exp(-pow((P.x+P.y*.4-(1.-flash)*8.+4.),2.)*1.3);
  c=haze(c,P-eye,.006); o=put(c,${PX}); }`;
const WATER = (kind, city) =>
  SKY(kind).replaceAll("lensw", ".2") +
  SHADE +
  GLOW +
  `in vec3 P; uniform vec3 eye; uniform sampler2D mirror; uniform vec4 drops[6]; out vec4 o;
void main(){ vec3 v=P-eye; float d=length(v); vec2 q=P.xz; float far=smoothstep(26.,2.,d); vec2 n=(texture(noise,q*vec2(.06,.19)+vec2(t*.004,t*.012)).rg-.47)*${city ? ".5" : ".8"}+(texture(noise,q*vec2(.21,.62)-vec2(t*.009,t*.02)).gr-.47)*${city ? ".22" : ".45"}*far;
  for(int i=0;i<6;i++){ vec2 e=q-drops[i].xy; float l=length(e), a=drops[i].z; float w=sin((l-a*1.5)*13.)*exp(-pow((l-a*1.5)*1.9,2.))*exp(-a*.9)*drops[i].w; n+=e/max(l,.05)*w*1.1; }
  vec2 uv=gl_FragCoord.xy/res; vec3 view=v/d; float fres=.1+.9*pow(1.-max(-view.y,0.),4.); vec2 off=n*vec2(.05,.12)*smoothstep(0.,.05,uv.y); vec3 r=vec3(0.); for(int i=0;i<4;i++) r+=lin(texture(mirror,clamp(uv+off*(1.+float(i)*.22)+vec2(0.,-off.y*.1*float(i)),.002,.998)).rgb)*.25;
  vec3 deep=mix(mix(top,mid,.3)*.34,lin(tint)*.12,.16); vec3 c=mix(deep,r,mix(fres,.9,.45)); c+=sun*pow(max(dot(normalize(vec3(n.x*.8,1.,n.y*.8)),normalize(S-view)),0.),260.)*1.6*shade(P+vec3(0,0,.01)); c=haze(c,v,.0085); o=put(c,${PX}); }`;
const BLADE =
  CAM +
  vn3 +
  `uniform float t,seed,half_; uniform vec4 tile; uniform vec4 hand; out vec3 P; out float h; flat out float r;
void main(){ float id=float(gl_InstanceID); vec2 a=vec2(h2(vec2(id*.37,id*.91+1.3)),h2(vec2(id*.73+5.1,id*.19))); r=h2(vec2(id*.11,7.3+id*.53)); vec2 c=vec2(eye.x,eye.z-tile.y*.5); vec2 p=(fract(a+seed-c/tile.xy)-.5)*tile.xy+c; float d=eye.z-p.y;
  float room=p.y>-.6?max(.05,1.05*(1.-d/tile.w)):1., tall=min((.2+.3*r*r)*tile.z,${EYE}*room*.92)*smoothstep(.5,1.5,d); h=float(gl_VertexID/2)/3.; if(gl_VertexID==6) h=1.; float side=gl_VertexID==6?0.:(float(gl_VertexID&1)*2.-1.)*(1.-h*.75);
  float wind=vv(p*.5+vec2(t*.75,t*.2))*1.1-.3+.15*sin(t*2.3+r*20.); vec2 away=p-hand.xy; float near=hand.z*exp(-dot(away,away)*1.7); float lean=(wind*.55+(r-.5)*.7)*tall; P=vec3(p.x,0.,p.y)+vec3(side*.013*tile.z*(1.+d*.05)+lean*h*h+normalize(away+.001).x*near*tall*h*1.3,tall*h*(1.-near*.55),normalize(away+.001).y*near*tall*h+(r-.5)*tall*h*.5); gl_Position=proj(P); if(d<.45) gl_Position=vec4(2.,2.,2.,1.); }`;
const GRASS = (kind) =>
  SKY(kind).replaceAll("lensw", ".2") +
  SHADE +
  GLOW +
  `in vec3 P; in float h; flat in float r; uniform vec3 eye; out vec4 o; void main(){ vec3 v=P-eye; float sp=max(dot(normalize(v),S),0.); vec3 g=mix(vec3(.07,.17,.03),vec3(.3,.42,.08),r*.6+h*.35); g=mix(g,lin(tint)*.6+vec3(.02,.05,0.),.16); bool bloom=r>.965&&h>.62; if(bloom) g=mix(lin(tint)*1.1+.04,vec3(1.),fract(r*300.)*.45);
  float sh=shade(P); vec3 c=g*(mix(mid,top,.35)*(.3+.75*h)+low*.14)+g*sun*sh*(.28+.7*h)*(.6+.9*pow(sp,3.))+(bloom?0.:1.)*g*sun*sh*pow(sp,6.)*h*2.2; c+=glowOf(P)*g*3.*(.3+h); c=haze(c,v,.016); o=put(c,${PX}); }`;
const TOWER =
  CAM +
  vn3 +
  `uniform float seed,half_; out vec3 P,N; flat out float r; void main(){ int v=gl_VertexID, s=v/6, k=v%6; vec2 q=vec2(k==1||k==2||k==4?1.:-1.,k==2||k==4||k==5?1.:-1.); vec3 p=s==0?vec3(q.x,q.y,1.):s==1?vec3(1.,q.y,-q.x):s==2?vec3(-1.,q.y,q.x):vec3(q.x,1.,-q.y); N=s==0?vec3(0,0,1):s==1?vec3(1,0,0):s==2?vec3(-1,0,0):vec3(0,1,0);
  float id=float(gl_InstanceID), row=floor(id/22.), col=mod(id,22.)-10.5; r=h2(vec2(id*.71+seed*9.,id*.13)); float r2=h2(vec2(id*.31,seed*5.+id*.77)), z=-9.-row*4.6-r2*2.6, x=col*(2.6+row*.62)+(r-.5)*1.5; float tall=(1.2+5.4*r*r+row*.95)*(.55+.45*smoothstep(0.,14.,abs(x)))*(r2>.9?1.75:1.); vec3 size=vec3(.72+.5*r2,tall*.5,.8); if(r>.62&&p.y>0.&&s!=3) size.xz*=1.; P=vec3(x,tall*.5,z)+p*size; gl_Position=proj(P); }`;
const CITY = (kind) =>
  SKY(kind).replaceAll("lensw", ".2") +
  `in vec3 P,N; flat in float r; uniform vec3 eye; uniform float dpr; out vec4 o; void main(){ vec3 v=P-eye; float d=length(v); vec2 u=vec2(abs(N.x)>.5?P.z:P.x,P.y)*vec2(3.6+r*2.,3.1), i=floor(u), f=abs(fract(u)-.5); float aa=fwidth(u.y)*.8, win=N.y>.5?0.:smoothstep(.36+aa,.36-aa,f.x)*smoothstep(.34+aa,.34-aa,f.y); win=mix(win,.35,smoothstep(.5,1.6,aa)); float lit=step(.52+.2*sin(r*40.),hash(i+r*71.)); vec3 a=mix(vec3(.17,.17,.19),lin(tint)*.45,.18+.3*step(.8,r)); vec3 re=sky(reflect(normalize(v),N)*vec3(1,1,-1)*vec3(1.,1.,sign(-N.z+.5)),0.);
  vec3 c=a*(mix(mid,top,.35)*(.6+.4*N.y)+low*.2+sun*max(dot(N,S),0.)); c=mix(c,re*.85,win*.75*(1.-night)); c+=win*lit*night*mix(vec3(1.,.62,.28),mix(vec3(.8,.9,1.),lin(tint)*1.4,step(.5,fract(r*9.))),step(.7,hash(i+3.)))*(.5+.6*hash(i+9.)); c=haze(c,v,.017); o=put(c,${PX}); }`;
const AIR = { lucioles: 90, petales: 110, neige: 520, pluie: 420 };
const SPECK = (id) =>
  CAM +
  vn3 +
  `uniform float t,size; out vec2 a; out float k; void main(){ float i=float(gl_VertexID); vec3 r=vec3(h2(vec2(i*.37,1.7)),h2(vec2(i*.71,5.3)),h2(vec2(i*.17,9.1))); a=r.xy; float s=.6+r.z; vec3 B=vec3(9.,7.,13.), p;
  ${{ lucioles: `p=vec3(r.x+.05*sin(t*.4+r.y*40.),r.y*.3+.04*sin(t*.7+r.z*30.),r.z+.04*cos(t*.3+r.x*50.)); k=.5+.5*sin(t*(.8+r.x)+r.y*60.);`, petales: `p=vec3(r.x+t*.018*s+.03*sin(t*.9+r.z*30.),r.y-t*.035*s,r.z+t*.01); k=1.;`, neige: `p=vec3(r.x+t*.008+.012*sin(t*.8+r.z*40.),r.y-t*.045*s,r.z); k=1.;`, pluie: `p=vec3(r.x-t*.05,r.y-t*1.15*s,r.z); k=1.;` }[id]}
  p=fract(p)*B+vec3(-4.5,.02,eye.z-13.); vec3 P=p+vec3(eye.x,0.,0.); gl_Position=proj(P); float d=eye.z-P.z; gl_PointSize=clamp(size*${{ lucioles: ".11", petales: ".085", neige: ".034", pluie: ".34" }[id]}*(.7+.6*r.x)/d,1.,${id === "neige" ? "26." : "90."}); k*=smoothstep(.4,1.6,d)*smoothstep(13.,9.,d); }`;
const DUST = (id, kind) =>
  SKY(kind).replaceAll("lensw", ".2") +
  `in vec2 a; in float k; out vec4 o; void main(){ vec2 p=gl_PointCoord*2.-1.; float m; vec3 c; ${{ lucioles: `float l=dot(p,p); m=exp(-l*5.)*.55+smoothstep(.06,.01,l); c=mix(vec3(1.,.8,.3),lin(tint)*1.4+.2,.35)*1.5; m*=k*smoothstep(1.,.6,l); o=vec4(srgb(c)*m,0.)*(1.-calm); return;`, petales: `float an=t*(.6+a.x)+a.y*9.; p=mat2(cos(an),-sin(an),sin(an),cos(an))*p; p.y/=.35+.5*abs(sin(t*1.1+a.x*20.)); m=smoothstep(1.,.86,length(p*vec2(1.05,1.6)+vec2(0.,p.x*p.x*.5))); c=mix(lin(tint),vec3(1.),.25*a.x)*(mix(mid,top,.3)+sun*.7+.12);`, neige: `m=smoothstep(1.,.3,length(p))*.9; c=mix(mid,vec3(1.),.6)*(.55+.45*(1.-night))+sun*.2;`, pluie: `p.x+=p.y*.05; m=smoothstep(.03,.0,abs(p.x))*smoothstep(1.,.2,abs(p.y))*.36; c=mix(mid,vec3(1.),.5)+sun*.2;` }[id]}
  m*=k*(1.-calm); o=vec4(srgb(shoulder(c))*m,m); }`;

const horizon = {
  make(kit, look, first) {
    const { colour, face } = look,
      { lieu: place, ciel: kind, air, lettre: matter } = look.pick,
      { gl } = kit,
      rnd = seeded(look.name),
      seed = rnd() * 8 + 1,
      root = first.root.style,
      now = new Date(),
      start = HOURS[look.pick.heure] ?? now.getHours() + now.getMinutes() / 60,
      wet = place === "lac" || place === "ville",
      dark = wet || place === "prairie",
      quadless = gl.createVertexArray();
    const noise = kit.texture({ mips: true, repeat: true });
    {
      const p = kit.program(FULL, NOISE),
        fb = gl.createFramebuffer(),
        n = 512;
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        n,
        n,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        noise,
        0,
      );
      gl.viewport(0, 0, n, n);
      gl.disable(gl.BLEND);
      p.use({});
      kit.quad();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    const vault = kit.program(
      FULL,
      SKY(kind)
        .replaceAll("lensw", "(1./lens.x)")
        .replace(
          "uniform vec2 res;",
          "uniform vec2 res; uniform vec4 lens; uniform float mir,dpr;",
        ) +
        `in vec2 uv; out vec4 o; void main(){ vec2 q=uv*2.-1.; vec3 d=vec3((q.x-lens.z)/lens.x,(q.y-lens.w)/lens.y,-1.); if(mir<0.) d.y=abs(d.y); o=put(sky(d,1.),${PX}); }`,
    );
    const block = kit.program(LETTER, FACE(matter, kind)),
      land =
        place === "ville"
          ? null
          : kit.program(
              LAND(place),
              GROUND(place, kind).replace(SHADE, SHADE + GLOW),
            ),
      mesh = kit.grid(200, 210),
      ground = land && kit.mesh([{ size: 2, data: mesh.points }], mesh.index);
    const lake =
        wet &&
        kit.program(
          CAM +
            `out vec3 P; void main(){ vec2 g=vec2(gl_VertexID&1,gl_VertexID>>1); float d=mix(.3,190.,g.y); P=vec3(eye.x+(g.x*2.-1.)*(d*(1./lens.x)*1.6+3.)-lens.z/lens.x*d,0.,eye.z-d); gl_Position=proj(P); }`,
          WATER(kind, place === "ville"),
        ),
      city = place === "ville" && kit.program(TOWER, CITY(kind)),
      grass = place === "prairie" && kit.program(BLADE, GRASS(kind)),
      specks = AIR[air] && kit.program(SPECK(air), DUST(air, kind));
    const beam = kit.program(
        FULL,
        GLSL +
          `in vec2 uv; uniform sampler2D from; uniform vec2 to; uniform float reach; out vec4 o; void main(){ vec2 d=(to-uv)*reach/20.; vec3 c=vec3(0.); vec2 p=uv+d*hash(gl_FragCoord.xy); float w=1.; for(int i=0;i<20;i++){ c+=texture(from,p).rgb*w; p+=d; w*=.955; } o=vec4(c/13.,1.); }`,
      ),
      core = kit.program(
        FULL,
        `in vec2 uv; uniform vec4 lens; uniform vec3 S,sun; out vec4 o; void main(){ vec2 q=uv*2.-1.; vec3 d=normalize(vec3((q.x-lens.z)/lens.x,(q.y-lens.w)/lens.y,-1.)); float s=max(dot(d,S),0.); o=vec4(sun*(pow(s,40.)*.16+pow(s,420.)*.8)*smoothstep(-.005,.02,d.y),1.); }`,
      ),
      black = kit.program(
        LETTER,
        `in vec3 P; out vec4 o; void main(){ if(P.y<0.) discard; o=vec4(0,0,0,1); }`,
      ),
      over = kit.program(
        FULL,
        `in vec2 uv; uniform sampler2D from; uniform float k; out vec4 o; void main(){ vec3 c=texture(from,uv).rgb*k; o=vec4(c/(1.+c*.6),0.); }`,
      );
    let set = null,
      word = null,
      stone = null,
      count = 0,
      key = "",
      mirror = null,
      dims = [],
      hourVar = null,
      lastX = null,
      from = null;
    const hour = new Spring(start, 1.5, 1),
      lean = [new Spring(0, 0.9, 1), new Spring(0, 0.9, 1)],
      rise = new Spring(first.still ? 1 : 0, 2.4, 0.95),
      flash = new Spring(0, 1.8, 1),
      room = new Spring(0, 0.7, 1),
      base2 = new Spring(0, 0.7, 1),
      drops = Array.from({ length: 6 }, () => [0, 0, 9, 0]);
    rise.to = 1;
    let drop = 0,
      v = null,
      wind = 0;
    const surface = (w, h, deep) => {
      const t = kit.texture(),
        f = gl.createFramebuffer();
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        w,
        h,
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
        t,
        0,
      );
      let d = null;
      if (deep) {
        d = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, d);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          d,
        );
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return {
        t,
        f,
        w,
        h,
        drop() {
          gl.deleteTexture(t);
          gl.deleteFramebuffer(f);
          if (d) gl.deleteRenderbuffer(d);
        },
      };
    };
    let glowA = null,
      glowB = null;
    const cast = (x, y) => {
      if (!v) return null;
      const dy = (y - v.cy) / v.f;
      if (dy <= 0.02) return null;
      const d = v.eye[1] / dy;
      return [v.eye[0] + ((x - v.cx) / v.f) * d, v.eye[2] - d];
    };
    const raw = (p, n, mode, inst) => {
      gl.bindVertexArray(quadless);
      if (inst) gl.drawArraysInstanced(mode, 0, n, inst);
      else gl.drawArrays(mode, 0, n);
    };
    return {
      /** The world stays behind: the page's own text fades, and the camera simply moves. */
      behind: true,
      free() {
        for (const s of [mirror, glowA, glowB]) s?.drop();
        for (const k of ["field", "ink", "on"]) root.removeProperty(`--h-${k}`);
      },
      measure(f) {
        const W = Math.round(f.w * f.dpr),
          H = Math.round(f.h * f.dpr);
        if (dims[0] !== W || dims[1] !== H) {
          dims = [W, H];
          for (const s of [mirror, glowA, glowB]) s?.drop();
          mirror = wet
            ? surface(Math.ceil(W * 0.55), Math.ceil(H * 0.55), true)
            : null;
          glowA = surface(Math.ceil(W / 5), Math.ceil(H / 5));
          glowB = surface(Math.ceil(W / 5), Math.ceil(H / 5));
        }
        const now = `${f.w}|${f.h}`;
        if (now === key || !f.zones.opening) return;
        key = now;
        const wide = f.w > 900,
          pad = wide ? f.w * 0.11 : 30,
          top = wide ? 96 : Math.max(84, f.h * 0.12),
          low = Math.max(wide ? 230 : 250, f.h * 0.3);
        if (word) gl.deleteTexture(word.t);
        set = stack(
          look.name,
          face,
          f.w - pad * 2,
          f.h - top - low,
          wide ? 13 : 8,
        );
        word = relief(kit, set, face);
        const data = solid(word, f.w > 900 ? 2.4 : 1.7);
        count = data.length / 5;
        if (stone) {
          gl.deleteVertexArray(stone.vao);
          gl.deleteBuffer(stone.b);
        }
        stone = { vao: gl.createVertexArray(), b: gl.createBuffer() };
        gl.bindVertexArray(stone.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, stone.b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
        gl.bindVertexArray(null);
        set.base = top + (f.h - top - low) * 0.5 + set.h * 0.5;
        set.focal = Math.max(f.h * 1.08, f.w * 0.78);
        set.away = set.focal / UNIT;
        room.v = room.to = 1;
        base2.v = base2.to = set.base;
      },
      press(f, e) {
        lastX =
          f.scroll < f.h * 0.6 &&
          f.cover < 0.1 &&
          e?.target?.closest?.("[data-zone=opening]")
            ? f.hand.x
            : null;
        const p = cast(f.hand.x, f.hand.y);
        if (p && f.cover < 0.1) {
          drops[drop] = [...p, 0, 1];
          drop = (drop + 1) % 6;
        }
      },
      release() {
        lastX = null;
      },
      moment(what, data) {
        flash.v = 1;
        flash.speed = 0;
        flash.to = 0;
        // Another day: the sky turns once around. An hour: the sun goes there.
        if (data?.day)
          hour.to = Math.round(hour.to / 24) * 24 + 24 + (start % 24);
        if (data?.hour) {
          const [h, m] = data.hour.split(":").map(Number),
            at = h + m / 60;
          hour.to = at + Math.round((hour.to - at) / 24) * 24;
        }
      },
      step(f) {
        if (lastX !== null && f.hand.down) {
          hour.to += ((f.hand.x - lastX) / f.w) * 9;
          lastX = f.hand.x;
        }
        if (f.cover < 0.02 && from !== null) {
          hour.to = from + Math.round((hour.v - from) / 24) * 24;
          from = null;
        }
        if (f.cover > 0.02 && from === null) from = hour.to;
        const over = f.hand.x > -900 && !f.hand.down;
        lean[0].to = clamp(
          f.tilt[0] * 1.5 +
            (over ? (f.hand.x / f.w - 0.5) * 1.6 : Math.sin(f.t * 0.23) * 0.45),
          -1,
          1,
        );
        lean[1].to = clamp(
          f.tilt[1] +
            (over ? f.hand.y / f.h - 0.5 : Math.sin(f.t * 0.17) * 0.3),
          -1,
          1,
        );
        if (set) {
          const free = f.h - f.room - 60,
            k = clamp(
              Math.min(
                (f.w - 90) / set.w,
                (free * 0.62) / set.h,
                f.w > 900 ? 0.5 : 0.72,
              ),
              0.12,
              1,
            ),
            fits = k * set.h > 34 && free > 90;
          room.to = k;
          base2.to = fits
            ? f.h - Math.max(64, free * 0.2)
            : f.h + k * set.h + 30;
          if (f.cover < 0.02) {
            room.v = room.to;
            base2.v = base2.to;
          }
        }
        // Her name stands up in the same time on every phone, however few images it draws.
        for (let left = Math.min(f.real, 4); left > 0; left -= 0.02)
          rise.step(Math.min(left, 0.02));
        if (f.still) rise.v = rise.to;
        for (const s of [hour, ...lean, flash, room, base2]) {
          if (f.still) {
            s.v = s.to;
            s.speed = 0;
          } else {
            s.step(f.dt / 2);
            s.step(f.dt / 2);
          }
        }
        drops.forEach((d) => (d[2] += f.dt));
        if (!f.still && wet && f.t > (wind || 1.2)) {
          wind = f.t + 1.6 + rnd() * 2;
          drops[drop] = [
            (rnd() - 0.5) * 3.4,
            set ? set.away * (0.1 + rnd() * 0.45) : 3,
            0,
            0.45,
          ];
          drop = (drop + 1) % 6;
        }
        const at = Math.round(hour.v * 40) / 40;
        if (at !== hourVar && f.cover < 0.5) {
          hourVar = at;
          const c = skyColours(at, colour.main, kind === "eclipse");
          root.setProperty("--h-field", c.field);
          root.setProperty("--h-ink", c.ink);
          root.setProperty("--h-on", dark ? "#ffffff" : c.ink);
        }
      },
      draw(f) {
        if (!set) return;
        const end = f.zones.end,
          e = end ? clamp((f.scroll - end.top + f.h) / f.h) : 0,
          a = clamp(f.scroll / f.h),
          c = smooth(0, 1, f.cover),
          wide = Math.atan(f.w / 2 / set.focal),
          sun = skyAt(hour.v, colour.main, wide, kind === "eclipse"),
          tall = set.h / UNIT;
        const gap = ["work", "services", "portrait"].reduce(
            (m, k) =>
              f.zones[k]
                ? Math.max(
                    m,
                    smooth(
                      0.46,
                      0.14,
                      Math.abs(
                        f.zones[k].top - f.h * 0.4 - f.scroll - f.h / 2,
                      ) / f.h,
                    ),
                  )
                : m,
            0,
          ),
          along = end
            ? clamp((f.scroll - f.h) / Math.max(1, end.top - f.h * 2))
            : 0;
        // Forward and over the name while the page begins; back in front of it at the end.
        const home = e > 0.25 ? 1 : 0,
          go = home ? 0 : Math.pow(a, 1.25),
          away = set.away * (home ? mix(1.35, 1.1, e) : 1),
          page = {
            eye: [
              lean[0].v * 0.42 * (1 - go),
              mix(
                EYE + lean[1].v * 0.12,
                tall + (place === "ville" ? 7.5 : 2.4),
                go,
              ) + (home ? 0 : along * 1.5),
              mix(away, -1.5, home ? 0 : a) - (home ? 0 : along * 5),
            ],
            cx: f.w / 2,
            cy: 0,
          };
        const start = home
          ? mix(set.base + 40, Math.min(set.base + 20, f.h * 0.62), e)
          : set.base;
        page.cx += (set.focal * page.eye[0]) / away;
        page.cy = mix(start - (set.focal * EYE) / away, f.h * 0.4, go);
        const D2 = set.away / Math.max(room.v, 0.05),
          there = {
            eye: [lean[0].v * 0.42, EYE, D2],
            cx: f.w / 2 + (set.focal * lean[0].v * 0.42) / D2,
            cy: base2.v - (set.focal * EYE) / D2,
          };
        v = {
          f: set.focal,
          eye: lerp3(page.eye, there.eye, c),
          cx: mix(page.cx, there.cx, c),
          cy: mix(page.cy, there.cy, c),
        };
        const calm =
            (home
              ? 1 - smooth(0.35, 0.95, e)
              : Math.max(
                  smooth(0.12, 0.62, a) * (city ? 0.97 : 0.94) * (1 - gap),
                  end
                    ? smooth(
                        end.top - f.h * 1.9,
                        end.top - f.h * 1.05,
                        f.scroll,
                      )
                    : 0,
                )) *
            (1 - c),
          lens = [
            (2 * v.f) / f.w,
            (2 * v.f) / f.h,
            (2 * v.cx) / f.w - 1,
            1 - (2 * v.cy) / f.h,
          ],
          lampK =
            matter === "lumiere" ? 0.55 + 0.6 * sun.night : sun.night * 0.8,
          lampc = light(
            blend(colour.main, "#ffd9a0", matter === "lumiere" ? 0 : 0.55),
          ).map((x) => x * lampK);
        const common = {
          eye: v.eye,
          lens,
          mir: 1,
          noise,
          word: word.t,
          wall: [set.w / UNIT / 2, tall, word.w, word.h],
          top: sun.top,
          mid: sun.mid,
          low: sun.low3,
          sun: sun.sun,
          S: sun.S,
          night: sun.night,
          tint: rgbOf(colour.main),
          field: rgbOf(
            skyColours(hour.v, colour.main, kind === "eclipse").field,
          ),
          paint: rgbOf(
            matter === "couleur" ? paintOf(colour.main, sun) : colour.main,
          ),
          t: f.t,
          calm,
          seed,
          disc: 1,
          res: dims,
          dpr: f.dpr,
          rise: rise.v,
          half_: set.w / UNIT / 2,
          lampc,
          flash: clamp(flash.v),
          drops: new Float32Array(drops.flat()),
          span: [0.9, 150],
          guard: c,
          veil: dark
            ? [0.012, 0.014, 0.02]
            : light(skyColours(hour.v, colour.main, kind === "eclipse").field),
          foot_:
            f.cover > 0.5
              ? 0
              : home
                ? f.h - 170
                : a > 0.6
                  ? 0
                  : f.h - (f.w > 900 ? 60 : 130) + a * f.h * 0.3,
          capped: f.room - 10,
        };
        const scene = (u) => {
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LEQUAL);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
          block.use(u);
          gl.bindVertexArray(stone.vao);
          gl.drawArrays(gl.TRIANGLES, 0, count);
          if (city) {
            city.use(u);
            raw(city, 24, gl.TRIANGLES, 22 * 11);
          }
          if (land && u.mir > 0) {
            land.use(u);
            ground();
          } else if (land) {
            land.use(u);
            ground();
          }
        };
        if (mirror && calm < 0.98) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.f);
          gl.viewport(0, 0, mirror.w, mirror.h);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          const u = {
            ...common,
            mir: -1,
            res: [mirror.w, mirror.h],
            dpr: mirror.w / f.w,
            calm: 0,
            guard: 0,
          };
          gl.disable(gl.DEPTH_TEST);
          vault.use(u);
          kit.quad();
          scene(u);
        }
        const facing = sun.S[2] < -0.05,
          sx = v.cx + (v.f * sun.S[0]) / -sun.S[2],
          sy = v.cy - (v.f * sun.S[1]) / -sun.S[2],
          rays =
            facing && calm < 0.95
              ? 1 -
                smooth(
                  0.4,
                  1.6,
                  Math.abs(sx / f.w - 0.5) + Math.max(0, -sy / f.h),
                )
              : 0;
        if (rays > 0.01) {
          gl.disable(gl.DEPTH_TEST);
          gl.disable(gl.BLEND);
          gl.viewport(0, 0, glowA.w, glowA.h);
          gl.bindFramebuffer(gl.FRAMEBUFFER, glowA.f);
          core.use(common);
          kit.quad();
          black.use(common);
          gl.bindVertexArray(stone.vao);
          gl.drawArrays(gl.TRIANGLES, 0, count);
          const to = [sx / f.w, 1 - sy / f.h];
          gl.bindFramebuffer(gl.FRAMEBUFFER, glowB.f);
          beam.use({ from: glowA.t, to, reach: 0.85 });
          kit.quad();
          gl.bindFramebuffer(gl.FRAMEBUFFER, glowA.f);
          beam.use({ from: glowB.t, to, reach: 0.12 });
          kit.quad();
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, ...dims);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        vault.use(common);
        kit.quad();
        if (calm > 0.985) return;
        scene(common);
        if (lake) {
          lake.use({ ...common, mirror: mirror.t });
          raw(lake, 4, gl.TRIANGLE_STRIP);
        }
        if (grass) {
          const p = f.hand.x > -900 ? cast(f.hand.x, f.hand.y) : null,
            u = { ...common, hand: p ? [...p, f.hand.near, 0] : [0, 0, 0, 0] };
          grass.use({ ...u, tile: [7 + f.w / 160, 8, 1, set.away] });
          raw(grass, 7, gl.TRIANGLE_STRIP, 15000);
          grass.use({ ...u, tile: [30, 30, 1.7, set.away] });
          raw(grass, 7, gl.TRIANGLE_STRIP, 17000);
        }
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        if (specks) {
          gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
          specks.use({ ...common, size: v.f * f.dpr });
          raw(specks, AIR[air], gl.POINTS);
        }
        if (rays > 0.01) {
          gl.disable(gl.DEPTH_TEST);
          gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
          over.use({
            from: glowA.t,
            k:
              (kind === "eclipse" ? 0.3 : 1) *
              rays *
              (1 - calm) *
              (1 - c * 0.45) *
              (sun.night > 0.6 ? 0.55 : 0.72),
          });
          kit.quad();
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      },
    };
  },
};

const rgbOf = (h) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** Her colour stands out from the sky behind it, or it is pushed until it does. */
const paintOf = (tint, sun) => {
  const behind = srgbHex(sun.mid);
  return contrast(tint, behind) > 2.2 || sun.night > 0.5 || sun.low > 0.55
    ? tint
    : readable(tint, behind, 2.2);
};

export default horizon;
