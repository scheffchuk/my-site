import * as T from "three";
import { projectMoon, sampleSky } from "./moon";

const vertexShader = `
uniform int kind;
varying vec3 world, surface, lighting;
varying vec2 coord;
varying float ambient;
${projectMoon}
#ifdef FLOWER_INSTANCED
attribute vec4 instanceBake;
attribute vec2 instanceSlope;
#else
#include <batching_pars_vertex>
#endif
vec3 flame(vec3 pos, float intensity) {
 vec3 ray=pos-world;
 float d=dot(ray,ray);
 return vec3(1.,.51,.18)*max(0.,(intensity/(d+.35)-.13))*(.34+.66*max(0.,dot(surface,normalize(ray))));
}
void main(){
 #ifdef FLOWER_INSTANCED
  mat4 basis=modelMatrix*instanceMatrix;
  vec4 p=basis*vec4(position,1.);
  vec3 baseOrigin=(basis*vec4(0.,0.,0.,1.)).xyz;
  p.y+=instanceSlope.x*(p.x-baseOrigin.x)+instanceSlope.y*(p.z-baseOrigin.z);
  ambient=instanceBake.r;
 #else
  #include <batching_vertex>
  mat4 basis=modelMatrix;
  #ifdef USE_BATCHING
   basis=modelMatrix*batchingMatrix;
  #endif
  vec4 p=basis*vec4(position,1.);
  ambient=color.r;
 #endif
 world=p.xyz;
 coord=uv;
 surface=normalize(mat3(basis)*normal);
 lighting=vec3(0.);
 if(world.y<60.){
 lighting=flame(vec3(-17.385,38.39,8.905),4.)+flame(vec3(-9.97,38.39,-11.09),9.)+flame(vec3(-7.88,39.67,-3.01),10.)+flame(vec3(30.09,38.62,-14.67),6.);
 if(world.z < -7. && world.y>42. && abs(world.x)<8.){
 lighting+=flame(vec3(1.06,45.5,-24.22),18.)+flame(vec3(3.82,44.58,-21.49),7.)+flame(vec3(-.76,44.54,-16.44),9.)+flame(vec3(4.8,45.6,-13.73),14.)+flame(vec3(-5.1,45.98,-25.7),7.);
 }
 }
 gl_Position=kind==2?projectMoon(p,uv,vec2(0.)):(kind==3&&p.y>675.)?vec4(0.,0.,2.,1.):projectionMatrix*viewMatrix*p;
}`;

const fragmentShader = `
uniform sampler2D albedo, relief;
uniform float cutout;
uniform int kind;
varying vec3 world, surface, lighting;
varying vec2 coord;
varying float ambient;
${sampleSky}
vec3 perturb(vec3 n,vec3 dp,vec2 uv) {
 vec3 p=dFdx(dp),q=dFdy(dp);
 vec2 s=dFdx(uv),t=dFdy(uv);
 vec3 x=cross(q,n),y=cross(n,p);
 vec3 a=x*s.x+y*t.x,b=x*s.y+y*t.y;
 vec3 m=texture2D(relief,uv).rgb*2.-1.;
 float scale=inversesqrt(max(1.e-12,max(dot(a,a),dot(b,b))));
 return normalize(n*max(.4,m.z)+.72*(a*m.x+b*m.y)*scale);
}
void main(){
 vec4 texel=sampleSky(coord);
 if(texel.a<cutout) discard;
 vec3 c=texel.rgb;
 vec3 view=cameraPosition-world;
 float dist=length(view);
 vec3 v=normalize(view);
 vec3 mist=vec3(.07,.09,.115);
 float alpha=1.;
 if(kind==1){
  c=c*.60+vec3(.001,.002,.004);
  c=mix(c,vec3(.024,.040,.068),smoothstep(.48,.84,-v.y));
 }
 else if(kind==2){c=pow(max(c,vec3(0.)),vec3(.88))*1.06+vec3(.02,.02,.015);alpha=texel.a;}
 else if(kind==3){
  c=mix(c,vec3(dot(c,vec3(.28,.58,.14))),.56)*.48;
  alpha=texel.a*.85*(1.-smoothstep(.42,.68,-v.y));
  if(alpha<.002)discard;
 }
 else if(kind==4) c=c*.31;
 else if(kind==5) c=mix(c*.18,mist,.05*(1.-exp(-dist*.001)));
 else{
 vec3 n=normalize(surface);
 if(dot(n,v)<0.)n=-n;
 #ifdef RELIEF
 n=perturb(n,world,coord);
 #endif
 vec3 sun=normalize(vec3(-.24,.63,-.71));
 float diffuse=max(0.,dot(n,sun));
 float rim=pow(1.-max(0.,dot(n,v)),3.);
 float interior=smoothstep(7.7,10.7,-world.z)*(1.-smoothstep(26.,29.,-world.z))*(1.-smoothstep(3.45,4.8,abs(world.x-1.3)))*smoothstep(41.,43.5,world.y);
 vec3 fill=(vec3(.47,.52,.65)+vec3(.35,.41,.51)*n.y+vec3(.91,.96,1.04)*diffuse)*mix(1.,.26,interior);
 float gray=dot(c,vec3(.28,.58,.14));
 c=mix(vec3(gray),c,.79);
 float skyLight=mix(.61,.37,clamp(n.y,0.,1.));
 c*= (fill*skyLight+lighting*.12)*ambient*ambient;
 float sheen=pow(max(0.,dot(n,normalize(sun+v))),20.);
 c+=vec3(.91,.94,1.)*(sheen*.062+.004*rim)*ambient*(1.-interior);
 if(kind==6)c+=texel.rgb*gray*1.19;
 if(kind==7)c+=texel.rgb*vec3(.82,.56,.31);
 float fog=1.-exp(-.000031*pow(max(0.,dist-3.),1.84));
 c=mix(c,mist,fog);
 }
 gl_FragColor=vec4(c,alpha);
 #include <colorspace_fragment>
}`;

export function applyDreamMaterials(group: T.Group) {
  const materials = new Map<T.Material, T.ShaderMaterial>();
  group.traverse((obj) => {
    if (
      !(obj instanceof T.Mesh) ||
      !(obj.material instanceof T.MeshStandardMaterial)
    )
      return;
    const src = obj.material;
    const name = src.name;
    const sky =
      name === "Skybox"
        ? 1
        : name === "Moon"
          ? 2
          : name === "Clouds"
            ? 3
            : name === "Ground"
              ? 4
              : obj.name.startsWith("world")
                ? 5
                : 0;
    const kind =
      sky ||
      (name === "Flowers" || name === "mat_7" ? 6 : name === "Glass" ? 7 : 0);
    let material = materials.get(src);
    if (!material) {
      const map = src.map;
      if (map) map.anisotropy = 4;
      material = new T.ShaderMaterial({
        name,
        vertexShader,
        fragmentShader,
        vertexColors: true,
        side: T.DoubleSide,
        defines: src.normalMap ? { RELIEF: 1 } : {},
        uniforms: {
          albedo: { value: map },
          relief: { value: src.normalMap },
          cutout: { value: src.alphaTest },
          kind: { value: kind },
        },
        transparent: kind === 2 || kind === 3,
        depthWrite: kind !== 2 && kind !== 3,
      });
      material.forceSinglePass = true;
      materials.set(src, material);
      src.dispose();
    }
    obj.material = material;
    if (kind === 2) obj.renderOrder = 1;
    if (kind === 3) obj.renderOrder = -1;
  });
}
