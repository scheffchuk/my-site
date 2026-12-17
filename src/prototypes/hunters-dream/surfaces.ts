import * as T from "three";
import { fieldShader, workshopMoonShader } from "./radiance";
import { projectMoon, sampleSky } from "./moon";
import { passes, skies, type Settings } from "./graphics";

export function lighting() {
  const cascade = () => ({ value: new T.Matrix4() });
  return {
    radiance: { value: null as T.Data3DTexture | null },
    grainMap: { value: null as T.DataTexture | null },
    fine: { value: 1 },
    probeMap: { value: null as T.CubeTexture | null },
    hasProbe: { value: 0 },
    clock: { value: 0 },
    wind: { value: 1 },
    variant: { value: 0 },
    mist: { value: 1 },
    moonPower: { value: 1 },
    heat: { value: 1 },
    specularGain: { value: 0.5 },
    debugPass: { value: 0 },
    cascadeNear: cascade(),
    cascadeFar: cascade(),
    depthNear: { value: null as T.Texture | null },
    depthFar: { value: null as T.Texture | null },
    shadowSize: { value: 0 },
    mipBias: { value: 0 },
    lens: { value: new T.Vector2() },
  };
}
export type Lighting = ReturnType<typeof lighting>;
export function updateLights(
  light: Lighting,
  s: Settings,
  time: number,
  animate: boolean,
) {
  light.clock.value = animate ? time : 0;
  light.fine.value = +s.detail;
  light.wind.value = +animate;
  light.variant.value = skies.indexOf(s.sky);
  light.mist.value = s.fog;
  light.moonPower.value = s.moon;
  light.heat.value = s.lamps;
  light.specularGain.value = s.reflection;
  light.debugPass.value = passes.indexOf(s.pass);
}

const vertex = /* glsl */ `
invariant gl_Position;
uniform float clock,wind;
uniform vec2 lens;
const int kind=SURFACE_KIND;
varying vec3 world,surface;
varying vec4 bake;
varying vec2 coord;
${projectMoon}
#if SURFACE_KIND == 6 || SURFACE_KIND == 8
attribute float swayWeight;
#endif
#ifdef FLOWER_INSTANCED
attribute vec4 instanceBake;
attribute vec2 instanceSlope;
#else
#include <batching_pars_vertex>
#endif
void main(){
 #ifdef FLOWER_INSTANCED
  mat4 basis=modelMatrix*instanceMatrix;
  vec4 p=basis*vec4(position,1.);
  vec3 baseOrigin=(basis*vec4(0.,0.,0.,1.)).xyz;
  p.y+=instanceSlope.x*(p.x-baseOrigin.x)+instanceSlope.y*(p.z-baseOrigin.z);
  bake=instanceBake;
 #else
  #include <batching_vertex>
  mat4 basis=modelMatrix;
  #ifdef USE_BATCHING
   basis=modelMatrix*batchingMatrix;
  #endif
  vec4 p=basis*vec4(position,1.);
  bake=color;
 #endif
 coord=uv;
 surface=normalize(mat3(basis)*normal);
 #if SURFACE_KIND == 6 || SURFACE_KIND == 8
 {
  // Calm night breeze: short spatial waves break up lockstep motion so
  // individual flower heads and leaf tips nod independently while roots and
  // lower stems (swayWeight == 0) stay firmly planted.
  float wave=sin(dot(p.xz,vec2(1.45,.95))+clock*1.05)+.55*sin(dot(p.xz,vec2(-1.1,1.65))+clock*1.45);
  float detail=sin(dot(p.xz,vec2(3.7,-2.9))+p.y*2.6+clock*2.25);
  vec2 bend=wind*swayWeight*(vec2(.011,.006)*wave+vec2(.0045,-.0035)*detail);
  p.xz+=bend;
  p.y-=.35*dot(bend,bend);
 }
 #endif
 world=p.xyz;
 #if SURFACE_KIND == 2
  gl_Position=projectMoon(p,uv,lens);
 #elif SURFACE_KIND == 3
  // Cull the 6 disconnected overhead rectangular cloud cards (Y >= 689 m)
  // whose unfeathered U edges and inter-card gaps read as rectangles overhead,
  // keeping all 4 seamless 360-degree horizon cloud rings (Y <= 663 m).
  gl_Position=p.y>675.?vec4(0.,0.,2.,1.):projectionMatrix*viewMatrix*p;
 #else
  gl_Position=projectionMatrix*viewMatrix*p;
 #endif
}`;

