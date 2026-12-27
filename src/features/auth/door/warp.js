// The way in: seen through the hole at first, then all around, the other side of
// it (rift.js) and the light it bends past us; at its end, an opening on the
// next page, which is really there behind.
import { FULL, makeKit } from "@/features/experience/living/gl";
import { BEYOND } from "./rift";

const WARP = `in vec2 uv; out vec4 o; uniform vec2 res,center,lean; uniform float t,radius,clear,fast,way,wide,lit,exit,spill;
${BEYOND}
/** Noise all round: its last cell meets its first. */
float round_(float a,float y,float n){vec2 p=vec2(a*n,y),i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float x=mod(i.x,n),z=mod(i.x+1.,n);return mix(mix(hash(vec2(x,i.y)),hash(vec2(z,i.y)),f.x),mix(hash(vec2(x,i.y+1.)),hash(vec2(z,i.y+1.)),f.x),f.y);}
void main(){
  vec2 d=vec2(uv.x,1.-uv.y)*res-center; float l=length(d), seen=smoothstep(1.,.9,l/radius)*clear; if(seen<=0.){o=vec4(0.);return;}
  float unit=min(res.x,res.y), r=l/unit+1e-4, L=log(r+.015), a=fract(atan(d.y,d.x)/6.2832), rush=fast*smoothstep(.04,.5,r);
  // The galaxy ahead: its light is pulled outwards as we fall towards it.
  vec3 col=beyond(rot(-.38)*d/wide*(1.-.35*rush))*(1.-.55*rush);
  // The walls: light stretched along the way, blue ahead, scarlet as it goes by.
  float b=a+L*.05+1., wall=round_(b,L*1.3-way*1.1,41.)*.5+round_(b,L*2.2-way*1.9,97.)*.5, fine=round_(b,L*1.1-way*2.6,190.);
  vec3 tint=mix(vec3(.5,.62,1.),vec3(1.,.1,.24),smoothstep(-1.9,-.1,L));
  col+=(tint*pow(wall,4.2)*2.3+mix(tint,vec3(1.),.6)*pow(fine,9.)*1.2)*rush;
  // The stars, each drawn out into a line.
  for(int i=0;i<4;i++){
    float k=float(i), n=52.+38.*k, c=a*n, id=floor(c); vec2 h=hash2(vec2(id,k*7.+2.)); float y=fract(h.x+way*(.3+.35*h.y)), u=L-(-3.6+4.6*y), long_=.05+.85*fast*(.35+y);
    float line=abs(fract(c)-.5-(h.y-.5)*.6)*6.2832*r/n, thin=.0007+.0022*r*(.4+h.x);
    col+=mix(vec3(1.),mix(vec3(.6,.75,1.),vec3(1.,.35,.5),step(.7,h.x)),.55)*smoothstep(thin,0.,line)*smoothstep(-long_,0.,u)*smoothstep(.03,0.,u)*smoothstep(0.,.3,y)*step(.35,hash(vec2(id,k+40.)))*fast*1.5;
  }
  // The circles we go through, the light split on their edge.
  vec3 g=vec3(L)*.62-way*.55+vec3(.012,0.,-.012); vec3 f=(fract(g)-.5)/(.006+.012*r); col+=exp(-f*f)*(.25+.75*hash(vec2(floor(g.y),5.)))*smoothstep(.03,.7,r)*fast*.75;
  col+=vec3(1.,.95,.96)*exp(-r*r*(520.-430.*lit))*lit*1.4;
  col=1.-exp(-col*1.3); float al=seen;
  if(exit>0.){
    float v=(l-exit)/unit, s=.006+.05*exit/unit; vec3 white=vec3(1.,.98,.985);
    if(v>0.) col+=white*exp(-v/s)*1.3+vec3(1.,.16,.36)*exp(-v/(s*4.))*.8;
    else { float edge=exp(v/(s*.8)), haze=clamp(edge+spill,0.,1.); col=mix(white,vec3(.72,.8,1.),(1.-edge)*.35); al=haze*seen; }
  }
  o=vec4(clamp(col+(hash(gl_FragCoord.xy+fract(t))-.5)/255.,0.,1.)*al,al);
}`;

export function createWarp(canvas) {
  const kit = makeKit(canvas);
  if (!kit) return null;
  const { gl } = kit,
    warp = kit.program(FULL, WARP);
  gl.disable(gl.BLEND);
  return {
    draw(look) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      warp.use(look);
      kit.quad();
    },
    free() {
      kit.free();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
