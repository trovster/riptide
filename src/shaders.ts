// Shading in display-referred RGB with headroom for the bloom extraction pass.
export const vertex = `
varying vec3 pos, N;
varying vec2 st;
void main(){
  pos=(modelMatrix*vec4(position,1.)).xyz;
  N=mat3(modelMatrix)*normal;
  st=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}`
const shared = `
varying vec3 pos, N;
varying vec2 st;
uniform sampler2D coast, waves, depths;
uniform mat4 sunVP;
uniform vec3 tint, sun;
uniform float clock, radius, mirror, quality, rush, striped, blackout, lanes;
uniform vec2 passages[4];
// Evaluate light along the flume so daylight at each mouth is visible
// before the camera gets there. 1 is unlit, 2–4 are the neon sections.
float passage(float s){
  if(blackout<.5)return 0.;
  for(int i=0;i<4;i++)if(s>=passages[i].x && s<passages[i].y)return float(i+1);
  return 0.;
}
vec3 panels(float i){return mix(vec3(.015,.39,.99),vec3(1.,.795,.015),mod(i,2.));}
float sat(float v){return clamp(v,0.,1.);}
float sq(float v){return v*v;}
float glint(vec3 r,float p){return pow(max(dot(r,sun),0.),p);}
vec3 panorama(vec3 d){
  vec2 uv=vec2(.51+atan(d.x,-d.z)*.39,.5+asin(clamp(d.y,-1.,1.))*1.17);
  // Project the lower hemisphere onto a moving lagoon plane.
  vec3 col=texture2D(coast,uv).rgb;
  vec2 sea=(cameraPosition.xz+d.xz*(cameraPosition.y+3.)/max(-d.y,.1))*.008;
  vec4 chop=texture2D(waves,sea+clock*.012);
  vec4 reefNoise=texture2D(waves,sea*.41+chop.bg*.08);
  vec4 glitter=texture2D(waves,sea*3.6+clock*.022);
  vec3 reef=mix(vec3(.015,.42,.58),vec3(.04,.88,.81),reefNoise.b);
  reef+=.16*(chop.b-.5)+.10*(glitter.b-.5)+.085*glitter.a+.19*smoothstep(.7,.96,glitter.g);
  col=mix(reef,col,smoothstep(-.395,-.155,d.y));
  col=mix(col,vec3(.06,.44,.85),smoothstep(.93,1.27,uv.y));
  
  return col+vec3(1.,.84,.6)*(.3*glint(d,14.)+1.35*glint(d,430.));
}
float visibility(vec3 p) {
  vec3 q=(sunVP*vec4(p,1.)).xyz*.5+.5;
  if(any(greaterThan(abs(q.xy-.5),vec2(.5))))return 1.;
  float light=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    light+=smoothstep(q.z-.0016,q.z-.0003,texture2D(depths,q.xy+vec2(i,j)*.00044).r);
  }
  return light/9.;
}
vec3 mist(vec3 c,vec3 dir){
  float dist=length(pos-cameraPosition);
  float rays=0.;
  if(quality>.5 && mirror<.5){
    vec3 a=(sunVP*vec4(cameraPosition,1.)).xyz*.5+.5;
    vec3 b=(sunVP*vec4(pos,1.)).xyz*.5+.5;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    for(int i=0;i<8;i++){
      vec3 p=mix(a,b,(float(i)+jitter)/8.);
      rays+=step(p.z,texture2D(depths,p.xy).r)*.125;
    }
  }
  float haze=1.-exp(-dist*.007);
  return mix(c,vec3(.58,.84,.94),haze)+vec3(1.,.93,.73)*rays*(.06+glint(dir,7.)*.75)*min(dist*.13,1.);
}
float caustic(vec2 uv){
  vec4 w=texture2D(waves,uv*.74+clock*.045);
  vec4 v=texture2D(waves,uv+w.bg*.072-vec2(0.,clock*.108));
  return v.a*(.27+w.b)+w.a*v.a*.55;
}
`
export const sky =
  shared +
  `
void main(){
  vec3 d=normalize(pos-cameraPosition);
  gl_FragColor=vec4(panorama(d),1.);
}`

const flowVertex =
  'attribute float flowAngle; varying float slosh;\n' + vertex.replace('st=uv;', 'st=uv; slosh=flowAngle;')
export const shellVertex =
  'attribute float enclosed; varying float roof;\n' + flowVertex.replace('st=uv;', 'st=uv; roof=enclosed;')