// MeshDepthMaterial uses a different order of matrix multiplications. Reusing
// the exact surface shader (including Three's draw-ID lookup for BatchedMesh)
// keeps depth invariant through projection jitter and quantized transforms.
export function opaqueDepthMaterial() {
  return new T.ShaderMaterial({
    name: "Opaque camera depth",
    vertexShader: vertex,
    vertexColors: true,
    defines: { SURFACE_KIND: 0 },
    fragmentShader: "void main(){ gl_FragColor=vec4(0.); }",
    side: T.DoubleSide,
    colorWrite: false,
  });
}

const fragment = /* glsl */ `
${fieldShader}
${workshopMoonShader}
uniform samplerCube probeMap;
uniform sampler2D grainMap,finishMap;
uniform float finishMean,heightScale;
uniform float fine;
uniform vec2 grainScale;
uniform float hasProbe;
uniform sampler2D albedo, relief;
uniform highp sampler2DShadow depthNear,depthFar;
uniform mat4 cascadeNear,cascadeFar;
uniform float cutout,clock,moonPower,mist,heat,specularGain,shadowSize,mipBias;
const int kind=SURFACE_KIND;
uniform int variant,debugPass,emission;
uniform vec3 finish;
varying vec3 world,surface;
varying vec4 bake;
varying vec2 coord;
${sampleSky}
float moonShadow(vec3 n){
 if(shadowSize<1.)return bake.g;
 vec4 w=vec4(world+n*.045,1.);
 vec3 a=(cascadeNear*w).xyz*.5+.5;
 vec3 b=(cascadeFar*w).xyz*.5+.5;
 float edge=max(abs(a.x-.5),abs(a.y-.5));
 float fade=smoothstep(.42,.497,edge);
 if(max(abs(b.x-.5),abs(b.y-.5))>.495)return bake.g;
 // Hardware PCF interpolates four comparisons. Sample both cascades
 // only in the transition zone, keeping the distant edge continuous.
 a.z-=.00036;b.z-=.00036;
 float s=0.;
 if(fade<1.)s+=(1.-fade)*texture(depthNear,a);
 if(fade>0.)s+=fade*texture(depthFar,b);
 return mix(bake.g,s,.82);
}
// The same cotangent frame orients the recovered height, normal and grain.
mat3 frameAt(vec3 n,vec2 uv){
 vec3 dp=dFdx(world),dq=dFdy(world);
 vec2 s=dFdx(uv),t=dFdy(uv);
 vec3 a=cross(dq,n),b=cross(n,dp);
 vec3 x=a*s.x+b*t.x,y=a*s.y+b*t.y;
 float scale=inversesqrt(max(1.e-14,max(dot(x,x),dot(y,y))));
 return mat3(x*scale,y*scale,n);
}
vec2 displace(vec2 uv,mat3 frame,vec3 eye,float distanceToEye){
 vec3 local=eye*frame;
 float amount=heightScale*(1.-smoothstep(3.,10.,distanceToEye))*smoothstep(.055,.32,local.z);
 vec2 viewShift=local.xy*(amount/max(.23,local.z));
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 if(amount<=0.)return uv;
 // Bracket the first crossing. Reuse the original UV derivatives throughout
 // so neither the coarse steps nor the bisections change the mip level.
 int steps=shadowSize>0.?6:5;
 float dz=1./float(steps);
 vec2 p=uv+viewShift*.46;
 float above=1.,diff=0.,layer=1.;
 for(int i=1;i<=6;i++){
   p-=viewShift*dz;
   layer=1.-float(i)*dz;
   diff=layer-textureGrad(finishMap,p,dx,dy).g;
   if(diff<=0.||i==steps)break;
   above=diff;
 }
 if(shadowSize>0.){
   for(int i=0;i<2;i++){
     dz*=.5;
     vec2 mid=p+viewShift*dz;
     float delta=layer+dz-textureGrad(finishMap,mid,dx,dy).g;
     if(delta>0.)above=delta;
     else{p=mid;layer+=dz;diff=delta;}
   }
 }
 return p+viewShift*dz*clamp(-diff/max(above-diff,.0001),0.,1.);
}
float parallaxShadow(vec2 uv,float h0,mat3 frame,vec3 lightDir,float distanceToEye){
  vec3 localL=lightDir*frame;
  float fade=(1.-smoothstep(3.5,10.,distanceToEye))*smoothstep(.08,.36,localL.z);
  if(fade<=.01)return 1.;
  vec2 stepUv=localL.xy*(heightScale*.36/max(.28,localL.z))/3.;
  float occ=0.;
  for(int i=1;i<=3;i++){
    float fi=float(i);
    float sampleH=texture2D(finishMap,uv+stepUv*fi).g;
    float rise=sampleH-h0-fi*.085;
    occ=max(occ,rise*(1.45-fi*.25));
  }
  return 1.-clamp(occ*2.1*fade,0.,.52);
}
vec3 bump(mat3 frame,vec2 uv,vec2 pores){
 vec2 encoded=texture2D(relief,uv,mipBias).rg;
 // The extracted BC1 red/green channels were saved through an sRGB transform.
 // Blue contains masks on some objects. Rebuild the positive hemisphere.
 #ifdef SRGB_SLOPES
  encoded=encoded*(encoded*(.305306*encoded+.682171)+.012523);
 #endif
 vec2 slope=encoded*2.-1.;
 #ifdef FLIP_GREEN
  slope.y=-slope.y;
 #endif
 float z=sqrt(max(.18,1.-dot(slope,slope)));
 slope=slope*finish.z+pores;
 return normalize(frame*vec3(slope,z));
}
#ifdef TREE_BARK
vec3 barkWeights(vec3 gn){
  vec3 w=pow(abs(gn),vec3(4.));
  return w/max(w.x+w.y+w.z,1.e-5);
}
vec3 barkNormal(vec3 gn,vec3 w,vec2 uvX,vec2 uvY,vec2 uvZ,float strength){
  vec2 sX=(texture2D(relief,uvX,mipBias).rg*2.-1.)*strength;
  vec2 sY=(texture2D(relief,uvY,mipBias).rg*2.-1.)*strength;
  vec2 sZ=(texture2D(relief,uvZ,mipBias).rg*2.-1.)*strength;
  vec3 nX=vec3(gn.x,gn.y+sX.y,gn.z+sX.x);
  vec3 nY=vec3(gn.x+sY.x,gn.y,gn.z+sY.y);
  vec3 nZ=vec3(gn.x+sZ.x,gn.y+sZ.y,gn.z);
  return normalize(nX*w.x+nY*w.y+nZ*w.z);
}
#endif
void main(){
 vec2 uv=coord;
 if(kind==3)uv.x+=clock*.00078;
 vec3 v=cameraPosition-world;
 float d=length(v);v/=max(.001,d);
 vec3 geometric=normalize(surface);
 if(dot(geometric,v)<0.)geometric=-geometric;
 #ifdef TREE_BARK
  vec3 barkW=barkWeights(geometric);
  vec2 barkUvX=vec2(world.z*.72,world.y*.56);
  vec2 barkUvY=world.xz*.65;
  vec2 barkUvZ=vec2(world.x*.72,world.y*.56);
  vec4 texel=texture2D(albedo,barkUvX,mipBias)*barkW.x+texture2D(albedo,barkUvY,mipBias)*barkW.y+texture2D(albedo,barkUvZ,mipBias)*barkW.z;
 #else
  #ifdef RELIEF
   mat3 frame=frameAt(geometric,coord);
   if(fine>.5 && heightScale>0. && debugPass==0)uv=displace(coord,frame,v,d);
  #endif
  #if SURFACE_KIND >= 1 && SURFACE_KIND <= 5
   vec4 texel=sampleSky(uv);
  #else
   vec4 texel=texture2D(albedo,uv,mipBias);
  #endif
 #endif
 #ifdef CUTOUT
  if(texel.a<cutout)discard;
 #endif
 vec3 c=texel.rgb;
 vec3 ice=vec3(.52,.76,1.14);
 vec3 night=vec3(.067,.108,.168);
 vec3 warm=vec3(1.,.43,.14);
 if(variant==1){ice=vec3(1.25,.32,.22);night=vec3(.19,.044,.05);}
 if(variant==2){ice=vec3(1.38,1.01,.59);night=vec3(.51,.36,.265);}
 float alpha=1.;
 if(kind>0 && kind<=5){
  vec3 skyDir=-v;
  if(kind==1){
   c=c*.56*ice+night*(variant==2?.7:.018);
   // Smooth out the pinched zenith pole of the panoramic Skybox UV sphere and
   // layer subtle, pole-free wind-sheared night clouds overhead.
   float zenith=smoothstep(.46,.84,skyDir.y);
   vec3 zenithSky=variant==1
     ?night*.46+ice*.022
     :variant==2
       ?night*.78+ice*.08
       :night*.34+ice*.018;
   c=mix(c,zenithSky,zenith);
   float cloudMask=smoothstep(.36,.70,skyDir.y);
   if(cloudMask>.001){
     vec2 cp=skyDir.xz/(skyDir.y+.38);
     // Gently shear along the horizon wind axis to match Bloodborne's sweeping sky.
     vec2 windUv=vec2(cp.x*.72+cp.y*.28,-cp.x*.28+cp.y*.72)*vec2(1.15,2.15);
     vec2 drift=vec2(clock*.009,-clock*.0035);
     // The gloss channel already contains several seamless noise scales.
     // Two drifting patches match the broad cover and finer crosswind wisps.
     float base=.05+.92*textureLod(grainMap,(windUv+drift)*.085+vec2(.883,.367),2.).a;
     vec2 shear=windUv*1.85-drift*.6+vec2(base*.45,-base*.25);
     float detail=.09+.88*textureLod(grainMap,shear*.135+vec2(.906,.297),2.).a;
     float cover=smoothstep(.36,.78,base*.62+detail*.38);
     vec3 moonDir=normalize(vec3(-.10,.52,-1.));
     float moonSide=pow(max(0.,dot(skyDir,moonDir)),2.6);
     vec3 cloudDark=zenithSky*.55;
     vec3 cloudEdge=mix(night*.58+ice*.065,ice*.18+night*.32,moonSide*.75+.25);
     vec3 cloudCol=mix(cloudEdge,cloudDark,smoothstep(.44,.82,base));
     c=mix(c,cloudCol,cover*cloudMask*.65);
   }
  }
  if(kind==2){
   // Preserve crisp lunar maria contrast and micro-crater relief without blowing
   // out highlights under tone mapping and bloom.
   vec3 tint=variant==1?vec3(1.32,.11,.038):variant==2?vec3(1.48,.96,.42):vec3(1.06,1.,.89);
   c=pow(max(c,vec3(0.)),vec3(.95))*1.04*tint;
   alpha=texel.a;
  }
  if(kind==3){
   // Feather out the cylindrical Clouds dome well above the horizon before its pinched zenith cap.
   float capFade=1.-smoothstep(.42,.68,skyDir.y);
   c=mix(c,vec3(dot(c,vec3(.28,.58,.14))),.51)*.44*ice+night*.14;
   alpha=texel.a*.82*capFade;
   if(alpha<.002)discard;
  }
  if(kind==4)c=mix(c*.33,night,.57);
  if(kind==5)c=mix(c*.19*ice,night,clamp(.12+mist*(.38+.006*(40.-world.y)),.06,.97));
 }else{
  vec3 n=geometric;
  vec4 grain=vec4(0.);
  #ifdef TREE_BARK
   n=barkNormal(geometric,barkW,barkUvX,barkUvY,barkUvZ,finish.z);
  #elif defined(RELIEF)
   if(fine>.5 && grainScale.x>0. && d<15.){
     // Surface-aware micro-detail: stretch grain softly along timber/bark fibers
     // while keeping isotropic mineral grit on stone, cobbles, and masonry.
     float woodLike=smoothstep(.64,.82,finish.x)*(1.-smoothstep(.05,.22,finish.y));
     vec2 gScale=grainScale*mix(vec2(1.,1.),vec2(.75,1.85),woodLike);
     grain=(texture2D(grainMap,uv*gScale)-.5)*(1.-smoothstep(3.,15.,d));
   }
   n=bump(frame,uv,grain.xy*.48);
  #endif
  vec3 l=normalize(vec3(-.10,.52,-1.));
  float nl=max(dot(n,l),0.);
  float winMoon=0.;
  if(debugPass==4 || (debugPass==0 && nl>0. && moonPower>0.))
    winMoon=workshopMoon(world);
  float shade=max(moonShadow(geometric),winMoon*.92);
  float mask=0.;
  if(fine>.5 && finishMean>=0.){
    vec2 finishData=texture2D(finishMap,uv).rg;
    #if defined(RELIEF) && !defined(TREE_BARK)
     if(heightScale>0. && shade>.02 && d<10. && debugPass==0){
       shade*=parallaxShadow(uv,finishData.g,frame,l,d);
     }
    #endif
    mask=(finishData.r-finishMean)*3.;
    if(heightScale>0.) mask+=.55*(finishData.g-.56);
    mask=clamp(mask,-.8,.75);
  }
  float ao=bake.r*(1.+min(0.,mask)*.34);
  if(debugPass>0){
    gl_FragColor=vec4(debugPass==1?c:debugPass==2?n*.5+.5:debugPass==3?vec3(ao):vec3(shade),1.);
    #include <colorspace_fragment>
    return;
  }
  bool plant=kind==6||kind==8;
  float nv=max(dot(n,v),.001);
  float gray=dot(c,vec3(.26,.62,.12));
  // World-space macro breakup de-tiles long stone walls, stairs, and cobbles
  // using two incommensurate octaves of the shared grain texture.
  float macroVal=0., macroWet=0.;
  vec3 macroTint=vec3(1.);
  if(kind==0 && fine>.5){
    vec2 wp=abs(geometric.y)>.6?world.xz:vec2(world.x+world.z,world.y);
    float m1=texture2D(grainMap,wp*.085).z-.5;
    vec2 wp2=vec2(wp.x*.8-wp.y*.6,wp.x*.6+wp.y*.8);
    float m2=texture2D(grainMap,wp2*.21+vec2(.37,.61)).w-.5;
    float fade=1.-smoothstep(28.,68.,d);
    macroVal=(m1*.16+m2*.11)*fade;
    macroWet=(m1*.22-m2*.14)*fade;
    macroTint=mix(vec3(.96,1.,.96),vec3(1.03,.99,.95),clamp(.5+m2*1.4,0.,1.));
  }
  // Break up the gloss across damp flagstones while keeping mortar dark.
  float wet=clamp(finish.y*(.32+.68*smoothstep(.12,.84,geometric.y))+macroWet*.35*step(.05,finish.y+.15),0.,1.);
  float rough=clamp(finish.x+.1*(gray-.2)-wet*.25-grain.w*.23-mask*.28-macroWet*.18,.24,.97);
  float metal=kind==9?.7:0.;
  float cavity=smoothstep(.006,.085,gray);
  c=mix(vec3(gray),c,plant?.78:.66)*macroTint*(1.-.14*wet)*(1.+.52*grain.z+.27*mask+macroVal);
  #ifdef TREE_BARK
   // Subtle damp gothic moss/lichen patina on upward-facing gnarled branches.
   float barkMoss=smoothstep(.35,.82,n.y)*clamp(.5+macroVal*3.,0.,1.)*.22;
   c=mix(c,c*vec3(.78,.94,.72),barkMoss);
  #endif
  vec3 h=normalize(l+v);
  float nh=max(dot(n,h),0.);
  float a2=pow(rough,4.);
  // Broaden subpixel highlights as the normal varies across a screen pixel.
  vec3 nx=dFdx(n),ny=dFdy(n);
  a2+=min(.085,.055*(dot(nx,nx)+dot(ny,ny)));
  float q=nh*nh*(a2-1.)+1.;
  float D=a2/(3.141593*q*q);
  float k=(rough+1.)*(rough+1.)*.125;
  float G=1./(4.*mix(nv,1.,k)*mix(nl,1.,k));
  vec3 f0=mix(vec3(.036),c,metal);
  vec3 F=f0+(1.-f0)*pow(1.-max(0.,dot(v,h)),5.);
  float gloss=specularGain*(.34+.66*cavity)*(1.+mask*.8);
  vec3 direct=((1.-F)*(1.-metal)*c+min(vec3(1.4),D*G*F)*gloss)*nl;
  if(plant)direct+=c*(.48*max(0.,-dot(n,l))+.32*pow(max(0.,dot(-v,l)),5.));
  vec3 bounce=(.117+.43*bake.a+.075*n.y)*mix(vec3(.62,.76,1.),ice,.45);
  float interior=smoothstep(7.8,10.,-world.z)*(1.-smoothstep(26.,29.,-world.z))*(1.-smoothstep(3.5,5.,abs(world.x-1.3)))*smoothstep(41.,43.5,world.y);
  bounce*=mix(1.,.58,interior);
  if(variant==2)bounce+=vec3(.32,.22,.16)*(1.-.9*interior);
  float pulse=.97+.045*sin(clock*7.+world.x)+.025*sin(clock*13.15+world.z*2.);
  // Magnitude stores attenuated power. The direction drives both diffuse
  // wrap and a view-dependent reflection, even on a large, flat polygon.
  vec4 field=lightAt(world+.16*geometric);
  vec3 local=field.gba;
  float m=length(local);
  vec3 lamp=warm*c*(.51*bake.b*heat);
  if(m>.0001){
    vec3 toward=local/m;
    float power=min(6.,1.45*m/max(.08,1.-m))*heat*pulse;
    float face=max(dot(toward,n),0.);
    float glint=pow(max(dot(n,normalize(toward+v)),0.),mix(96.,7.,rough*rough));
    lamp+=warm*power*(c*(.18+1.2*face)+gloss*glint*(1.1-rough)*.54);
  }
  // Workshop fireplace hearth firelight (centered inside the right-wall firebox).
  if(interior>.01 && heat>.01){
    vec3 hPos=vec3(4.56,44.18,-18.38);
    vec3 hVec=hPos-world;
    float hDist=length(hVec);
    if(hDist<9.5){
      vec3 hDir=hVec/max(.001,hDist);
      float hPulse=.87+.11*sin(clock*6.3)+.065*sin(clock*11.7+1.4)+.045*cos(clock*17.9);
      float hAtten=(1.-smoothstep(2.2,9.5,hDist))/(1.+.46*hDist*hDist);
      float hFace=max(dot(hDir,n),0.);
      float hWrap=.16+.84*hFace;
      float hGlint=pow(max(dot(n,normalize(hDir+v)),0.),mix(64.,8.,rough*rough));
      vec3 hearthColor=vec3(1.22,.39,.085);
      lamp+=hearthColor*(4.4*hAtten*hPulse*heat*interior)*(c*hWrap+gloss*hGlint*(1.1-rough)*.45);
    }
  }
  vec3 r=reflect(-v,n);
  vec3 reflected=mix(night*.12,ice*.28,smoothstep(-.32,.58,r.y))*(.2+.8*bake.a);
  if(hasProbe>.5 && (wet>.05||metal>.1)){
    vec3 env=min(textureLod(probeMap,r,rough*6.).rgb,vec3(3.5));
    reflected=mix(reflected,env,.81);
  }
  vec3 indirect=c*bounce+reflected*(f0+(.56-f0)*pow(1.-nv,5.))*(1.-rough)*gloss;
  vec3 result=indirect*ao*ao+lamp*mix(.32,1.,ao);
  result+=ice*direct*shade*moonPower*(variant==2?2.2:1.8)*ao;
  // Subtle moonlit Fresnel rim separates dark gothic silhouettes from the night sky.
  float rimAmt=pow(1.-nv,4.)*shade*moonPower*ao*(1.-interior*.75)*(plant?.45:1.);
  float rimAlign=smoothstep(-.25,.75,dot(n,l));
  result+=ice*(.065+.085*wet)*rimAmt*(.35+.65*rimAlign)*mix(vec3(1.),c,.45);
  if(winMoon>.001)result+=ice*c*winMoon*moonPower*.38*ao;
  if(kind==6){
    float petal=step(uv.x,.26)*step(uv.y,.31);
    float centre=petal*smoothstep(.13,.30,uv.y);
    float transmission=(.14+.35*max(0.,dot(-v,l)))*shade*moonPower;
    result+=c*gray*ao*(.43+petal*transmission);
    result+=centre*c*vec3(.18,.093,.019)*ao;
  }
  #if SURFACE_KIND == 7
  if(emission==7)result+=texel.rgb*warm*(1.5*heat)*pulse;
  if(emission==10)result+=texel.rgb*warm*(.24+2.8*smoothstep(.07,.44,gray))*pulse*heat;
  if(emission==11){
    // Workshop clerestory & fanlight window glass — glows from both inside and outside.
    bool camIn=cameraPosition.x>-4.2 && cameraPosition.x<6.4 && cameraPosition.z<-8.6 && cameraPosition.z>-29.6 && cameraPosition.y>42.5 && cameraPosition.y<51.5;
    vec3 paneGlow=mix(vec3(.78,.89,1.),ice,.58);
    if(variant==1)paneGlow=mix(vec3(1.3,.32,.22),ice,.5);
    if(variant==2)paneGlow=mix(vec3(1.45,1.08,.68),ice,.5);
    float paneMask=.44+.56*smoothstep(.05,.48,gray);
    float facing=.65+.35*nv;
    if(camIn){
      result=paneGlow*paneMask*(2.65*moonPower+.32)*facing;
    }else{
      // Outside view: luminous moonlit sky sheen + subtle warm interior hint.
      result=result*.28+(paneGlow*(1.75*moonPower+.24)+warm*(.30*heat))*paneMask*facing;
    }
  }
  if(emission==12){
    // Burning wood & glowing coals inside the Workshop fireplace iron brazier.
    float coals=smoothstep(.04,.42,gray);
    float flicker=.82+.18*sin(clock*5.4+world.z*9.2)+.12*cos(clock*10.8+world.x*13.0);
    vec3 ember=mix(vec3(1.2,.16,.012),vec3(3.6,1.35,.22),coals);
    result+=ember*(.65+1.45*coals)*flicker*heat;
  }
  if(emission==13){
    // Exterior Workshop windows (mat_239: doorway fanlights, side windows, roof tower lancets).
    vec3 paneGlow=mix(vec3(.72,.86,1.),ice,.55);
    if(variant==1)paneGlow=mix(vec3(1.15,.26,.18),ice,.5);
    if(variant==2)paneGlow=mix(vec3(1.35,.98,.58),ice,.5);
    float paneMask=.28+.72*smoothstep(.03,.38,gray);
    float lower=1.-smoothstep(49.2,52.5,world.y);
    float facing=.55+.45*nv;
    vec3 tint=paneGlow*(.58*moonPower+.14)+warm*(.26*heat*lower);
    result=result*.45+tint*paneMask*facing;
  }
  #endif
  float veil=1.-exp(-.00014*pow(max(0.,d-4.),1.84));
  float bank=0.;
  if(mist>.01 && d>4. && world.y<41.){
    float layer=1.-smoothstep(31.,41.,world.y);
    float wisps=textureLod(grainMap,(world.xz+vec2(clock*.2,0.))*.013,4.).a;
    bank=layer*.22*smoothstep(4.,24.,d)*clamp(2.*wisps-.5,0.,1.);
  }
  c=mix(result,night,clamp((veil+bank)*mist*(1.-interior),0.,.94));
 }
 gl_FragColor=vec4(c,alpha);
 #include <colorspace_fragment>
}`;

