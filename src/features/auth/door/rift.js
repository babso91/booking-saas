// A wrong password: space breaks like glass inside the hole, on a galaxy
// behind it, then its shards come back together. Drawn at the full sharpness of
// the screen, over the sky and under the grains; the hole itself never moves.

const SPACE = `float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 hash2(vec2 p){float h=hash(p);return vec2(h,hash(p+h+7.3));}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.55;mat2 r=mat2(.8,.6,-.6,.8);for(int i=0;i<4;i++){s+=a*noise(p);p=r*p*1.9+vec2(1.7,9.2);a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;
const OTHER = `float stars(vec2 p,float dense){vec2 i=floor(p),h=hash2(i);float d=length(fract(p)-.2-.6*h);return smoothstep(.11,0.,d)*step(dense,hash(i+3.1))*(.35+.65*hash(i+5.7))*(.75+.25*sin(t*3.+h.x*40.));}
/** The other side: a galaxy turning, deeper than the glass in front of it. */
vec3 beyond(vec2 q){
  vec2 p=rot(.5)*(q+lean*.16)*vec2(1.,1.); p.y*=1.9; float r=length(p)+.015, turn=log(r)*3.1-t*.55; vec2 s=rot(turn)*p;
  float a=atan(s.y,s.x), arm=pow(.5+.5*cos(a*2.),2.4), dust=fbm(s*6.+3.), lane=smoothstep(.35,.75,fbm(s*13.+vec2(9.,t*.1)));
  float body=exp(-r*2.1); vec3 c=vec3(.012,.008,.026)+vec3(.05,.03,.12)*fbm(q*2.6+vec2(t*.05,4.))*1.2;
  c+=mix(vec3(1.,.13,.29),vec3(.66,.76,1.),smoothstep(.05,.36,r))*arm*body*(.25+1.9*dust)*(1.-.75*lane*smoothstep(.05,.25,r));
  c+=vec3(1.,.16,.34)*pow(dust,3.)*arm*body*1.5;
  c+=vec3(1.,.9,.86)*(exp(-r*r*70.)*1.5+exp(-r*7.)*.6);
  c+=vec3(.92,.95,1.)*(stars(q*17.+lean*3.,.62)+stars(q*34.+lean*2.,.7)*.7+stars(s*26.,.45)*body*1.4);
  return c;
}
`;
/** The other side, for whoever draws it (`t`, `lean`): `beyond(place)`. */
export const BEYOND = SPACE + OTHER;

/** Fragment shader; the lake gives it back too. */
export const RIFT = `in vec2 uv; out vec4 o; uniform vec2 res,center,lean; uniform float t,radius,horizon,open,grow,spark,gather,force,seed;
${SPACE}/** Straight pieces between random heights: how a thing cracks. */
float crack(float u,float k){float i=floor(u);return mix(hash(vec2(i,k)),hash(vec2(i+1.,k)),u-i)-.5;}
float seam(float y){return crack(y*2.6+7.,seed)*.5+crack(y*7.+3.,seed+1.)*.2+crack(y*19.,seed+2.)*.07+crack(y*47.,seed+3.)*.022;}
/** How far a place is from the crack, its two tips included. */
float away(vec2 q){float tip=(.5+.42*force)*grow;return abs(q.x-seam(q.y)*(1.-.5*smoothstep(.3,1.,abs(q.y))))+max(abs(q.y)-tip,0.)*1.5;}
${OTHER}void main(){
  vec2 px=vec2(uv.x,1.-uv.y)*res; float below=px.y-horizon, seen=1.;
  if(below>0.){ float z=.06/(below/res.y+.012), w=noise(vec2((px.x-center.x)/res.y*z*5.,z*2.4-t*.35))-.5; px=vec2(px.x+w*radius*.12*(1.+below/radius),horizon-below*(1.+w*.16)); seen=.34*exp(-below/radius*1.1); }
  vec2 q=(px-center)/radius; float x=length(q); if(x>1.){o=vec4(0.);return;} q=rot(-.38)*q;
  vec3 col=vec3(0.);
  if(open>.002){
    // Everything is pushed aside from the crack; what is left are its shards.
    float line=seam(q.y), side=q.x<line?-1.:1., d=away(q), wide=open*(.16+.62*force);
    vec2 g=(q-vec2(side*open*.13*exp(-d*3.2),0.))*vec2(4.7,3.7)+seed, n=floor(g), f=fract(g), near=vec2(0.), to=vec2(0.); float best=9.;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 c=vec2(i,j), v=c+.08+.84*hash2(n+c)-f; float l=dot(v,v); if(l<best){best=l;near=c;to=v;} }
    float rim=9.; vec2 face=vec2(0.); for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 c=near+vec2(i,j), v=c+.08+.84*hash2(n+c)-f; if(dot(to-v,to-v)>1e-5){ vec2 m=normalize(v-to); float l=dot(.5*(to+v),m); if(l<rim){rim=l;face=m;} } }
    vec2 id=n+near; float luck=hash(id+1.7), loose=smoothstep(wide,0.,away((g+to-seed)/vec2(4.7,3.7))-.07*luck), gap=loose*loose*.72+loose*.05, e=rim-gap;
    float soft=6.2/radius*1.2; vec3 deep=beyond(q);
    col=deep*smoothstep(soft,-soft,e)*smoothstep(0.,.05,loose);
    if(e>0.){
      // A shard: black glass, catching the galaxy as it tips.
      float tip=.5+.5*sin(luck*40.+open*5.+t*1.3); vec2 bent=q*.75+(hash2(id)-.5)*.5;
      float lit=pow(max(dot(face,normalize(vec2(-.6,-.8))),0.),1.6), sheen=pow(max(0.,1.-abs(dot(f+near,vec2(.8,-.6))+luck*2.-1.+open*.5)*2.2),3.);
      col+=(beyond(bent)*(.1+.3*tip*tip)+vec3(.5,.6,.85)*sheen*.13)*loose;
      col+=(vec3(1.,.93,.95)*exp(-e*60.)*(.1+1.5*lit)+vec3(1.,.16,.34)*exp(-e*15.)*(.08+.5*lit)+vec3(.45,.6,1.)*exp(-abs(e-.06)*60.)*.3*lit)*smoothstep(0.,.35,loose);
    }
    col+=vec3(1.,.1,.27)*exp(-d*6.)*open*.06;
  }
  if(spark>.004){ float d=away(q); col+=(vec3(1.,.95,.97)*.0045/(d+.0045)+vec3(1.,.16,.36)*.03/(d+.05))*spark*smoothstep(.75,0.,d); }
  if(gather>.004){ float l=x*x; col+=(vec3(1.,.96,.97)*.0016/(l+.0012)+vec3(1.,.2,.4)*.012/(l+.03))*gather; }
  o=vec4((1.-exp(-col*1.35))*seen*smoothstep(1.,.93,x),0.);
}`;