export const plastic =
  shared +
  `
varying float roof, slosh;
void main(){
  vec3 d=normalize(pos-cameraPosition), n=normalize(N);
  if(dot(n,d)>0.)n=-n;
  float a=acos(cos(st.x)), s=st.y;
  float upper=1.-smoothstep(-.3,.65,cos(st.x));
  float lip=smoothstep(1.26,1.43,a)*(1.-roof);
  float edge=abs(fract(s/2.5+.5)-.5)*2.5;
  float joint=1.-smoothstep(.003,.007+fwidth(s)*.4,edge);
  float inner=1.-smoothstep(0.,.07,edge);
  float wet=1.-smoothstep(.68,1.26,a);
  vec4 micro=texture2D(waves,vec2(st.x*1.4,s*.33- clock*.26));
  n=normalize(n+vec3(micro.rg-.5,micro.b-.5)*(.009+wet*.055));
  vec3 ref=reflect(d,n);
  float f=pow(1.-sat(-dot(n,d)),3.7);
  float light=visibility(pos+.046*n);
  float hemi=.5+.5*n.y;
  float diff=sat(dot(sun,n));
  // Beer-like extinction in coloured resin, with wrapped backlighting.
  float scatter=pow(sat(.55-.45*dot(n,sun)),2.)*(.25+.4*upper);
  float ao=(1.-inner*.35)*(.7+.3*smoothstep(.58,1.13,a));
  vec3 pigment=striped>.5?panels(floor((s+2.5)/5.)):tint;
  if(striped>.5) scatter=0.;
  float stripe=1.-smoothstep(.024,.03,abs(a-1.245));
  stripe+=1.-smoothstep(.006,.011,abs(a-1.181));
  pigment=mix(pigment,vec3(.98,1.,1.),max(stripe*.82,lip));
  vec3 c=pigment*(vec3(.21,.33,.43)+hemi*.17+light*diff*.63+scatter*.82)*ao;
  if(striped>.5 || lanes>.5)c=pigment*(.62+.19*hemi+.36*light*diff)*ao;
  c+=vec3(.09,.62,.9)*.12*hemi;
  c+=vec3(.05,.21,.26)*scatter;
  float transmission=roof*(.05+.22*upper)*(.3+.7*sat(dot(d,-n)));
  c=mix(c,panorama(refract(d,n,.87))*sqrt(tint+vec3(.29)),transmission);
  c+=caustic(vec2(st.x*.58,s*.32))*vec3(.55,.94,1.)*(.07+.34*wet)*(.2+light*.8);
  c*=1.-joint*.64;
  c*=mix(vec3(.9,1.,.98),vec3(.3,.6,.57)+.21*upper,roof);
  c+=.17*(1.-smoothstep(0.,.009,abs(edge-.016)));
  vec3 env=panorama(ref);
  c=mix(c,env,(.06+.46*f+.09*wet)*(.36+light*.64));
  c+=vec3(.71,.94,1.)*f*.24;
  c+=vec3(1.,.95,.83)*(glint(ref,1100.)*3.+glint(ref,62.)*.42)*(.06+light);
  // Moving sheets of water lap up the curved walls, with a thin
  // specular meniscus, a lace of foam and isolated wet specks above it.
  if(a<1.41){
    float rise=sign(sin(st.x))*slosh;
    float outer=sat(rise*2.3);
    vec2 q=vec2(a*1.53,s*.32-clock*.77+sign(st.x)*.23);
    vec4 rip=texture2D(waves,q);
    vec4 foam=texture2D(waves,q*vec2(2.8,1.46)+rip.bg*.13-clock*.15);
    float height=.765+rise+.17*rush+.044*outer+.25*(rip.b-.5)+.105*(foam.b-.5)
        +.042*sin(5.2*s-clock*12.+st.x);
    float h=min(height,1.39)-a;
    float film=smoothstep(-.018,.015,h)*(1.-lanes*.45);
    float line=exp(-abs(h)*80.);
    vec3 sheet=mix(c,vec3(.01,.58,.74),.37)+.15*(rip.r-.5)+.13*(foam.g-.45);
    sheet+=vec3(.6,.9,1.)*(.21*rip.a+.39*foam.a+.68*pow(max(0.,rip.g),6.));
    float spume=smoothstep(.43,.89,foam.b*.66+rip.b*.34+.15*foam.a+.13*outer);
    sheet=mix(sheet,vec3(.83,.96,1.)*(.8+.25*light),spume);
    c=mix(c,sheet,film)+vec3(.57,.87,1.)*line*.55;
    c+=smoothstep(.77,.95,foam.g)*smoothstep(-.21,0.,h)*.67;
  }
  float zone=passage(s);
  if(zone>0.){
    // Glossy midnight resin. Keep only a faint blue edge on the water
    // in the first passage, then use rings, rails and intertwined helices.
    vec3 paint=vec3(.009,.016,.042)+c*vec3(.012,.044,.095)*wet;
    if(zone>1.){
      float phase=s/2.85;
      vec3 neon=vec3(.015,.84,1.);
      if(zone<2.5){
        float index=mod(floor(phase+.5),3.);
        if(index>.5)neon=index>1.5?vec3(1.,.66,.02):vec3(1.,.018,.36);
      }else if(zone<3.5){
        phase=st.x*1.9098593;
        neon=mix(vec3(.03,.28,1.),vec3(.05,.98,1.),mod(floor(phase+.5),2.));
      }else{
        phase=st.x*.95492966+s*.205;
        neon=mix(vec3(1.,.026,.63),vec3(.34,.075,1.),mod(floor(phase+.5),2.));
      }
      float delta=abs(fract(phase+.5)-.5);
      float aa=min(.11,fwidth(phase)*.5);
      float core=1.-smoothstep(.008-aa,.018+aa,delta);
      paint+=neon*(1.44*core+.53*exp(-delta*22.)+.17*exp(-delta*4.))+.28*core;
      paint+=c*(neon+.09)*(.09+wet*.32);
    }
    vec2 ends=passages[int(zone)-1];
    float daylight=1.-smoothstep(0.,2.,min(s-ends.x,ends.y-s));
    gl_FragColor=vec4(mix(paint,c,daylight*.58),1.);
    return;
  }
  float led=roof*(1.-smoothstep(.052,.071,abs(edge-.145)));
  c+=led*(tint*.65+vec3(.68,.8,.84))+.22*tint*exp(-edge*4.)*roof;
  gl_FragColor=vec4(mist(c,d),1.);
}`
export const waterVertex =
  'uniform float clock, pool, radius, rush; attribute vec3 rightAxis; varying vec3 side;\n' +
  flowVertex.replace(
    '  st=uv;',
    `  st=uv; side=rightAxis;
  float t=uv.y-clock*2.5;
  float h=sin(t*5.+uv.x*12.)*.013+sin(uv.x*17.-t*3.1)*.01;
  float bank=abs(uv.x)/(.66*radius);
  if(pool<.5){
    float outer=clamp(sign(uv.x)*flowAngle*2.3,0.,1.);
    float crest=(.067+.126*rush+.11*outer)*pow(bank,4.);
    h+=crest*(1.+.34*sin(t*3.6+5.*uv.x)+.25*sin(t*8.6-2.*uv.x));
    pos+=rightAxis*sign(uv.x)*crest*.72;
  }
  pos+=N*(h+.009*sin(uv.y*9.-clock*18.));`,
  )