export function enhanced(source: T.ShaderMaterial, light: Lighting) {
  const name = source.name;
  let kind = source.uniforms.kind.value as number;
  if (!kind) {
    if (name === "mat_172.001") kind = 11;
    else if (name === "mat_54.001") kind = 12;
    else if (name === "mat_239") kind = 13;
    else if (/Metal|Iron|Chain/.test(name)) kind = 9;
    else if (/Bushes|Leaves|Plant|Sticks/.test(name)) kind = 8;
    else if (/Lamp|Candle Wax/.test(name)) kind = 10;
  }
  const treeBark =
    /^(Medium Tree (Bottom|Top)|Tree (Small|Thin|Branches|Branch \(Solo\))|Large Tree)$/.test(
      name,
    );
  const finish =
    kind === 9
      ? [0.37, 0.32, 1]
      : treeBark
        ? [0.8, 0.08, 1.15]
        : /Stone Path|Stairs House|Stone Patch|Island Muddy/.test(name)
          ? [0.66, 0.86, 0.92]
          : /Rock|Brick|Tombstone|Stone Wall/.test(name)
            ? [0.71, 0.4, 1.0]
            : /Door|Flooring|Wood|Bark|Tree/.test(name)
              ? [0.64, 0.09, 0.96]
              : [0.84, 0, 0.8];
  const clothes = /^Doll Stand (Cloak|Hat|Gloves|Skirt)$/.test(name);
  const linearSlopes = clothes || treeBark || name === "Island Muddy";
  const grainScale = /Flooring|Wood|Door|Tree|Bark/.test(name)
    ? [7, 1.6]
    : /Stone|Rock|Brick|Stairs|Island|Tombstone|Pillers|Statue/.test(name)
      ? [5, 5]
      : kind === 9 || /Carpet|Cloak|Skirt/.test(name)
        ? [3, 3]
        : [0, 0];
  const material = new T.ShaderMaterial({
    name,
    vertexColors: true,
    side: T.DoubleSide,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: source.transparent,
    depthWrite: source.depthWrite,
    defines: {
      ...source.defines,
      // Lamps, windows and coals only differ in their emissive term. Share a
      // program per layout, with the specific effect uniform across a draw.
      SURFACE_KIND: kind >= 10 && kind <= 13 ? 7 : kind,
      ...(source.uniforms.cutout.value > 0 ? { CUTOUT: 1 } : {}),
      ...(treeBark ? { TREE_BARK: 1 } : {}),
      ...(!linearSlopes ? { SRGB_SLOPES: 1 } : {}),
      ...(clothes ? { FLIP_GREEN: 1 } : {}),
    },
    uniforms: {
      ...light,
      albedo: { value: source.uniforms.albedo.value },
      relief: { value: source.uniforms.relief.value },
      cutout: source.uniforms.cutout,
      kind: { value: kind },
      emission: { value: kind },
      finishMap: { value: null },
      finishMean: { value: -1 },
      heightScale: { value: 0 },
      grainScale: { value: new T.Vector2(...grainScale) },
      finish: { value: new T.Vector3(...finish) },
    },
  });
  material.forceSinglePass = true;
  return material;
}

export function closeTextureImage(image: unknown) {
  if (
    image &&
    typeof image === "object" &&
    "close" in image &&
    typeof image.close === "function"
  ) {
    image.close();
  }
}
