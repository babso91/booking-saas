// Matière: the page is one slab, and her name is worked into it. The matter,
// the colour and the lettering are hers; the grooves follow her own services.
import { Spring, clamp, mix, smooth } from "../engine";
import { FULL, GLSL, rgb } from "../gl";
import { relief, stack } from "../letters";

/** high: thickness of the letters in pixels; round: how much of the stroke is curved; sun: how low the light is. */
const MATTERS = [
  { id: "metal", high: 26, round: 0.8, sun: 0.9 },
  { id: "laque", high: 20, round: 0.8, sun: 1 },
  { id: "sable", high: 34, round: 0.95, sun: 0.62 },
  { id: "papier", high: 0, round: 0, sun: 0.8 },
  { id: "encre", high: 0, round: 1, sun: 1 },
  { id: "pierre", high: 58, round: 0.08, sun: 0.52 },
  { id: "bois", high: 5, round: 0.12, sun: 0.9 },
];
const PLATES = 10,
  TRAIL = 12;

/** A square of noise that repeats without a seam: clouds, grain, brushing, cells. */
const NOISE = `in vec2 uv; out vec4 o;
float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*43.7); }
float v1(vec2 p,vec2 w){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); 
  return mix(mix(h1(mod(i,w)),h1(mod(i+vec2(1,0),w)),f.x),mix(h1(mod(i+vec2(0,1),w)),h1(mod(i+vec2(1,1),w)),f.x),f.y); }
void main(){ float c=0.,a=.5,s=6.; for(int i=0;i<5;i++){ c+=a*v1(uv*s,vec2(s)); s*=2.; a*=.5; }
  float g=v1(uv*256.,vec2(256.))*.5+v1(uv*512.,vec2(512.))*.5;
  float b=v1(uv*vec2(5.,330.),vec2(5.,330.))*.55+v1(uv*vec2(14.,512.)+3.,vec2(14.,512.))*.45;
  float m=1.; vec2 q=uv*22.,i=floor(q); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 k=i+vec2(x,y),j=mod(k,22.); m=min(m,length(q-k-vec2(h1(j),h1(j+9.)))-.34*h1(j+4.)); }
  o=vec4(c,g,b,clamp(m*1.4,0.,1.)); }`;