const submerged =
  shared +
  `
vec3 attenuate(vec3 colour,vec3 ray){
  float distanceInWater=length(pos-cameraPosition);
  vec3 transmission=exp(-distanceInWater*vec3(.52,.182,.116));
  vec3 haze=mix(vec3(.008,.24,.42),vec3(.025,.76,.83),smoothstep(-.46,.75,ray.y));
  // Integrate light refracted through the moving surface along the eye ray.
  float shaft=0.;
  vec3 beam=normalize(vec3(sun.x,1.25,sun.z));
  if(quality>.5){
    for(int i=0;i<7;i++){
      vec3 q=cameraPosition+ray*min(9.,distanceInWater)*(float(i)+.5)/7.;
      vec2 source=q.xz-beam.xz*q.y/beam.y;
      shaft+=texture2D(waves,source*.115+clock*.036).a;
    }
  }
  float glow=pow(max(0.,dot(ray,beam)),5.);
  return mix(haze,colour,transmission)+vec3(.52,.93,1.)*(shaft*.023+glow*.32)*min(1.,distanceInWater*.4);
}
`

export const basin =
  submerged +
  `
uniform vec3 poolOrigin;
void main(){
  if(N.y>.5 || cameraPosition.y>.05)discard;
  vec3 local=pos-poolOrigin;
  bool floorTile=N.y<-.5;
  vec2 tile=floorTile?local.xz:vec2(local.x+local.z,local.y);
  vec2 grid=abs(fract(tile*4.)-.5);
  vec2 aa=max(fwidth(tile*4.),vec2(.002));
  vec2 grout=smoothstep(vec2(.477)-aa,vec2(.488)+aa,grid);
  float seam=max(grout.x,grout.y)*(1.-smoothstep(.12,.6,max(aa.x,aa.y)));
  float lane=floorTile?1.-smoothstep(.12,.14,abs(abs(local.x)-3.25)):0.;
  float fleck=texture2D(waves,floor(tile*4.)*.073).b;
  vec3 base=mix(vec3(.38,.79,.87),vec3(.01,.24,.41),lane)*(.85+fleck*.24);
  base=mix(base,vec3(.12,.45,.56),seam*.62);
  vec2 uv=tile*.21+vec2(.05,-.06)*pos.y;
  base+=vec3(.57,.83,.8)*(caustic(uv)+.38*caustic(uv*1.7+.33));
  gl_FragColor=vec4(attenuate(base,normalize(pos-cameraPosition)),1.);
}`

