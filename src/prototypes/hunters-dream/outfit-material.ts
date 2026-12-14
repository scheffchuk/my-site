import * as T from "three";
import { fieldShader } from "./radiance";
import type { Lighting } from "./surfaces";

export function outfitMaterial(
  light: Lighting,
  piece:
    "BOOT" | "SHIN" | "THIGH" | "VEST" | "COAT" | "BELTS" | "BUCKLES" | "GLOVE",
  boot?: T.MeshStandardMaterial,
) {
  return new T.ShaderMaterial({
    defines: { [piece]: 1 },
    side: piece === "COAT" || piece === "BELTS" ? T.DoubleSide : T.FrontSide,
    uniforms: {
      radiance: light.radiance,
      grainMap: light.grainMap,
      moonPower: light.moonPower,
      heat: light.heat,
      variant: light.variant,
      albedo: { value: boot?.map },
      normalTex: { value: boot?.normalMap },
      finish: { value: boot?.roughnessMap },
      kick: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      uniform float kick;
      varying vec2 coord;
      varying vec3 world,surface;
      void main(){
        coord=uv;
        vec3 local=position;
        #ifdef COAT
          float weight=smoothstep(.32,1.,uv.y)*(1.-smoothstep(.0,.29,uv.x));
          local.z-=kick*weight;
          local.x+=abs(kick)*weight*.22;
        #endif
        surface=inverseTransformDirection(normalMatrix*normal,viewMatrix);
        vec4 p=modelMatrix*vec4(local,1.);
        world=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }
    `,
    fragmentShader: /* glsl */ `
      ${fieldShader}
      varying vec2 coord;
      varying vec3 world,surface;
      uniform sampler2D grainMap,albedo,normalTex,finish;
      uniform float moonPower,heat;
      uniform int variant;
      // Anti-alias the small seams by their actual pixel footprint.
      float line(float d, float w){
        float aa=max(.00005,fwidth(d)*.7);
        return 1.-smoothstep(w-aa,w+aa,abs(d));
      }
      float stitch(float crosswise, float along){
        return line(crosswise,.0008)*smoothstep(.12,.28,abs(fract(along*145.)-.5));
      }
      void main(){
        vec3 n=normalize(surface);
        if(!gl_FrontFacing)n=-n;
        vec3 view=normalize(cameraPosition-world);
        vec2 clothUV=coord;
        #if defined(SHIN) || defined(THIGH)
          clothUV.y*=.46;
        #endif
        vec4 grain=texture2D(grainMap,clothUV*4.3)-.5;
        vec4 fibres=texture2D(grainMap,clothUV*12.7)-.5;
        vec3 wool=vec3(.027,.026,.025);
        vec3 hide=vec3(.052,.021,.012);
        vec3 thread=vec3(.22,.132,.068);
        float s=coord.x,d=coord.y;
        float shade=1.;
        float gloss=.028;
        vec3 pigment=wool;
        #ifdef BOOT
          vec3 a=texture2D(albedo,coord).rgb;
          pigment=mix(vec3(dot(a,vec3(.23,.7,.07))),a,.72)*.45;
          vec3 wear=texture2D(finish,coord).rgb;
          gloss=.09+.26*(1.-wear.g)+.35*wear.b;
          vec3 local=texture2D(normalTex,coord).xyz*2.-1.;
          vec3 u=dFdx(world),v=dFdy(world);
          vec2 st=dFdx(coord),t=dFdy(coord);
          vec3 b=cross(v,n),c=cross(n,u);
          vec3 dx=b*st.x+c*t.x,dy=b*st.y+c*t.y;
          n=normalize(n+(dx*local.x+dy*local.y)*inversesqrt(max(1e-15,max(dot(dx,dx),dot(dy,dy)))));
        #elif defined(GLOVE)
          float band=abs(d-.207)-.013;
          float lacing=abs(s-.079)-(.021+.006*sin(d*30.));
          float welt=line(lacing,.0014)*step(d,.185);
          float facing=step(.0,d);
          pigment=mix(wool,hide*.65,facing);
          pigment+=thread*.53*(stitch(band,s)+stitch(d-.019,s)+stitch(d-.265,s)+.41*welt*facing);
          float edge=d+.006*cos(39.767*s)-.035;
          float ribs=mod(edge+.0231,.0462)-.0231;
          float binding=step(.018,d)*step(d,.18);
          pigment+=thread*binding*(.57*line(ribs,.00165)+.49*stitch(ribs-.006,s));
          shade*=1.-binding*line(ribs+.004,.002)*.58;
          pigment+=thread*.4*stitch(s-.025,d)*step(.295,d);
          shade*=.54+.46*smoothstep(.35,.38,d)+.3*step(d,.272);
          shade*=1.-.47*line(min(abs(d-.275),abs(d-.225)),.003);
          gloss=.023+.063*facing;
        #elif defined(BUCKLES)
          pigment=vec3(.24,.138,.06)*(.88+grain.w);
          gloss=.46;
          shade=.8+max(0.,n.y)*.53;
        #elif defined(BELTS)
          float edge=abs(d)-.013;
          if(abs(d)>.017)edge=abs(d)-.020;
          float eye=length(vec2(abs(s)-.057,d));
          float holes=length(vec2(mod(s+.0085,.017)-.0085,d));
          shade=1.-.68*line(holes,.0024)*step(s,.045);
          pigment=hide*1.22*(.91+.8*line(abs(d)-.0155,.001));
          pigment+=thread*stitch(edge,s)*.8;
          pigment+=thread*line(eye-.0032,.0008)*.65;
          gloss=.117;
        #elif defined(COAT)
          float edge=s+fibres.a*.003;
          shade=.47+.55*smoothstep(.002,.018,s);
          pigment=wool*(1.1+.65*line(edge,.003));
          pigment+=thread*(.44*stitch(s-.007,d)+.32*stitch(s-.012,d));
          float button=length(vec2(s-.036,mod(d-.010,.114)-.057));
          float stud=line(button,.011);
          pigment=mix(pigment,vec3(.076,.054,.036)*(.78+1.8*line(button-.009,.001)),stud);
          shade*=1.-.67*line(button-.012,.0024);
          gloss+=.16*stud;
        #elif defined(VEST)
          float centre=abs(s);
          float seam=centre-.008;
          float strap=min(abs(d-.212-.06*s),abs(d-.314+.014*s));
          float belt=abs(d-.454+.106*s);
          float under=smoothstep(.4,.42+.15*centre,d);
          pigment=mix(hide*.95,wool*1.12,under);
          shade=(.45+.55*smoothstep(0.,.006,centre))*(1.-.62*smoothstep(.036,.105,centre));
          shade*=.38+.62*smoothstep(.014,.037,min(strap,belt-.007));
          pigment+=thread*.45*(stitch(seam,d)+stitch(seam-.004,d));
          gloss=.08-.06*under;
        #else
          float front=.25-abs(s);
          #if defined(THIGH)
            float pants=smoothstep(.24,.26,d);
            float hem=d*.46-.10;
            pigment=mix(hide*.74,vec3(.041,.034,.026),pants);
            pigment+=thread*.69*stitch(hem,s);
            shade=.7+.3*smoothstep(-.47,.32,n.y);
            shade*=1.-.57*smoothstep(.48,.96,d);
            gloss=mix(.108,.017,pants);
          #else
            float ridge=abs(front-(.024+.04*d));
            float band=min(abs(d-.25)-.043,abs(d-.66)-.02);
            pigment=hide*(.54+.36*step(band,.0));
            pigment+=thread*.45*stitch(band*.46,s);
            pigment+=thread*.4*line(ridge,.0017)*step(.0,band);
            gloss=.12;
          #endif
          pigment*=1.-.42*line(abs(s)-.125,.002);
          pigment+=thread*.33*stitch(abs(s)-.13,d*.46);
        #endif
        pigment*=max(.32,1.+grain.z*.81+fibres.r*.6+grain.a*.54);
        n=normalize(n+grain.xyz*.31+fibres.xyz*.17);
        vec4 field=lightAt(world+.08*n);
        vec3 tint=variant==1?vec3(1.25,.32,.22):variant==2?vec3(1.38,1.01,.59):vec3(.52,.76,1.14);
        vec3 moon=normalize(vec3(-.10,.52,-1.));
        vec3 color=pigment*vec3(.25,.29,.36)*(.83+.29*n.y);
        float glint=pow(max(0.,dot(n,normalize(moon+view))),32.);
        color+=tint*field.r*moonPower*(pigment*max(dot(n,moon),0.)+gloss*glint);
        float m=length(field.gba);
        vec3 lamp=field.gba/max(.001,m);
        float power=heat*min(5.,1.45*m/max(.08,1.-m));
        color+=power*vec3(1.,.43,.14)*(pigment*(.25+max(0.,dot(n,lamp)))+gloss*pow(max(0.,dot(n,normalize(lamp+view))),22.));
        float rim=pow(1.-clamp(dot(view,n),0.,1.),3.);
        color+=rim*(.009+.14*gloss)*tint;
        gl_FragColor=vec4(color*shade,1.);
        #include <colorspace_fragment>
      }
    `,
  });
}