const SLAB = (m) =>
  GLSL +
  MATTERS.map((x) => `#define ${x.id.toUpperCase()} ${+(x.id === m)}\n`).join(
    "",
  ) +
  `
in vec2 uv; out vec4 o;
uniform sampler2D name,noise; uniform vec2 res,nsize,lamp; uniform vec3 at,at2,tint,tint2,page,mid,hand; uniform float t,scroll,depth,depth2,edge,sweep,calm,high,round_,sun,push,wet;
uniform vec4 plate[${PLATES}]; uniform float pressed[${PLATES}]; uniform int plates; uniform vec3 trail[${TRAIL}];
/** Distance inside her letters, in screen pixels, with its direction; beyond the texture it goes on growing. */
vec3 letters(vec2 s,vec3 a){ vec2 g=(s-a.xy)/(nsize*a.z), c=clamp(g,.002,.998); vec3 d=texture(name,c).xyz; return vec3(d.x*a.z-length((g-c)*nsize*a.z),d.yz); }
vec3 rbox(vec2 p,vec4 b,float r){ vec2 h=b.zw*.5,c=p-b.xy-h,q=abs(c)-h+r; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r; vec2 g=q.x>0.&&q.y>0.?normalize(q):q.x>q.y?vec2(1,0):vec2(0,1); return vec3(-d,-g*sign(c)); }
/** The room the matter reflects: dark, with a wide window above, a strip, a low glow. y is up. */
float room(vec3 r,float rough){ vec2 p=r.xy/(1.15+r.z)-lamp*vec2(.3,-.2); float s=mix(.025,.5,rough);
  return mix(.1,.42,smoothstep(-.8,.9,r.y))+1.7*box(p,vec2(-.16,.6),vec2(.44,.17),s)+1.1*box(p,vec2(.7,.02),vec2(.09,.52),s)+.8*box(p,vec2(-.62,-.12),vec2(.05,.5),s)+.55*box(p,vec2(.05,-.62),vec2(.5,.07),s*1.6); }
/** Water beads: one per cell, gone where the finger passed. */
vec4 beads(vec2 p,float cell,float seed,float keep){ vec2 k=floor(p/cell),f=p-(k+.5)*cell; float a=hash(k+seed),b=hash(k*1.7+seed+3.); if(a>keep) return vec4(0);
  float r=cell*(.12+.3*b*b); vec2 j=(vec2(hash(k+seed+5.),hash(k+seed+8.))-.5)*(cell-2.2*r); vec2 q=f-j; float w=atan(q.y,q.x); float l=length(q)/r*(1.+.07*sin(w*2.+b*40.)+.05*sin(w*3.+a*60.)); if(l>1.) return vec4(q/r,0.,max(0.,1.-(l-1.)*2.6)); return vec4(q/r,sqrt(1.-l*l),1.); }
float fill(float x){ return smoothstep(-.75,.75,x); }
void main(){
  vec2 s=vec2(uv.x,1.-uv.y)*res; float over=s.y-edge; bool up=over>0.;
  vec3 A=up?at2:at, T=lin(tint), G=lin(up?tint2:page); float D=up?depth2:depth, low_=smoothstep(res.y-172.,res.y-118.,s.y), dryer=smoothstep(res.y-300.,res.y-130.,s.y), q=up?mix(.93,.4,smoothstep(at2.y+40.*at2.z,at2.y+120.*at2.z,s.y)):max(calm,.86*low_), k=min(A.z,1.); vec2 p=up?s+vec2(37.,911.):s+vec2(0.,scroll);
  vec4 N=texture(noise,p/540.), F=texture(noise,p/171.+.37), W=texture(noise,p/1900.+.11);
  // Everything is in page pixels, y down, z towards the eye. The light is low and turns with the phone.
  vec3 L=normalize(vec3(-.62+lamp.x*.5,-.72+lamp.y*.3,sun)); vec2 toL=normalize(L.xy); float rise=L.z/length(L.xy);
  vec3 eye=vec3(res*vec2(.5,.62)+lamp*vec2(420.,300.),1050.), rd=normalize(vec3(s,0.)-eye);
  float H=high*k*D*(1.-push*hand.z*.7*exp(-dot(s-hand.xy,s-hand.xy)/16000.)), R=max(min(round_*DEEP*k,H*.98),.6);
  vec3 d=letters(s,A);
  // ——— the grooves cut around what she offers ———
  float hole=-99.,deep=0.,held=0.; vec2 hg=vec2(0.); if(!up) for(int i=0;i<plates;i++){ vec3 x=rbox(s,plate[i],RADIUS); if(x.x>hole){ hole=x.x; hg=x.yz; held=pressed[i]; } }
  // ——— shadows on the ground ———
  float shade=0.,ao=0.;
#if !PAPIER
  float reach=H/rise+30.; if(H>.5&&d.x>-reach){ float x=1.5,free=1.; for(int i=0;i<16;i++){ float z=x*rise; if(z>H) break; float e=-letters(s+toL*x,A).x; free=min(free,.5+.5*e/(.9+x*PENUMBRA)); if(free<.01) break; x+=clamp(e,2.,14.); } shade=1.-smoothstep(0.,1.,free); ao=.6*exp(min(d.x,0.)/(H*.45+1.)); }
#endif
  { float dip=mix(5.,11.,held); vec2 z=s+toL*dip/rise*1.1; float e=-99.; if(!up&&hole>-2.) for(int i=0;i<plates;i++) e=max(e,rbox(z,plate[i],RADIUS).x); deep=fill(hole); shade=max(shade,deep*smoothstep(1.5+dip*.35,-1.5-dip*.35,e)*.9); ao=max(ao,deep*.35*exp(-max(hole,0.)/9.)); }
  if(up){ shade*=smoothstep(0.,20.,over); } else { float n=clamp(-over/60.,0.,1.); shade=max(shade,(1.-n)*(1.-n)*.9); }
  // ——— the ground ———
  vec3 n=vec3(0,0,1),alb=G; float gloss=0.,rough=.5; vec2 fine=vec2(0.); float amp=1.-q*.62;
#if METAL
  float br=texture(noise,p/vec2(620.,190.)).b*.6+texture(noise,p/vec2(1500.,330.)+.2).b*.4; fine=vec2((F.g-.5)*.02,(br-.5)*.3)*amp; float glow=(s.x/res.x-.5-lamp.x*.35)*2.4+(s.y/res.y-.4)*.5; alb=G*(.72+.36*br*amp+.18*(1.-amp)+1.5*exp(-glow*glow)*amp*(.6+.8*br)); gloss=.6; rough=.75;
#elif LAQUE
  float fl=smoothstep(.8,.96,texture(noise,p/83.).g); alb=G*(.88+.24*W.r)+fl*(G+.1)*.4*amp; gloss=.8; rough=.08;
#elif SABLE
  // Raked around her name and around each service, then in long lines, like a dry garden.
  float far=up?-d.x:-max(d.x,hole); float ring=far+3.*(W.r-.5); float belt=66.*(up?k:1.); float straight=p.y+26.*sin(p.x*.0042+W.r*2.)+9.*(N.r-.5); float ph=(ring<belt?ring:straight)/10.5; float wv=fract(ph); float slope=(wv<.72?1.:-2.4)*smoothstep(0.,.14,wv)*smoothstep(1.,.86,wv); vec2 dir=ring<belt?-(d.x>hole||up?d.yz:hg):vec2(.1*cos(p.x*.0042),1.);
  float bank=smoothstep(7.,0.,abs(ring-belt)); fine=-dir*slope*.62*amp*(1.-bank)*step(0.,far); fine+=(vec2(F.g,N.g)-.5)*.42; fine+=dir*sign(ring-belt)*-bank*.35*amp; alb*=.86+.2*N.r+.34*(F.g-.5)*.8+.1*(1.-abs(wv-.7))*amp; rough=1.;
#elif ENCRE
  // Ink drinks its way into the paper around her name: two washes, each with the dark rim it leaves when it dries.
  vec4 V=texture(noise,p/390.+.61); vec3 drink=-log(clamp(T/lin(page),vec3(.012),vec3(.98))); float e=-d.x+(F.r-.5)*9.+(F.g-.5)*2.2, run=(up?0.:1.)*D;
  float a1=e-run*(10.+150.*pow(V.r,2.2)), a2=e-run*(26.+330.*pow(texture(noise,p/760.+.23).r,2.6)); float m1=smoothstep(2.2,-2.2,a1),m2=smoothstep(2.6,-2.6,a2); float dens=m1*(.1+.17*exp(-max(e,0.)/22.))*(.7+.6*N.r)+m2*(.05+.07*exp(-max(e,0.)/50.))+m1*exp(min(a1,0.)/3.5)*.13+m2*exp(min(a2,0.)/4.5)*.07;
  dens*=smoothstep(0.,.4,run)*(.86+.28*F.g); float sign_=smoothstep(-.8,.8,d.x+(F.g-.5)*1.3); dens=mix(dens,1.04+.16*(N.r-.5),sign_*min(D*1.6,1.));
  if(!up){ dens+=deep*(.045+.24*held)*(.75+.5*N.r)+exp(-abs(hole+1.+(F.r-.5)*4.)/1.5)*.32*step(-20.,hole); alb=lin(page)*(.965+.05*N.r+.05*(F.g-.5))*exp(-drink*dens); }
  else alb=mix(G*(.72+.6*N.r+.25*(V.r-.5)),lin(page),sign_*D*.96); shade*=float(up)*.0+.0; ao=0.; fine=(vec2(N.g,F.g)-.5)*.12; rough=1.; gloss=up?.3*(1.-sign_):0.;
#elif PIERRE
  float pit=smoothstep(.1,.0,F.a+(N.g-.5)*.12)*smoothstep(.56,.7,texture(noise,p/310.+.7).r); alb*=.8+.34*N.r+.16*(F.g-.5)-pit*.38*amp+(W.r-.5)*.22; fine=vec2(N.r-texture(noise,(p+vec2(2.5,0.))/540.).r,N.r-texture(noise,(p+vec2(0.,2.5))/540.).r)*-2.2*amp+(vec2(F.g,N.g)-.5)*.2; rough=1.;
#elif BOIS
  float bend=texture(noise,p*vec2(.3,1.)/1700.).r, bend2=texture(noise,p*vec2(.22,1.)/620.+.3).r; float y=fract(p.y*.021+bend*9.+bend2*1.1); float late=smoothstep(.1,.88,y)*smoothstep(1.,.93,y); float fib=texture(noise,p/vec2(1500.,300.)).b, fib2=texture(noise,p/vec2(700.,140.)+.4).b; alb*=mix(1.16,.62,late*mix(1.,.6,q)); alb*=.78+.46*mix(fib,fib2,.4); alb*=1.-.35*smoothstep(.66,.8,fib2)*amp; gloss=.28; rough=.42; fine=vec2(0.,(fib-.5)*.3+(late-.4)*.05)*amp;
#elif PAPIER
  // Sheets cut along her name, each a little lower than the last, all the way to the edge of the page.
  float gap=mix(13.,25.,smoothstep(0.,170.,-d.x))*k; float zone=up?1.:1.-smoothstep(0.,.8,q); float wob=(W.r-.5)*26.*smoothstep(-20.,-130.,d.x); float dd=-d.x+wob; float lv=dd<0.?0.:floor(dd/gap)+1.; float most=9.; lv=min(lv,most); float edge_=lv<.5?99.:fract(dd/gap)*gap; if(lv>=most) edge_=dd-(most-1.)*gap;
  vec2 z=s+toL*7.*k*D; float d2=-letters(z,A).x+wob; float lv2=min(d2<0.?0.:floor(d2/gap)+1.,most); 
  vec3 low=G; float h0=lv/most,h1=max(lv-1.,0.)/most; vec3 sheet=lv<.5?T:mix(lin(mid),low,smoothstep(.05,1.,h0)); vec3 above=lv<1.5?T:mix(lin(mid),low,smoothstep(.05,1.,h1)); float aa=smoothstep(.8,-.0,edge_)*step(.5,lv); sheet=mix(sheet,above,aa*.5);
  float fall=step(lv2+.5,lv)*smoothstep(9.*k,1.,edge_)+.5*exp(-edge_/6.)*step(.5,lv); alb=mix(low,sheet,D); shade=max(shade,min(fall,1.)*.8*D*zone); float lip_=smoothstep(2.2,0.,lv<.5?d.x:gap-mod(dd,gap))*(lv<most?1.:0.); alb=mix(alb,min(alb*1.25+.05,1.),lip_*.6*D);
  alb=mix(alb,G,(1.-zone)); if(!up&&hole>-2.){ alb=mix(alb,mix(G,T,.0)*mix(.93,.84,held),deep); }
  float fibre=texture(noise,p.yx/vec2(230.,900.)).b; alb*=.95+.05*N.r+.09*(F.g-.5)+.03*fibre; fine=(vec2(F.g,N.g)-.5)*.2; rough=1.;
#endif
#if !PAPIER && !SABLE && !ENCRE
  alb*=mix(1.,mix(.86,.72,held),deep); 
#endif
  fine+=hg*-smoothstep(3.,0.,abs(hole))*.55*(1.-float(SABLE)*.5-float(ENCRE)); if(up) fine.y-=(1.-clamp(over/12.,0.,1.))*.9;
  n=normalize(vec3(fine,1.));
#if LAQUE
  float dry=0.; for(int i=0;i<${TRAIL};i++) dry=max(dry,trail[i].z*(1.-smoothstep(22.,42.,length(p-trail[i].xy)))); float keep=(up?.4*smoothstep(at2.y,at2.y+160.,s.y):wet*(1.-dryer))*(1.-dry); vec4 bd=beads(p,62.,1.,keep*.5); if(bd.z<=0.){ vec4 z=beads(p+19.,29.,4.,keep*.66); if(z.z>0.||z.w>bd.w) bd=z; } if(bd.z<=0.){ vec4 z=beads(p+7.,11.,9.,keep*.5); if(z.z>0.) bd=z; } if(bd.z<=0.) shade=max(shade,bd.w*.45);
#endif
  vec3 fx=vec3(1,-1,1), r=reflect(rd,n)*fx, rf=reflect(rd,vec3(0,0,1))*fx; vec3 toH=vec3(hand.xy-s,90.); float hd=length(toH); toH/=hd; float near=hand.z*exp(-hd*hd/46000.);
  float lit=(.36+.64*max(dot(n,L),0.)/L.z)*1.; lit=mix(lit,.4,shade*.98)*(1.-ao*.55); vec3 warm=PAPIER==1?vec3(1.05):mix(vec3(.86,.93,1.1),vec3(1.),1.-shade*.6);
  vec3 c=alb*lit*warm+alb*max(dot(n,toH),0.)*near*.7;
  c+=gloss*(max(room(r,rough)-.16,0.)*mix(vec3(.16),G*1.4+.05,float(METAL)))*(1.-shade*.6)*(1.-q*.62); c+=gloss*pow(max(dot(n,normalize(toH-rd)),0.),70.)*near*.5;
#if LAQUE
  if(bd.z>0.){ vec3 nd=normalize(vec3(bd.xy*1.15,bd.z+.18)); vec3 rr=reflect(rd,nd)*fx; float in2=smoothstep(0.,.3,bd.z); vec3 w=G*(.42+1.25*smoothstep(-.3,1.1,dot(bd.xy,-toL)))+.02+room(rr,.04)*.24; w+=.9*smoothstep(.3,.12,length(bd.xy-toL*.45)); c=mix(c,w*(1.-shade*.4),in2); }
#endif
  // ——— the letters stand on it ———
#if !PAPIER
  if(H>.4&&d.x>-H*.9-3.){
    vec3 e=vec3(s,0.)+rd*(H/rd.z), hit=e; float least=9e3; vec3 x=vec3(0.); 
    for(int i=0;i<26;i++){ vec3 g=letters(e.xy,A); 
      vec2 w=vec2(R-g.x,e.z-H+R); float sd=min(max(w.x,w.y),0.)+length(max(w,0.))-R; if(sd<least){ least=sd; hit=e; x=g; } if(sd<.12||e.z<0.) break; e+=rd*max(sd*.92,.2); }
    float a=smoothstep(.75,.1,least)*smoothstep(-.6,.6,hit.z+.4);
    if(a>0.){
      vec2 w=vec2(R-x.x,hit.z-H+R); vec3 m=w.x>0.&&w.y>0.?normalize(vec3(-x.yz*w.x,w.y)):w.x>w.y?vec3(-x.yz,0.):vec3(0,0,1); m=normalize(m+vec3(-x.yz,0.)*.0001);
      vec2 u=p+hit.xy-s; vec4 M=texture(noise,u/540.),O=texture(noise,(u+vec2(0.,hit.z*1.7))/171.+.37); vec3 v; float foot=clamp(hit.z/max(H,1.),0.,1.), lam=max(dot(m,L),0.), hn=max(dot(m,toH),0.)*near;
#if METAL || LAQUE || BOIS
      vec3 F0=METAL==1?T:LAQUE==1?vec3(.93,.95,.98):lin(vec3(.93,.75,.42)); if(LAQUE==1&&dot(G,vec3(.33))>.55) F0=vec3(.5,.52,.56);
      m=normalize(m+vec3((M.r-.5)*.05+(BOIS==1?(texture(noise,u.yx/vec2(500.,300.)).b-.5)*.22:0.),(texture(noise,u/vec2(700.,1100.)).r-.5)*(METAL==1?.6:.25),0.)); vec3 rr=reflect(rd,m)*fx; float en=room(rr,BOIS==1?.34:.03); 
      // Below the horizon it mirrors the ground it stands on.
      vec3 low=G*1.3+.015; float hz=smoothstep(-.02,.1,rr.z+.12); v=F0*mix(low*(.5+.5*foot),vec3(en*1.15+(METAL==1?.3:.08)),hz)+F0*lam*.16; v+=pow(max(dot(rr*fx,toH),0.),26.)*near*1.2; v+=pow(1.-max(dot(m,-rd),0.),5.)*.3; v*=mix(.55,1.,foot);
#elif SABLE
      m=normalize(m+vec3((vec2(O.g,M.g)-.5)*.5,0.)); v=G*(.86+.2*M.r+.36*(O.g-.5))*(.34+.72*lam/max(L.z,.4)*.85)+hn*G*.7; v*=mix(.72,1.06,foot);
#elif PIERRE
      float pt=smoothstep(.1,.0,O.a+(M.g-.5)*.12)*smoothstep(.56,.7,texture(noise,u/310.+.7).r); m=normalize(m+vec3((vec2(O.g,M.g)-.5)*.22,0.)); v=G*(.84+.36*M.r+.16*(O.g-.5)-pt*.4)*(m.z>.5?1.06:1.)*(.3+.78*lam/L.z*mix(.8,1.,step(.5,m.z)))*mix(vec3(.88,.94,1.08),vec3(1.),clamp(lam*2.,0.,1.))+hn*G*.7; v*=mix(.66,1.,smoothstep(0.,.5,foot));
#endif
      c=mix(c,v,a);
    }
  }
#endif
  // Light crosses the page: when it appears, and when a choice is made.
  float beam=(s.x+s.y*.45)-sweep*(res.x+res.y*.45+500.)+250.; c+=(c*.9+.03)*exp(-beam*beam/12000.)*(1.-q*.5);
  c*=1.-.16*(1.-q)*smoothstep(.45,1.1,length((s/res-.5)*vec2(.9,1.)));
  o=vec4(srgb(shoulder(c))+(hash(gl_FragCoord.xy)-.5)/190.,1.); }`;