export const water =
  submerged +
  `
uniform sampler2D reflected;
uniform mat4 reflectionVP;
uniform float pool;
varying vec3 side;
varying float slosh;
void main(){
  vec3 dir=normalize(pos-cameraPosition);
  vec2 uv=st;
  float bank=pool>.5?0.:sat(abs(uv.x)/(.626*radius));
  float flow=pool>.5?.23:2.15;
  vec2 q=vec2(uv.x,uv.y-clock*flow);
  vec4 w=texture2D(waves,q*vec2(.68,.28));
  vec4 w2=texture2D(waves,q*vec2(1.42,.68)+vec2(w.b*.07,-clock*.29));
  vec4 w3=texture2D(waves,q*vec2(3.,1.8)+w2.bg*.09+clock*.15);
  vec2 slope=(w.rg-.5)*.6+(w2.rg-.5)*.33+(w3.rg-.5)*.16;
  slope*=vec2(1.,.64)*(.92+bank*bank*1.48);
  vec3 n=normalize(N+side*slope.x+cross(N,side)*slope.y);
  vec3 ref=reflect(dir,n);
  if(pool>.5 && cameraPosition.y<0.){
    // The sky fits inside Snell's window. At grazing angles the ripples
    // reflect light from the pool floor back down instead.
    vec3 transmitted=refract(dir,-n,1.333);
    vec3 floorLight=mix(vec3(.015,.25,.37),vec3(.24,.78,.83),sat(-ref.y));
    floorLight+=vec3(.35,.69,.74)*caustic((uv+ref.xz*1.6)*.32);
    vec3 c=floorLight;
    if(dot(transmitted,transmitted)>.01){
      float fresnel=pow(1.-sat(dot(dir,n)),5.);
      c=mix(panorama(transmitted)*vec3(.67,.94,1.),floorLight,.06+.94*fresnel);
    }
    c+=vec3(.66,1.,1.)*(.19*w3.a+.45*pow(sat(w2.g),8.));
    gl_FragColor=vec4(attenuate(c,dir),1.);
    return;
  }
  float light=visibility(pos+.04*N);
  vec4 proj=reflectionVP*vec4(pos,1.);
  vec2 tc=proj.xy/proj.w*.5+.5+slope*.087;
  vec3 reflection=texture2D(reflected,clamp(tc,.002,.998)).rgb;
  float fresnel=pow(1.-sat(dot(-dir,n)),3.6);
  float caust=caustic(uv*.52+w.bg*.06);
  vec3 c=mix(vec3(.002,.34,.52),vec3(.08,.92,.88),sat(.26+w.b*.64+bank*.14));
  c=mix(c,tint,(.15+.57*lanes)*(1.-pool));
  c+=caust*vec3(.43,.63,.61);
  if(pool>.5){
    vec2 grout=abs(fract(uv*3.+slope*.48)-.5);
    c+=.11*smoothstep(.47,.495,max(grout.x,grout.y));
  }
  c*=vec3(.42,.54,.65)+light*.48;
  c=mix(c,reflection,(.24+.67*fresnel)*(1.-lanes*.54*(1.-pool)));
  c+=vec3(.49,.9,1.)*fresnel*.27;
  c+=(glint(ref,365.)*3.4+glint(ref,37.)*.33)*vec3(1.,.97,.85)*light;
  // Break the foam line up into eddies. Bright flecks catch the open sky
  // and the emissive bands even when the sun is behind the viewer.
  float spark=smoothstep(.69,.96,w3.r*.5+w2.g*.5);
  c+=spark*vec3(.88,1.,1.)*(.47+light*.57+bank*.4);
  c+=vec3(.57,.97,1.)*.35*pow(sat(ref.y*.7+.3),5.);
  float wash=bank+.58*(w.b-.5)+.39*(w2.b-.5)+.21*(w3.b-.5);
  float outer=sat(sign(uv.x)*slosh*2.3);
  wash+=bank*bank*(.12+.14*rush+.24*outer);
  float froth=smoothstep(.77,1.21,wash)*(.61+.36*w3.r);
  float bubbles=smoothstep(.62,.94,wash)*(1.1*w3.a+.82*w2.a+.23*w3.b);
  float streaks=smoothstep(.61,.93,w.b*.35+w2.b*.4+w3.b*.25)*.6;
  float foam=sat(froth+bubbles+streaks);
  c=mix(c,vec3(.83,.97,1.)*(.72+light*.26+w3.r*.29),foam);
  float zone=pool>.5?0.:passage(uv.y);
  if(zone>0.){
    vec2 ends=passages[int(zone)-1];
    float night=smoothstep(0.,2.,min(uv.y-ends.x,ends.y-uv.y));
    vec3 dim=zone<1.5?vec3(.028,.11,.21):vec3(.13,.24,.42);
    c=mix(c,c*dim+reflection*(zone<1.5?.06:.79),night);
  }
  gl_FragColor=vec4(mist(c,dir),1.);
}`
export const solid =
  shared +
  `
uniform vec3 paint;
void main(){
  vec3 d=normalize(pos-cameraPosition), n=normalize(N);
  vec3 r=reflect(d,n);
  float light=visibility(pos+n*.04);
  float f=pow(1.-abs(dot(n,d)),4.);
  vec3 c=paint*(vec3(.43,.55,.65)+n.y*.12+light*sat(dot(n,sun))*.55);
  c+=glint(r,96.)*.59*light+f*.13;
  gl_FragColor=vec4(mist(c,d),1.);
}`

