import * as T from "three";
import { cameraDepthLayer, shadowLayer } from "./batching";
import { effectSizes, sceneRenderSize, type Settings } from "./graphics";
import { temporalResolve } from "./temporal";
import { fieldShader, workshopMoonShader } from "./radiance";
import { opaqueDepthMaterial, type Lighting } from "./surfaces";
import type { Walker } from "./walking";

function inWorkshop(p: T.Vector3) {
  return (
    Math.abs(p.x - 1.3) < 4.45 &&
    p.z < -8.7 &&
    p.z > -28 &&
    p.y > 43 &&
    p.y < 51
  );
}

// Cache directional depth on a local and island-wide grid. Refresh near depth
// only after a camera move, or when the gate reaches its open pose.
export function effects(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  light: Lighting,
  setOffscreenCasters?: (active: boolean, skipCutout?: boolean) => void,
) {
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide });
  depth.colorWrite = false;
  const sun = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
  // Layer 3 holds only opaque, non-cutout, non-sky shadow casters so cascades
  // render directly without per-refresh scene traversals or visibility flips.
  sun.layers.set(shadowLayer);
  const sunOffset = new T.Vector3(-10, 52, -100);
  const farCenter = new T.Vector3(12, 36, -4);
  const snappedCenter = new T.Vector3();
  const sunRight = new T.Vector3();
  const sunUp = new T.Vector3();
  // Precompute the light's orthonormal right/up basis for shadow-texel snapping.
  sun.position.copy(sunOffset);
  sun.lookAt(0, 0, 0);
  sun.updateMatrixWorld();
  sunRight.setFromMatrixColumn(sun.matrixWorld, 0).normalize();
  sunUp.setFromMatrixColumn(sun.matrixWorld, 1).normalize();
  const anchor = new T.Vector3(Infinity, 0, 0);
  const grids: T.WebGLRenderTarget[] = [];
  // WebGL validates shadow samplers even on the baked-only branch. They
  // always need a depth texture with comparison mode enabled.
  const emptyDepth = new T.DepthTexture(1, 1);
  emptyDepth.compareFunction = T.LessEqualCompare;
  emptyDepth.needsUpdate = true;
  light.depthNear.value = light.depthFar.value = emptyDepth;
  let size = 0,
    lastSky = -1;
  function cascade(i: number, center: T.Vector3, radius: number) {
    const grid = grids[i];
    sun.left = sun.bottom = -radius;
    sun.right = sun.top = radius;
    // Snap the shadow frustum center to exact light-space texel increments so
    // directional shadows never shimmer or crawl as the camera walks.
    const texel = (2 * radius) / Math.max(1, size);
    const px = center.dot(sunRight);
    const py = center.dot(sunUp);
    const dx = Math.round(px / texel) * texel - px;
    const dy = Math.round(py / texel) * texel - py;
    snappedCenter
      .copy(center)
      .addScaledVector(sunRight, dx)
      .addScaledVector(sunUp, dy);
    sun.position.copy(snappedCenter).add(sunOffset);
    sun.lookAt(snappedCenter);
    sun.updateProjectionMatrix();
    sun.updateMatrixWorld();
    const projection = i ? light.cascadeFar : light.cascadeNear;
    projection.value.multiplyMatrices(
      sun.projectionMatrix,
      sun.matrixWorldInverse,
    );
    setOffscreenCasters?.(true, true);
    scene.overrideMaterial = depth;
    renderer.setRenderTarget(grid);
    renderer.render(scene, sun);
    scene.overrideMaterial = null;
    setOffscreenCasters?.(false, true);
    renderer.setRenderTarget(null);
  }
  // Preserve bright emissive values through the blur and reflection probe.
  // Fall back to sRGB8 on devices without renderable floating-point buffers.
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  const probeTarget = new T.WebGLCubeRenderTarget(128, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const probe = new T.CubeCamera(0.2, 4200, probeTarget);
  probe.layers.enable(1);
  let captured = "";
  const target = new T.WebGLRenderTarget(1, 1, {
    // Alpha is only needed in the temporal history. Pack the scene into
    // four bytes per pixel to keep the full-size passes within bandwidth.
    format: hdr ? T.RGBFormat : T.RGBAFormat,
    internalFormat: hdr ? "R11F_G11F_B10F" : null,
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    colorSpace: hdr ? T.LinearSRGBColorSpace : T.SRGBColorSpace,
    depthTexture: new T.DepthTexture(1, 1),
  });
  const temporal = temporalResolve(target);
  const cameraDepth = opaqueDepthMaterial();
  function drawScene(camera: T.PerspectiveCamera) {
    const mask = camera.layers.mask;
    const override = scene.overrideMaterial;
    const clearColor = renderer.autoClearColor;
    const clearDepth = renderer.autoClearDepth;
    // A solid scene background forces a clear even with autoClear disabled.
    // Clear each attachment once and keep the same jittered camera and LODs.
    try {
      camera.layers.set(cameraDepthLayer);
      scene.overrideMaterial = cameraDepth;
      renderer.autoClearColor = false;
      renderer.render(scene, camera);
    } finally {
      camera.layers.mask = mask;
      scene.overrideMaterial = override;
      renderer.autoClearColor = clearColor;
    }
    try {
      renderer.autoClearDepth = false;
      renderer.render(scene, camera);
    } finally {
      renderer.autoClearDepth = clearDepth;
    }
  }
  let bodyReady = false;
  const quadScene = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const rays = { value: new T.Matrix3() };
  const eye = { value: new T.Vector3() };
  const shafts = { value: 0 };
  const vertexShader = `
    varying vec2 coord;
    varying vec3 ray;
    uniform mat3 rays;
    void main(){
      coord=uv;
      ray=rays*vec3(position.xy,-1.);
      gl_Position=vec4(position.xy,0.,1.);
    }`;
  // Two RG8 targets cost as much as one RGBA8 target. Store occlusion and
  // normalized depth for both history rejection and bilateral upsampling.
  let aoTarget = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    format: T.RGFormat,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  });
  let aoHistory = aoTarget.clone();
  const aoPixel = { value: new T.Vector2() };
  const mistPixel = { value: new T.Vector2() };
  const aoPass = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      depth: { value: target.depthTexture },
      projScale: { value: new T.Vector2(1, 1) },
      aoPixel,
      phase: { value: 0 },
      sliceCount: { value: 3 },
      previousAo: { value: null as T.Texture | null },
      ...temporal.reprojection,
    },
    vertexShader: `
      varying vec2 coord;
      void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader: `
      uniform sampler2D depth,previousAo;
      uniform mat4 toPrevious;
      uniform float phase,blend;
      uniform int sliceCount;
      uniform vec2 projScale, aoPixel;
      varying vec2 coord;
      float linearDepth(float d){
        return .055/max(.000013,1.-d*(1.-.055/4200.));
      }
      vec3 viewPos(vec2 uv){
        float z=linearDepth(texture2D(depth,uv).r);
        return vec3((2.*uv-1.)*projScale*z,-z);
      }
      void main(){
        float raw=texture2D(depth,coord).r;
        float z=linearDepth(raw);
        if(z>34.){
          gl_FragColor=vec4(1.,1.,0.,1.);
          return;
        }
        vec3 pC=vec3((2.*coord-1.)*projScale*z,-z);
        vec3 pR=viewPos(coord+vec2(aoPixel.x,0.));
        vec3 pL=viewPos(coord-vec2(aoPixel.x,0.));
        vec3 pU=viewPos(coord+vec2(0.,aoPixel.y));
        vec3 pD=viewPos(coord-vec2(0.,aoPixel.y));
        vec3 dX=abs(pR.z-pC.z)<abs(pL.z-pC.z)?(pR-pC):(pC-pL);
        vec3 dY=abs(pU.z-pC.z)<abs(pD.z-pC.z)?(pU-pC):(pC-pD);
        vec3 N=normalize(cross(dX,dY));
        vec3 V=normalize(-pC);
        float radius=.72;
        float screenR=clamp(.5*radius/(projScale.y*z),2.5*aoPixel.y,.082);
        // Tight contact-AO radius (~16 cm) grounds furniture, steps, and tombstones.
        float contactR=.16;
        float contactScreenR=clamp(.5*contactR/(projScale.y*z),1.25*aoPixel.y,.026);
        float contactWeight=1.-smoothstep(6.,14.,z);
        vec2 aspectScale=vec2(projScale.y/max(.001,projScale.x),1.);
        float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+phase);
        float weight=1./float(sliceCount);
        float occ=0.;
        float contactOcc=0.;
        for(int s=0;s<sliceCount;s++){
          float phi=(float(s)+ign)*(3.14159265*weight);
          vec2 dir=vec2(cos(phi),sin(phi))*aspectScale;
          float h1=-1., h2=-1.;
          for(int k=1;k<=3;k++){
            float t=(float(k)-.35+.35*fract(ign*3.7+float(s)*.31))/3.;
            vec2 off=dir*screenR*t*t;
            vec3 v1=viewPos(clamp(coord+off,aoPixel,1.-aoPixel))-pC;
            float l1=length(v1);
            if(l1>.004&&l1<radius){
              float f1=1.-smoothstep(.42*radius,radius,l1);
              float c1=dot(v1/l1,V);
              h1=max(h1,mix(-1.,c1,f1));
            }
            vec3 v2=viewPos(clamp(coord-off,aoPixel,1.-aoPixel))-pC;
            float l2=length(v2);
            if(l2>.004&&l2<radius){
              float f2=1.-smoothstep(.42*radius,radius,l2);
              float c2=dot(v2/l2,V);
              h2=max(h2,mix(-1.,c2,f2));
            }
          }
          if(contactWeight>.01){
            vec2 cOff=dir*contactScreenR*(.55+.45*fract(ign*5.1+float(s)*.43));
            vec3 cv1=viewPos(clamp(coord+cOff,aoPixel,1.-aoPixel))-pC;
            float cl1=length(cv1);
            if(cl1>.003&&cl1<contactR){
              float cf1=1.-smoothstep(.35*contactR,contactR,cl1);
              contactOcc+=max(0.,dot(cv1/cl1,N)-.14)*cf1;
            }
            vec3 cv2=viewPos(clamp(coord-cOff,aoPixel,1.-aoPixel))-pC;
            float cl2=length(cv2);
            if(cl2>.003&&cl2<contactR){
              float cf2=1.-smoothstep(.35*contactR,contactR,cl2);
              contactOcc+=max(0.,dot(cv2/cl2,N)-.14)*cf2;
            }
          }
          // Horizon elevation clamped against the reconstructed tangent plane.
          vec3 sliceDir=normalize(vec3(dir.x*projScale.x,dir.y*projScale.y,0.));
          vec3 orthoDir=normalize(sliceDir-V*dot(sliceDir,V));
          vec3 axisN=normalize(cross(V,orthoDir));
          vec3 projN=N-axisN*dot(N,axisN);
          float projLen=length(projN);
          float cosN=clamp(dot(projN,V)/max(.0001,projLen),-1.,1.);
          float nAngle=sign(dot(projN,orthoDir))*acos(cosN);
          float a1=max(-acos(clamp(h2,-1.,1.)),max(nAngle-1.5707963,-1.5707963));
          float a2=min(acos(clamp(h1,-1.,1.)),min(nAngle+1.5707963,1.5707963));
          float vis=.25*(
            (-cos(2.*a1-nAngle)+cosN+2.*a1*sin(nAngle))+
            (-cos(2.*a2-nAngle)+cosN+2.*a2*sin(nAngle))
          );
          occ+=clamp(vis*projLen,0.,1.);
        }
        float broadAo=clamp(occ*weight,0.,1.);
        float tightAo=clamp(1.-contactOcc*(.5*weight)*1.25*contactWeight,.38,1.);
        float ao=mix(broadAo*tightAo,1.,smoothstep(24.,34.,z));
        if(blend>0.){
          vec4 clip=toPrevious*vec4(2.*coord-1.,2.*raw-1.,1.);
          vec2 prior=.5+.5*clip.xy/max(.0001,clip.w);
          if(clip.w>0. && all(lessThan(abs(prior-.5),vec2(.5)))){
            vec2 old=texture2D(previousAo,prior).rg;
            // Allow half a depth bin (36 m / 255), reject disocclusions and
            // limit the influence of animated surfaces without motion vectors.
            float error=abs(old.g*36.-clip.w*z);
            float valid=1.-smoothstep(.075,.17+.012*z,error);
            ao=mix(ao,clamp(old.r,ao-.22,ao+.22),min(blend,.75)*valid);
          }
        }
        gl_FragColor=vec4(ao,clamp(z/36.,0.,1.),0.,1.);
      }
    `,
  });
  const mistTarget = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const emptyGround = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  emptyGround.needsUpdate = true;
  const mistPass = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      depth: { value: target.depthTexture },
      eye,
      rays,
      groundMap: { value: emptyGround },
      radiance: light.radiance,
      turbulence: light.grainMap,
      clock: light.clock,
      mist: light.mist,
      steps: { value: 16 },
    },
    vertexShader,
    fragmentShader: `
      ${fieldShader}
      varying vec2 coord;
      varying vec3 ray;
      uniform vec3 eye;
      uniform float clock,mist;
      uniform int steps;
      uniform sampler2D depth,groundMap,turbulence;
      void main() {
        float rawDepth = texture2D(depth, coord).r;
        float z = .055 / max(.000013, 1. - rawDepth);
        float rayLen = length(ray);
        vec3 dir = ray / max(.0001, rayLen);
        float maxDist = min(z * rayLen, 62.);
        float startDist = min(.55, maxDist);
        float span = max(0., maxDist - startDist);
        if (span <= .05 || mist <= .01) {
          gl_FragColor = vec4(0., 0., 0., clamp(z / 48., 0., 1.));
          return;
        }
        float dt = span / float(steps);
        float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .005837))));
        vec3 p = eye + dir * (startDist + dt * jitter);
        float groundOpt = 0.;
        float voidOpt = 0.;
        float warmAccum = 0.;
        for (int i = 0; i < 16; ++i) {
          if (i >= steps) break;
          // Exclude Workshop interior cleanly with a soft transition at the doorway.
          float inRoom =
            smoothstep(-5.8, -4.4, p.x) * (1. - smoothstep(5.8, 7.2, p.x)) *
            smoothstep(-30.5, -29.0, p.z) * (1. - smoothstep(-9.2, -7.8, p.z)) *
            smoothstep(42.2, 43.2, p.y) * (1. - smoothstep(51.5, 53.0, p.y));
          float outdoor = 1. - inRoom;
          vec2 guv = (p.xz + vec2(38., 60.)) / 102.4;
          float inBounds =
            step(0., guv.x) * step(guv.x, 1.) * step(0., guv.y) * step(guv.y, 1.);
          vec4 gm = texture2D(groundMap, clamp(guv, .002, .998));
          float groundY = 24. + gm.r * 28.;
          float island = gm.g * inBounds;
          float hollow = gm.b;
          // 1) Silky knee-high ground mist hugging hollows, flower beds, and stairs.
          if (island > .02 && outdoor > .01) {
            float h = p.y - groundY;
            if (h > -.45 && h < 3.2) {
              float vert = exp(-max(0., h) * 1.32) * smoothstep(-.4, .06, h);
              vec2 d1 = p.xz * .034 + vec2(clock * .024, -clock * .013);
              vec2 d2 = p.xz * .076 + vec2(-clock * .016, clock * .019);
              float n1 = textureLod(turbulence, d1, 3.0).a;
              float n2 = textureLod(turbulence, d2, 2.0).a;
              float flow = smoothstep(.14, .86, n1 * .68 + n2 * .32);
              float dens = island * outdoor * vert * (.34 + .66 * flow) * (.58 + 1.62 * hollow);
              groundOpt += dens * dt * .225;
              if (dens > .02) {
                vec3 warmVec = lightAt(p).gba;
                warmAccum += dens * dt * .225 * clamp(length(warmVec) * .9, 0., 1.);
              }
            }
          }
          // 2) Iconic pale-silver cloud sea rising from the abyss beyond the fence.
          float outsideIsland = 1. - island;
          if (outsideIsland > .05 && p.y < 44.5 && outdoor > .01) {
            float sea = (1. - smoothstep(29., 44., p.y)) * outsideIsland * outdoor;
            vec2 dv = p.xz * .016 + vec2(clock * .009, -clock * .006);
            float nv = textureLod(turbulence, dv, 3.5).a;
            voidOpt += sea * (.65 + .55 * nv) * dt * .092;
          }
          p += dir * dt;
        }
        // Subtle extra distance fade for very near pixels so feet stay crystal clear.
        float nearFade = smoothstep(.7, 2.4, maxDist);
        float groundAlpha = clamp((1. - exp(-groundOpt * mist * nearFade)) * .84, 0., .78);
        float voidAlpha = clamp((1. - exp(-voidOpt * mist)) * .90, 0., .88);
        float warmFrac = groundOpt > .001 ? clamp(warmAccum / groundOpt, 0., 1.) : 0.;
        gl_FragColor = vec4(groundAlpha, voidAlpha, warmFrac, clamp(z / 48., 0., 1.));
      }
    `,
  });
  // Extract thresholded highlights + volumetric moon shafts at 1/4 res, then
  // run a 5-pass Dual Kawase bloom pyramid (3 downsamples + 2 upsamples) for
  // wide, photographic halos around the Moon, lanterns, hearth, and windows.
  const bloomTargetOpts: T.RenderTargetOptions = {
    depthBuffer: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
  };
  const glow = new T.WebGLRenderTarget(1, 1, bloomTargetOpts);
  const kawaseDown1 = new T.WebGLRenderTarget(1, 1, bloomTargetOpts);
  const kawaseDown2 = new T.WebGLRenderTarget(1, 1, bloomTargetOpts);
  const kawaseDown3 = new T.WebGLRenderTarget(1, 1, bloomTargetOpts);
  const kawaseUp2 = new T.WebGLRenderTarget(1, 1, bloomTargetOpts);
  const kawaseUp1 = new T.WebGLRenderTarget(1, 1, bloomTargetOpts);
  const kawaseVert = `
    varying vec2 coord;
    void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }`;
  const kawaseDownPass = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      src: { value: glow.texture },
      halfPixel: { value: new T.Vector2() },
    },
    vertexShader: kawaseVert,
    fragmentShader: `
      uniform sampler2D src;
      uniform vec2 halfPixel;
      varying vec2 coord;
      void main(){
        vec3 sum=texture2D(src,coord).rgb*4.;
        sum+=texture2D(src,coord-halfPixel).rgb;
        sum+=texture2D(src,coord+halfPixel).rgb;
        sum+=texture2D(src,coord+vec2(halfPixel.x,-halfPixel.y)).rgb;
        sum+=texture2D(src,coord-vec2(halfPixel.x,-halfPixel.y)).rgb;
        gl_FragColor=vec4(sum*.125,1.);
      }`,
  });
  const kawaseUpPass = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      src: { value: kawaseDown3.texture },
      baseTex: { value: kawaseDown2.texture },
      halfPixel: { value: new T.Vector2() },
      blend: { value: 0.65 },
    },
    vertexShader: kawaseVert,
    fragmentShader: `
      uniform sampler2D src, baseTex;
      uniform vec2 halfPixel;
      uniform float blend;
      varying vec2 coord;
      void main(){
        vec2 hp=halfPixel;
        vec3 sum=texture2D(src,coord+vec2(-hp.x*2.,0.)).rgb;
        sum+=texture2D(src,coord+vec2(-hp.x,hp.y)).rgb*2.;
        sum+=texture2D(src,coord+vec2(0.,hp.y*2.)).rgb;
        sum+=texture2D(src,coord+vec2(hp.x,hp.y)).rgb*2.;
        sum+=texture2D(src,coord+vec2(hp.x*2.,0.)).rgb;
        sum+=texture2D(src,coord+vec2(hp.x,-hp.y)).rgb*2.;
        sum+=texture2D(src,coord+vec2(0.,-hp.y*2.)).rgb;
        sum+=texture2D(src,coord+vec2(-hp.x,-hp.y)).rgb*2.;
        vec3 baseCol=texture2D(baseTex,coord).rgb;
        gl_FragColor=vec4(baseCol+sum*(blend/12.),1.);
      }`,
  });
  const highlights = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      frame: { value: target.texture },
      depth: { value: target.depthTexture },
      eye,
      rays,
      shafts,
      radiance: light.radiance,
      turbulence: light.grainMap,
      clock: light.clock,
      mist: light.mist,
      bloom: { value: 0 },
    },
    vertexShader,
    fragmentShader: `
      ${fieldShader}
      ${workshopMoonShader}
      varying vec2 coord;
      varying vec3 ray;
      uniform vec3 eye;
      uniform float shafts,bloom,clock,mist;
      uniform sampler2D frame,depth,turbulence;
      // Integrate only as far as opaque geometry. Stable sub-step jitter
      // avoids both banding and frame-to-frame noise under moving branches.
      float scatter(){
        if(shafts<=0.)return 0.;
        float z=.055/max(.000013,1.-texture2D(depth,coord).r);
        float rayLength=length(ray);
        float span=min(z*rayLength,46.);
        vec3 stepRay=ray*(span/(12.*rayLength));
        // Cull entire segments that cannot reach the room, including rays
        // facing away. Keep beams visible from outside through open doorways.
        vec3 endPoint=eye+stepRay*12.;
        bool crossesRoom=all(greaterThanEqual(max(eye,endPoint),roomMin))
                      && all(lessThanEqual(min(eye,endPoint),roomMax));
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        vec3 p=eye+stepRay*jitter;
        float optical=0.;
        for(int i=0;i<12;++i){
          if(p.y>=54. && stepRay.y>=0.) break;
          float density=1.-smoothstep(37.,54.,p.y);
          float win=crossesRoom?workshopMoon(p):0.;
          float wisps=1.;
          if(mist>.91 || (mist>.5 && win>0.)){
            vec2 drift=vec2(.022,-.013)*clock;
            float n=textureLod(turbulence,(p.xz+drift)*.028,3.).a;
            wisps=1.+(n-.5)*(mist>.91?1.55:.85);
            if(mist>.91) density*=wisps;
          }
          optical+=lightAt(p).r*density+win*1.55*wisps;
          p+=stepRay;
        }
        return optical*span/(12.*46.);
      }
      vec3 brightTap(vec2 uv){
        vec3 c=texture2D(frame,uv).rgb;
        float luma=dot(c,vec3(.2126,.7152,.0722));
        return min(c,vec3(2.2))*smoothstep(.24,.84,luma);
      }
      void main() {
        vec3 sum = vec3(0.);
        if(bloom>0.){
          // 5-tap Karis-weighted prefilter reduces single-pixel sparkle before Kawase pyramid.
          vec2 texel = 1.5 / vec2(textureSize(frame, 0));
          vec3 c0=brightTap(coord);
          vec3 c1=brightTap(coord+vec2(texel.x,texel.y));
          vec3 c2=brightTap(coord+vec2(-texel.x,texel.y));
          vec3 c3=brightTap(coord+vec2(texel.x,-texel.y));
          vec3 c4=brightTap(coord+vec2(-texel.x,-texel.y));
          float w0=1./(1.+dot(c0,vec3(.2126,.7152,.0722)));
          float w1=1./(1.+dot(c1,vec3(.2126,.7152,.0722)));
          float w2=1./(1.+dot(c2,vec3(.2126,.7152,.0722)));
          float w3=1./(1.+dot(c3,vec3(.2126,.7152,.0722)));
          float w4=1./(1.+dot(c4,vec3(.2126,.7152,.0722)));
          sum=(c0*w0+c1*w1+c2*w2+c3*w3+c4*w4)/max(.0001,w0+w1+w2+w3+w4);
        }
        gl_FragColor = vec4(sum, scatter());
      }`,
  });
  const program = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      depth: { value: target.depthTexture },
      rays,
      shafts,
      variant: light.variant,
      aoMap: { value: aoTarget.texture },
      aoPixel,
      mistPixel,
      aoStrength: { value: 0 },
      mistMap: { value: mistTarget.texture },
      mistStrength: { value: 0 },
      moonPower: light.moonPower,
      heat: light.heat,
      eye,
      soleLeft: { value: new T.Vector3() },
      soleRight: { value: new T.Vector3() },
      heading: { value: new T.Vector2() },
      feetVisible: { value: false },
      spatial: { value: true },
      frame: { value: target.texture },
      glow: { value: glow.texture },
      bloomMap: { value: kawaseUp1.texture },
      pixel: { value: new T.Vector2() },
      bloom: { value: 0 },
      exposure: { value: 1 },
      grainPhase: { value: 0 },
      sharpness: { value: 0 },
      lens: { value: new T.Vector2() },
      shutter: { value: new T.Vector2() },
    },
    vertexShader,
    fragmentShader: `
   uniform sampler2D frame,depth,glow,bloomMap,aoMap,mistMap;
   uniform float aoStrength,mistStrength,moonPower,heat,shafts;
   uniform bool spatial,feetVisible;
   uniform vec3 eye,soleLeft,soleRight;
   uniform vec2 heading;
   // Reconstruct the receiving surface so the shadows wrap around the
   // cobbles and break at each stair. Fade contact as the heel lifts.
   float footprint(vec3 p,vec3 sole) {
     vec3 d=p-sole;
     vec2 offset=vec2(dot(d.xz,vec2(heading.y,-heading.x)),dot(d.xz,heading)+.066);
     vec2 r=offset*vec2(8.1,4.6);
     float spread=dot(r,r);
     float contact=exp2(-1.32*spread-45.*d.y*d.y);
     float penumbra=exp2(-.36*spread-12.*d.y*d.y);
     return (.72*contact+.27*penumbra)*(1.-smoothstep(.01,.07,d.y));
   }
   uniform int variant;
   uniform vec2 pixel,lens,shutter,aoPixel,mistPixel;
   uniform mat3 rays;
   uniform float bloom,exposure,grainPhase,sharpness;
   varying vec3 ray;
   varying vec2 coord;
   float distanceAt(vec2 uv){return .055/max(.000013,1.-texture2D(depth,uv).r);}
   float sampleAo(vec2 uv,float centerZ){
     float cDepth=clamp(centerZ/36.,0.,1.);
     vec2 s=aoPixel;
     vec2 offsets[5]=vec2[5](vec2(0.),vec2(s.x,s.y),vec2(-s.x,s.y),vec2(s.x,-s.y),vec2(-s.x,-s.y));
     float sum=0., wSum=0.;
     for(int i=0;i<5;i++){
       vec2 tap=texture2D(aoMap,uv+offsets[i]).rg;
       float w=exp(-abs(tap.y-cDepth)*26.)*(i==0?1.6:1.);
       sum+=tap.x*w;
       wSum+=w;
     }
     return sum/max(.0001,wSum);
   }
   vec3 sampleMist(vec2 uv,float centerZ){
     float cDepth=clamp(centerZ/48.,0.,1.);
     vec2 s=mistPixel*1.1;
     vec2 offsets[5]=vec2[5](vec2(0.),vec2(s.x,s.y),vec2(-s.x,s.y),vec2(s.x,-s.y),vec2(-s.x,-s.y));
     vec3 sum=vec3(0.);
     float wSum=0.;
     for(int i=0;i<5;i++){
       vec4 tap=texture2D(mistMap,uv+offsets[i]);
       float w=exp(-abs(tap.a-cDepth)*22.)*(i==0?1.6:1.);
       sum+=tap.rgb*w;
       wSum+=w;
     }
     return sum/max(.0001,wSum);
   }
   float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
   void main(){
    // Round the outer field of a wide action lens. Apply the same remap to
    // color, glow and depth after temporal reprojection, keeping all taps in frame.
    vec2 ndc=2.*coord-1.;
    float radius=dot(ndc*ndc,lens);
    vec2 p=coord+.065*ndc*(radius-lens.x-lens.y);
    vec3 c=texture2D(frame,p).rgb;
    if(spatial){
      vec2 h=vec2(pixel.x,0.),v=vec2(0.,pixel.y);
      vec3 a=texture2D(frame,p+h).rgb,b=texture2D(frame,p-h).rgb,e=texture2D(frame,p+v).rgb,f=texture2D(frame,p-v).rgb;
      vec2 grad=abs(vec2(lum(a-b),lum(e-f)));
      vec3 along=grad.x>grad.y?e+f:a+b;
      float edge=smoothstep(.035,.21,max(grad.x,grad.y));
      vec3 residual=c-.25*(a+b+e+f);
      c+=clamp(residual,-c*.36,c*.36)*(.36*(1.-edge));
      c=mix(c,along*.5,.43*edge);
    }else if(sharpness>0.){
      // Contrast-Adaptive Sharpening (AMD CAS): restores crisp stone/wood/fabric
      // texel detail after TAA without ringing around dark branches or iron spikes.
      vec2 h=vec2(pixel.x,0.),v=vec2(0.,pixel.y);
      vec3 a=texture2D(frame,p+h).rgb,b=texture2D(frame,p-h).rgb,e=texture2D(frame,p+v).rgb,f=texture2D(frame,p-v).rgb;
      vec3 mn=min(min(min(a,b),min(e,f)),c);
      vec3 mx=max(max(max(a,b),max(e,f)),c);
      vec3 amp=clamp(min(mn,2.-mx)/max(mx,vec3(.0001)),0.,1.);
      vec3 w=-sqrt(amp)*mix(.08,.18,sharpness);
      c=max(vec3(0.),(c+w*(a+b+e+f))/(1.+4.*w));
    }
    if(dot(shutter,shutter)>0.){
      vec3 trail=texture2D(frame,p-shutter).rgb+texture2D(frame,p+shutter).rgb;
      c=mix(c,trail*.5,.46);
    }
    float z=distanceAt(p);
    if(feetVisible && z<2.6){
      vec3 point=eye+(rays*vec3(2.*p-1.,-1.))*z;
      c*=(1.-footprint(point,soleLeft))*(1.-footprint(point,soleRight));
    }
    if(aoStrength>0. && z<34.){
      float ao=sampleAo(p,z);
      c*=mix(1.,pow(ao,1.22),aoStrength*.66);
    }
    if(mistStrength>.01){
      vec3 m=sampleMist(p,z);
      vec3 groundTint=variant==1?vec3(.15,.05,.048)
        :variant==2?vec3(.25,.17,.12)
        :vec3(.096,.115,.138);
      vec3 seaTint=variant==1?vec3(.30,.085,.075)
        :variant==2?vec3(.42,.31,.21)
        :vec3(.24,.28,.33);
      float lit=.58+.46*moonPower;
      vec3 warmLantern=vec3(.16,.075,.025)*m.b*heat;
      c=mix(c,seaTint*lit,m.g);
      c=mix(c,groundTint*lit+warmLantern,m.r);
    }
    if(bloom>0.||shafts>0.){
     if(bloom>0.){
       // Sample the multi-scale Dual Kawase bloom pyramid plus a gentle local glow.
       vec3 kBloom=texture2D(bloomMap,p).rgb;
       c+=bloom*(.72*kBloom+.26*texture2D(glow,p).rgb);
     }
     if(shafts>0.){
       vec2 diag=3.5*pixel,other=vec2(diag.x,-diag.y);
       float softA=(texture2D(glow,p+diag).a+texture2D(glow,p-diag).a+
         texture2D(glow,p+other).a+texture2D(glow,p-other).a)*.25;
       vec3 direction=rays*vec3(2.*p-1.,-1.);
       float mu=max(0.,dot(normalize(direction),normalize(vec3(-.10,.52,-1.))));
       float phase=.035+.11*pow(mu,8.)+.22*pow(mu,72.);
       vec3 tint=variant==1?vec3(1.,.14,.085):variant==2?vec3(1.,.67,.36):vec3(.52,.74,1.);
       float visibility=min(softA,z*.029);
       c+=shafts*visibility*phase*tint;
     }
    }
    c*=exposure*(1.-.52*dot(p-.5,p-.5)-.23*radius*radius);
    // A gentle toe holds the blacks. Compress the shoulder by peak channel
    // so hot lanterns keep their amber hue until they reach the white point.
    c*=1.26*(c+.013)/(c+.019);
    float peak=max(max(c.r,c.g),c.b);
    if(peak>.56){
      float mapped=1.-.1936/(peak-.12);
      c=mix(c*(mapped/peak),vec3(mapped),1.-1./(1.+.32*(peak-mapped)));
    }
    // Perceptually-scaled 35mm film grain + triangular dithering (attenuated in
    // linear darks to compensate for sRGB gamma expansion while eliminating sky banding).
    vec2 gCoord=gl_FragCoord.xy+vec2(grainPhase*17.3,grainPhase*31.7);
    float g1=fract(sin(dot(gCoord,vec2(12.9898,78.233)))*43758.5453);
    float g2=fract(sin(dot(gCoord+vec2(25.8,-19.8),vec2(39.346,11.135)))*24634.6345);
    float filmGrain=g1+g2-1.;
    float outLuma=lum(c);
    float grainStrength=.0012+.0065*sqrt(max(outLuma,.004))*(1.-smoothstep(.42,.92,outLuma));
    c=max(vec3(0.),c+filmGrain*grainStrength);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    gl_FragColor.rgb+=(grain-.5)*.009;
   }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), program);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const resolution = new T.Vector2();
  let lastOutW = 0,
    lastOutH = 0;
  let sizedFor: Settings["preset"] | undefined;
  const features = {
    hdr: false,
    temporal: false,
    volumetric: false,
    ao: false,
    upscaled: false,
  };
  function pass(
    material: T.ShaderMaterial,
    output: T.WebGLRenderTarget | null,
  ) {
    quad.material = material;
    renderer.setRenderTarget(output);
    renderer.render(quadScene, ortho);
  }
  let lastYaw = 0,
    lastPitch = 0,
    tracking = false;
  function draw(
    camera: T.PerspectiveCamera,
    s: Settings,
    dt: number,
    walker: Walker | null,
    motion: boolean,
  ) {
    const walking = walker !== null;
    renderer.info.reset();
    features.hdr =
      features.temporal =
      features.volumetric =
      features.ao =
      features.upscaled =
        false;
    light.mipBias.value = 0;
    if (s.original || s.pass !== "beauty") tracking = false;
    if (s.original) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    const reallocate = size !== s.shadows;
    if (reallocate) {
      for (const grid of grids) {
        grid.depthTexture?.dispose();
        grid.dispose();
      }
      grids.length = 0;
      size = s.shadows;
      if (size)
        for (let i = 0; i < 2; i++) {
          const depthTexture = new T.DepthTexture(size, size);
          depthTexture.compareFunction = T.LessEqualCompare;
          depthTexture.magFilter = depthTexture.minFilter = T.LinearFilter;
          grids.push(new T.WebGLRenderTarget(size, size, { depthTexture }));
        }
      light.shadowSize.value = size;
      light.depthNear.value = grids[0]?.depthTexture ?? emptyDepth;
      light.depthFar.value = grids[1]?.depthTexture ?? emptyDepth;
    }
    if (size) {
      if (reallocate || lastSky !== light.variant.value)
        cascade(1, farCenter, 81);
      if (reallocate || anchor.distanceTo(camera.position) > 6) {
        anchor.copy(camera.position);
        cascade(0, anchor, 18);
      }
      lastSky = light.variant.value;
    }
    const inside = inWorkshop(camera.position);
    const u = program.uniforms;
    const aspect2 = camera.aspect ** 2;
    u.lens.value
      .set(aspect2, 1)
      .multiplyScalar(walking ? 1 / (aspect2 + 1) : 0);
    light.lens.value.copy(u.lens.value);
    const shutter = u.shutter.value as T.Vector2;
    const { x: pitch, y: yaw } = camera.rotation;
    u.feetVisible.value =
      bodyReady &&
      walking &&
      pitch - T.MathUtils.degToRad(camera.fov * 0.5) < -1;
    if (walker && u.feetVisible.value) {
      u.soleLeft.value.copy(walker.soles[0].position);
      u.soleRight.value.copy(walker.soles[1].position);
      u.heading.value.set(Math.sin(yaw), Math.cos(yaw));
    }
    shutter.set(0, 0);
    if (walking && motion && tracking) {
      // Short exposure on quick pans only. Keep the centre sharp on each step.
      const rate = 1 / dt;
      const dx = Math.sin(yaw - lastYaw) * Math.cos(pitch) * rate;
      const dy = (lastPitch - pitch) * rate;
      const gain = T.MathUtils.smoothstep(Math.hypot(dx, dy), 0.38, 1.65);
      shutter
        .set(dx / camera.aspect, dy)
        .multiplyScalar(0.0017 * gain)
        .clampLength(0, 0.003);
    }
    tracking = walking && motion && s.pass === "beauty";
    lastPitch = pitch;
    lastYaw = yaw;
    u.aoStrength.value = s.ao;
    // Skip outdoor ground-mist raymarching when deep inside the Workshop
    // looking away from both open doorways (+Z front, -Z rear).
    const fwdZ = -camera.matrixWorld.elements[10];
    const mistOccluded =
      inside &&
      camera.position.z < -11.5 &&
      camera.position.z > -25.5 &&
      Math.abs(fwdZ) < 0.55;
    u.mistStrength.value = mistOccluded ? 0 : s.fog;
    const captureKey = s.sky + (inside ? "room" : "garden");
    if (s.pass === "beauty" && size > 0 && s.reflection >= 0.7) {
      if (captured !== captureKey) {
        light.hasProbe.value = 0;
        light.probeMap.value = null;
        light.lens.value.set(0, 0);
        setOffscreenCasters?.(true, false);
        probe.position.fromArray(inside ? [1, 45, -18] : [-11, 40, 4]);
        probe.update(renderer, scene);
        setOffscreenCasters?.(false, false);
        light.lens.value.copy(u.lens.value);
        captured = captureKey;
      }
      light.probeMap.value = probeTarget.texture;
      light.hasProbe.value = 1;
    } else light.hasProbe.value = 0;
    const exposure = inside ? 1.47 : 1;
    // A still image may only draw once after switching rooms.
    u.exposure.value = light.wind.value
      ? T.MathUtils.damp(u.exposure.value, exposure, 1.75, dt)
      : exposure;
    shafts.value = inside
      ? s.moon * Math.max(0.38, s.fog)
      : s.moon * s.fog * T.MathUtils.smoothstep(s.fog, 0.4, 0.7);
    const accumulate = hdr && s.temporal && light.wind.value > 0;
    if (
      s.pass !== "beauty" ||
      (!walking &&
        !accumulate &&
        !shafts.value &&
        !s.bloom &&
        !s.ao &&
        s.fog <= 0.01 &&
        !inside &&
        !size)
    ) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.getDrawingBufferSize(resolution);
    const [sceneW, sceneH] = sceneRenderSize(
      resolution.x,
      resolution.y,
      s,
      accumulate,
    );
    if (target.width !== sceneW || target.height !== sceneH) {
      target.setSize(sceneW, sceneH);
    }
    if (
      lastOutW !== resolution.x ||
      lastOutH !== resolution.y ||
      sizedFor !== s.preset
    ) {
      lastOutW = resolution.x;
      lastOutH = resolution.y;
      sizedFor = s.preset;
      const sizes = effectSizes(resolution.x, resolution.y, s.preset);
      aoTarget.setSize(...sizes.ao);
      aoHistory.setSize(...sizes.ao);
      mistTarget.setSize(...sizes.mist);
      glow.setSize(...sizes.glow);
      aoPixel.value.set(1 / aoTarget.width, 1 / aoTarget.height);
      mistPixel.value.set(1 / mistTarget.width, 1 / mistTarget.height);
      u.pixel.value.set(1 / resolution.x, 1 / resolution.y);
    }
    const upscaled =
      accumulate && (sceneW < resolution.x || sceneH < resolution.y);
    light.mipBias.value = upscaled
      ? Math.max(-0.75, Math.log2(sceneW / resolution.x))
      : 0;
    u.bloom.value = s.bloom;
    u.grainPhase.value =
      light.wind.value > 0 ? Math.floor(light.clock.value * 24) % 97 : 0;
    u.spatial.value = !accumulate && !(walking && s.preset === "performance");
    u.sharpness.value = upscaled
      ? 0.55
      : accumulate
        ? 0.45
        : s.preset === "performance"
          ? 0
          : 0.25;
    features.hdr = hdr;
    features.temporal = accumulate;
    features.volumetric = shafts.value > 0;
    features.ao = s.ao > 0;
    features.upscaled = upscaled;
    const phase = accumulate
      ? temporal.begin(camera, resolution.x, resolution.y)
      : 0;
    if (!accumulate) temporal.reset();
    renderer.setRenderTarget(target);
    drawScene(camera);
    const frame = accumulate ? temporal.finish(camera, pass) : target.texture;
    highlights.uniforms.frame.value = u.frame.value = frame;
    // Unproject the screen corners to world-space rays of unit view depth.
    const projection = camera.projectionMatrixInverse.elements;
    const basis = rays.value.setFromMatrix4(camera.matrixWorld).elements;
    for (let i = 0; i < 3; i++) {
      basis[i] *= projection[0];
      basis[i + 3] *= projection[5];
    }
    eye.value.copy(camera.position);
    if (s.ao > 0) {
      aoPass.uniforms.projScale.value.set(projection[0], projection[5]);
      aoPass.uniforms.phase.value = phase;
      aoPass.uniforms.sliceCount.value =
        accumulate && s.preset === "balanced" ? 2 : 3;
      aoPass.uniforms.previousAo.value =
        temporal.reprojection.blend.value > 0 ? aoHistory.texture : null;
      pass(aoPass, aoTarget);
      u.aoMap.value = aoTarget.texture;
      if (accumulate) [aoTarget, aoHistory] = [aoHistory, aoTarget];
    }
    const highQualityFx =
      s.preset === "high" || s.preset === "cinematic" || s.preset === "custom";
    if (s.fog > 0.01 && !mistOccluded) {
      mistPass.uniforms.steps.value = highQualityFx ? 16 : 12;
      pass(mistPass, mistTarget);
    }
    highlights.uniforms.bloom.value = s.bloom;
    if (s.bloom > 0 || shafts.value > 0) {
      const { width: gW, height: gH } = glow;
      pass(highlights, glow);
      if (s.bloom > 0) {
        // Dual Kawase bloom pyramid: 5 passes (to 1/32 res) on High/Cinematic/Custom,
        // 3 passes (to 1/16 res) on Balanced for faster integrated-GPU frame times.
        const w1 = Math.max(1, Math.ceil(gW / 2));
        const h1 = Math.max(1, Math.ceil(gH / 2));
        const w2 = Math.max(1, Math.ceil(w1 / 2));
        const h2 = Math.max(1, Math.ceil(h1 / 2));
        kawaseDown1.setSize(w1, h1);
        kawaseDown2.setSize(w2, h2);
        kawaseUp1.setSize(w1, h1);
        kawaseDownPass.uniforms.src.value = glow.texture;
        kawaseDownPass.uniforms.halfPixel.value.set(0.5 / gW, 0.5 / gH);
        pass(kawaseDownPass, kawaseDown1);
        kawaseDownPass.uniforms.src.value = kawaseDown1.texture;
        kawaseDownPass.uniforms.halfPixel.value.set(0.5 / w1, 0.5 / h1);
        pass(kawaseDownPass, kawaseDown2);
        if (highQualityFx) {
          const w3 = Math.max(1, Math.ceil(w2 / 2));
          const h3 = Math.max(1, Math.ceil(h2 / 2));
          kawaseDown3.setSize(w3, h3);
          kawaseUp2.setSize(w2, h2);
          kawaseDownPass.uniforms.src.value = kawaseDown2.texture;
          kawaseDownPass.uniforms.halfPixel.value.set(0.5 / w2, 0.5 / h2);
          pass(kawaseDownPass, kawaseDown3);
          kawaseUpPass.uniforms.src.value = kawaseDown3.texture;
          kawaseUpPass.uniforms.baseTex.value = kawaseDown2.texture;
          kawaseUpPass.uniforms.halfPixel.value.set(0.5 / w2, 0.5 / h2);
          kawaseUpPass.uniforms.blend.value = 0.72;
          pass(kawaseUpPass, kawaseUp2);
          kawaseUpPass.uniforms.src.value = kawaseUp2.texture;
          kawaseUpPass.uniforms.baseTex.value = kawaseDown1.texture;
          kawaseUpPass.uniforms.halfPixel.value.set(0.5 / w1, 0.5 / h1);
          kawaseUpPass.uniforms.blend.value = 0.62;
          pass(kawaseUpPass, kawaseUp1);
        } else {
          kawaseUpPass.uniforms.src.value = kawaseDown2.texture;
          kawaseUpPass.uniforms.baseTex.value = kawaseDown1.texture;
          kawaseUpPass.uniforms.halfPixel.value.set(0.5 / w1, 0.5 / h1);
          kawaseUpPass.uniforms.blend.value = 0.74;
          pass(kawaseUpPass, kawaseUp1);
        }
      }
    }
    pass(program, null);
  }
  return {
    draw,
    features,
    canUpscale: hdr,
    renderSize: () => ({ width: target.width, height: target.height }),
    compileSurfaces(root: T.Object3D, camera: T.Camera) {
      // Three keys programs by output colour space. Queue the linear-target
      // variants used by the forward pass, then restore the target immediately
      // so ongoing frames can draw while the Workshop finishes compiling.
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      try {
        return renderer.compileAsync(root, camera, scene);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    setGroundMist(map: T.DataTexture) {
      const prev = mistPass.uniforms.groundMap.value as T.DataTexture;
      if (prev && prev !== emptyGround && prev !== map) prev.dispose();
      mistPass.uniforms.groundMap.value = map;
    },
    warmBody(root: T.Group) {
      // Draw once to the scene's linear target while loading. A compile alone
      // leaves the boot maps and vertex buffers to upload on the first glance down.
      const preview = new T.PerspectiveCamera(60, 1, 0.055, 10);
      preview.position.z = 3;
      preview.layers.set(2);
      renderer.setRenderTarget(target);
      try {
        renderer.render(root, preview);
        bodyReady = true;
      } finally {
        renderer.setRenderTarget(null);
      }
    },
    resetHistory() {
      tracking = false;
      temporal.reset();
    },
    invalidate(refreshProbe = false) {
      tracking = false;
      temporal.reset();
      if (refreshProbe) captured = "";
      anchor.x = Infinity;
      lastSky = -1;
    },
    dispose() {
      for (const grid of grids) {
        grid.depthTexture?.dispose();
        grid.dispose();
      }
      emptyDepth.dispose();
      depth.dispose();
      cameraDepth.dispose();
      probeTarget.dispose();
      target.depthTexture?.dispose();
      target.dispose();
      temporal.dispose();
      aoTarget.dispose();
      aoHistory.dispose();
      aoPass.dispose();
      const gm = mistPass.uniforms.groundMap.value as T.DataTexture;
      if (gm && gm !== emptyGround) gm.dispose();
      emptyGround.dispose();
      mistTarget.dispose();
      mistPass.dispose();
      glow.dispose();
      kawaseDown1.dispose();
      kawaseDown2.dispose();
      kawaseDown3.dispose();
      kawaseUp2.dispose();
      kawaseUp1.dispose();
      kawaseDownPass.dispose();
      kawaseUpPass.dispose();
      highlights.dispose();
      quad.geometry.dispose();
      program.dispose();
    },
  };
}