const matiere = {
  make(kit, look, first) {
    const { colour, face } = look,
      matter = MATTERS.find(({ id }) => id === look.pick.matiere) ?? MATTERS[0],
      { gl } = kit,
      radius = ["papier", "encre", "pierre"].includes(matter.id) ? 4 : 14;
    const noise = kit.texture({ mips: true, repeat: true }),
      side = 1024;
    {
      const make = kit.program(FULL, NOISE),
        fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        side,
        side,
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
      gl.viewport(0, 0, side, side);
      gl.disable(gl.BLEND);
      make.use({});
      kit.quad();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    let bulk = 1,
      slab = null,
      name = null,
      set = null,
      key = "",
      home = 0,
      stamped = false,
      wipe = 0;
    const lamp = [new Spring(0, 0.9, 1), new Spring(0, 0.9, 1)],
      depth = new Spring(first.still ? 1 : 0, 1.5, 0.9),
      stamp = new Spring(0, 0.5, 0.62),
      sweep = new Spring(first.still ? 1.2 : -0.3, 2.2, 1),
      push = new Spring(0, 0.35, 0.5),
      press = new Map(),
      trail = Array.from({ length: TRAIL }, () => [0, 0, 0]);
    depth.to = 1;
    sweep.to = 1.2;
    const flash = () => {
      sweep.v = -0.3;
      sweep.speed = 0;
      sweep.to = 1.2;
    };
    return {
      measure(f) {
        const now = `${f.w}|${f.h}`;
        if (now === key || !f.zones.opening) return;
        key = now;
        const wide = f.w > 900,
          pad = wide ? f.w * 0.06 : 20 + matter.high * 0.22,
          top = wide ? 110 : 96,
          low = wide ? 130 : 178,
          next = stack(
            look.name,
            face,
            f.w - pad * 2,
            f.h - top - low,
            wide ? 13 : 8,
          );
        if (name) gl.deleteTexture(name.t);
        set = next;
        name = relief(kit, set, face);
        slab = kit.program(
          FULL,
          SLAB(matter.id)
            .replaceAll("RADIUS", radius.toFixed(1))
            .replaceAll("DEEP", name.deep.toFixed(2))
            .replaceAll(
              "PENUMBRA",
              { pierre: ".07", sable: ".22" }[matter.id] || ".3",
            ),
        );
        bulk = wide
          ? clamp(name.deep / 22, 1, clamp(74 / (matter.high || 1), 1, 2.3))
          : 1;
        set.x = pad;
        set.y = top + (f.h - top - low - set.h) * (wide ? 0.5 : 0.44);
      },
      press(f) {
        if (f.cover < 0.1) push.to = 1;
      },
      release() {
        push.to = 0;
      },
      moment(what) {
        flash();
        if (what === "booked") {
          stamped = true;
          stamp.speed += 9;
        }
      },
      step(f) {
        const end = f.zones.end;
        home =
          end && f.scroll > end.top - f.h * 1.3
            ? end.top + end.height - f.h
            : 0;
        const over = f.hand.x > -900 && !f.hand.down;
        lamp[0].to = clamp(
          f.tilt[0] * 1.6 +
            (over ? (f.hand.x / f.w - 0.5) * 1.5 : Math.sin(f.t * 0.31) * 0.4),
          -1,
          1,
        );
        lamp[1].to = clamp(
          f.tilt[1] * 1.3 +
            (over ? (f.hand.y / f.h - 0.5) * 1.2 : Math.cos(f.t * 0.23) * 0.25),
          -1,
          1,
        );
        if (f.cover < 0.02) stamped = false;
        stamp.to = stamped ? 1 : f.cover > 0.8 ? 0.34 : 0;
        for (const s of [...lamp, depth, stamp, sweep, push]) {
          if (f.still && s !== sweep) {
            s.v = s.to;
            s.speed = 0;
          } else {
            s.step(f.dt / 2);
            s.step(f.dt / 2);
          }
        }
        if (f.still) sweep.v = 1.2;
        for (const p of f.plates) {
          const s =
              press.get(p.el) ||
              press.set(p.el, new Spring(0, 0.28, 0.7)).get(p.el),
            y = f.hand.y + f.scroll;
          s.to =
            f.hand.down &&
            f.hand.x > p.x &&
            f.hand.x < p.x + p.w &&
            y > p.y &&
            y < p.y + p.h
              ? 1
              : 0;
          s.step(f.dt / 2);
          s.step(f.dt / 2);
        }
        trail.forEach((p) => (p[2] = Math.max(0, p[2] - f.dt / 5)));
        if (f.hand.x > -900 && f.cover < 0.1) {
          const last = trail[(wipe + TRAIL - 1) % TRAIL],
            x = f.hand.x,
            y = f.hand.y + f.scroll;
          if (Math.hypot(last[0] - x, last[1] - y) > 24) {
            trail[wipe] = [x, y, 1];
            wipe = (wipe + 1) % TRAIL;
          }
        }
      },
      draw(f) {
        if (!name) return;
        const seen = f.plates
            .filter(
              (p) => p.y - f.scroll < f.h + 30 && p.y + p.h - f.scroll > -30,
            )
            .slice(0, PLATES),
          fill = (list, n, v) =>
            new Float32Array(
              [...list, ...Array(n - list.length).fill(v)].flat(),
            );
        const free = f.h - f.room - 40,
          k = clamp(
            Math.min((f.w - 48) / set.w, free / set.h, f.w > 900 ? 0.6 : 0.8),
            0,
            1,
          ),
          small = k * set.h > 26 ? k : 0.0001,
          off = home - f.scroll,
          m = name.margin;
        const edge = f.cover <= 0 ? f.h + 500 : mix(f.h + 40, -40, f.cover),
          calm = home
            ? smooth(0.9, 0.3, 1 - Math.abs(off) / f.h)
            : smooth(0.35, 0.95, f.scroll / f.h);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        slab.use({
          name: name.t,
          noise,
          res: [f.w, f.h],
          nsize: [name.w, name.h],
          at: [set.x - m, set.y - m + off, 1],
          at2: [
            (f.w - set.w * small) / 2 - m * small,
            f.h -
              22 -
              set.h * small -
              Math.max(0, free - set.h * small) * 0.3 -
              m * small +
              edge +
              40,
            small,
          ],
          lamp: lamp.map((s) => s.v),
          tint: rgb(colour.main),
          tint2: rgb(colour.deep.field),
          page: rgb(colour.field),
          mid: rgb(colour.matter.mid),
          hand: [f.hand.x, f.hand.y, f.hand.near],
          t: f.t,
          scroll: f.scroll,
          depth: depth.v,
          depth2: small < 0.01 ? 0 : stamp.v,
          edge,
          sweep: sweep.v,
          calm,
          high: Math.min(matter.high * bulk, set.lines[0].h * 0.55),
          round_: matter.round,
          sun: matter.sun,
          push: push.v,
          wet: 1 - calm,
          plate: fill(
            seen.map((p) => [p.x, p.y - f.scroll, p.w, p.h]),
            PLATES,
            [0, 0, 0, 0],
          ),
          pressed: new Float32Array([
            ...seen.map((p) => press.get(p.el)?.v || 0),
            ...Array(PLATES - seen.length).fill(0),
          ]),
          plates: seen.length,
          trail: new Float32Array(trail.flat()),
        });
        kit.quad();
      },
    };
  },
};

export default matiere;