export const funnel =
  shared +
  `
void main(){
  vec3 d=normalize(pos-cameraPosition);
  float a=st.x, r=st.y;
  vec2 uv=vec2(a*2.546479+r*.056, r*.47);
  vec4 w=texture2D(waves,uv-vec2(clock*.73,-clock*.38));
  vec3 n=normalize(N+(w.rgb-.5)*.13);
  float seam=abs(fract(uv.x+.5)-.5);
  vec3 c=panels(floor(uv.x))*(.74+.32*sat(dot(n,sun)));
  c*=.68+.32*smoothstep(0.,.009,seam);
  float wet=1.-smoothstep(9.8,11.6,r);
  c=mix(c,vec3(.015,.69,.89),wet*.21);
  c+=vec3(.33,.77,1.)*caustic(uv)*wet;
  vec3 ref=reflect(d,n);
  c=mix(c,panorama(ref),.08+.24*pow(1.-abs(dot(n,d)),3.));
  c+=glint(ref,155.)*.68;
  float foam=sin(r*3.6+5.*a+clock*2.7+w.b*3.)*.12+w.a*.42+w.g*.51;
  c=mix(c,vec3(.89,1.,1.),smoothstep(.44,.72,foam+.27*(1.-smoothstep(2.,4.,r)))*wet);
  gl_FragColor=vec4(mist(c,d),1.);
}`

export const hatch =
  shared +
  `
void main(){
  vec2 p=pos.xz;
  float r=length(p);
  float a=atan(p.x,p.y);
  vec3 c=mix(vec3(.02,.28,.45),vec3(.055,.64,.77),1.-smoothstep(.2,1.2,r));
  vec2 tile=fract(p*22.)-.5;
  c*=.79+.21*smoothstep(.18,.23,length(tile));
  if(r>radius-.22)c=vec3(.43,.61,.68)+.19*cos(a*2.);
  if(r>radius-.26 && r<radius-.23)c=vec3(.13,1.45,1.55);
  if(abs(r-radius+.14)<.026 && abs(sin(16.*a))<.33)c=vec3(.09,.18,.24);
  if(abs(p.x)<.014)c=vec3(.01,.12,.19);
  gl_FragColor=vec4(c,1.);
}`
