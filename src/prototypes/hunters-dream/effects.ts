import * as T from "three";
import type { Settings } from "./graphics";
import { temporalResolve } from "./temporal";
import { fieldShader } from "./radiance";
import type { Lighting } from "./surfaces";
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
) {
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide });
  depth.colorWrite = false;
  const sun = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
  sun.layers.enable(1);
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
    sun.position.copy(center).add(new T.Vector3(-10, 52, -100));
    sun.lookAt(center);
    sun.updateProjectionMatrix();
    sun.updateMatrixWorld();
    const projection = i ? light.cascadeFar : light.cascadeNear;
    projection.value.multiplyMatrices(
      sun.projectionMatrix,
      sun.matrixWorldInverse,
    );
    const skip: T.Mesh[] = [];
    scene.traverseVisible((obj) => {
      if (
        obj instanceof T.Mesh &&
        (obj.material.transparent ||
          obj.material.uniforms?.cutout?.value > 0 ||
          (obj.material.uniforms?.kind?.value > 0 &&
            obj.material.uniforms?.kind?.value <= 5))
      )
        skip.push(obj);
    });
    for (const m of skip) m.visible = false;
    scene.overrideMaterial = depth;
    renderer.setRenderTarget(grid);
    renderer.render(scene, sun);
    scene.overrideMaterial = null;
    for (const m of skip) m.visible = true;
    renderer.setRenderTarget(null);
  }
  const probeTarget = new T.WebGLCubeRenderTarget(64, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const probe = new T.CubeCamera(0.2, 4200, probeTarget);
  probe.layers.enable(1);
  let captured = "";
  // Preserve bright emissive values through the blur. Use the sRGB8 path
  // on devices without renderable floating point color buffers.
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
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
  // Blur highlights before compositing. Directly adding offset copies of
  // the full-resolution image leaves multiple outlines around the moon.
  const glow = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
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
        float span=min(z*length(ray),46.);
        vec3 stepRay=normalize(ray)*(span/12.);
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        vec3 p=eye+stepRay*jitter;
        float optical=0.;
        for(int i=0;i<12;++i){
          float density=1.-smoothstep(37.,54.,p.y);
          if(mist>.91){
            vec2 drift=vec2(.022,-.013)*clock;
            float wisps=textureLod(turbulence,(p.xz+drift)*.028,3.).a;
            density*=1.+(wisps-.5)*1.55;
          }
          optical+=lightAt(p).r*density;
          p+=stepRay;
        }
        return optical*span/(12.*46.);
      }
      void main() {
        vec2 stride = 4.5 / vec2(textureSize(frame, 0));
        vec3 sum = vec3(0.);
        float total = 0.;
        if(bloom>0.)for(int y = -2; y <= 2; ++y) {
          for(int x = -2; x <= 2; ++x) {
            vec2 offset = vec2(x, y);
            vec3 c = texture2D(frame, coord + offset * stride).rgb;
            float weight = exp(-.32 * dot(offset, offset));
            float luma = dot(c, vec3(.2126, .7152, .0722));
            sum += min(c,vec3(1.8)) * smoothstep(.19, .78, luma) * weight;
            total += weight;
          }
        }
        gl_FragColor = vec4(sum / max(total,1.), scatter());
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
      contact: { value: 0 },
      eye,
      soleLeft: { value: new T.Vector3() },
      soleRight: { value: new T.Vector3() },
      heading: { value: new T.Vector2() },
      feetVisible: { value: false },
      spatial: { value: true },
      frame: { value: target.texture },
      glow: { value: glow.texture },
      pixel: { value: new T.Vector2() },
      bloom: { value: 0 },
      exposure: { value: 1 },
      lens: { value: new T.Vector2() },
      shutter: { value: new T.Vector2() },
      burn: { value: 0 },
      clock: light.clock,
    },
    vertexShader,
    fragmentShader: `
   uniform sampler2D frame,depth,glow;
   uniform float contact,shafts;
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
   varying vec3 ray;
   float distanceAt(vec2 uv){return .055/max(.000013,1.-texture2D(depth,uv).r);}
   float darkening(vec2 uv,float center){
     float stepZ=center-distanceAt(uv);
     return smoothstep(.012,.12,stepZ)*(1.-smoothstep(.13,.58,stepZ));
   }
   uniform vec2 pixel,lens,shutter;
   uniform mat3 rays;
   uniform float bloom,exposure,clock,burn;
   varying vec2 coord;
   float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
   void main(){
    // Round the outer field of a wide action lens. Apply the same remap to
    // color, glow and depth after temporal reprojection, keeping all taps in frame.
    vec2 ndc=2.*coord-1.;
    float radius=dot(ndc*ndc,lens);
    vec2 p=coord+.065*ndc*(radius-lens.x-lens.y);
    vec3 c=texture2D(frame,p).rgb;
    if(burn>0.&&c.r>c.b*1.75){
      p.x+=sin(p.y*170.+clock*4.)*pixel.x*1.8*smoothstep(.12,.6,c.r);
      c=texture2D(frame,p).rgb;
    }
    if(spatial){
      vec2 h=vec2(pixel.x,0.),v=vec2(0.,pixel.y);
      vec3 a=texture2D(frame,p+h).rgb,b=texture2D(frame,p-h).rgb,e=texture2D(frame,p+v).rgb,f=texture2D(frame,p-v).rgb;
      vec2 grad=abs(vec2(lum(a-b),lum(e-f)));
      vec3 along=grad.x>grad.y?e+f:a+b;
      float edge=smoothstep(.035,.21,max(grad.x,grad.y));
      vec3 residual=c-.25*(a+b+e+f);
      c+=clamp(residual,-c*.36,c*.36)*(.36*(1.-edge));
      c=mix(c,along*.5,.43*edge);
    }
    if(dot(shutter,shutter)>0.){
      vec3 trail=texture2D(frame,p-shutter).rgb+texture2D(frame,p+shutter).rgb;
      c=mix(c,trail*.5,.46);
    }
    if(feetVisible){
      float depthZ=distanceAt(p);
      if(depthZ<2.3){
        vec3 point=eye+(rays*vec3(2.*p-1.,-1.))*depthZ;
        c*=(1.-footprint(point,soleLeft))*(1.-footprint(point,soleRight));
      }
    }
    if(contact>.5){
      float z=distanceAt(p);
      if(z<27.){
       vec2 delta=pixel*clamp(55./z,2.,18.);
       float occlusion=0.;
       for(int i=0;i<8;i++){
        float angle=float(i)*2.4;
        occlusion+=darkening(p+vec2(sin(angle),cos(angle))*delta*(.2+.1*float(i)),z);
       }
       c*=1.-.045*occlusion;
      }
    }
    if(bloom>0.||shafts>0.){
     vec2 diag=3.5*pixel,other=vec2(diag.x,-diag.y);
     vec4 soft=(texture2D(glow,p+diag)+texture2D(glow,p-diag)+
       texture2D(glow,p+other)+texture2D(glow,p-other))*.25;
     c+=bloom*1.24*soft.rgb;
     vec3 direction=rays*vec3(2.*p-1.,-1.);
     float mu=max(0.,dot(normalize(direction),normalize(vec3(-.10,.52,-1.))));
     float phase=.035+.11*pow(mu,8.)+.22*pow(mu,72.);
     vec3 tint=variant==1?vec3(1.,.14,.085):variant==2?vec3(1.,.67,.36):vec3(.52,.74,1.);
     float visibility=min(soft.a,distanceAt(p)*.029);
     c+=shafts*visibility*phase*tint;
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
  const features = { hdr: false, temporal: false, volumetric: false };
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
    features.hdr = features.temporal = features.volumetric = false;
    if (s.original || s.pass !== "beauty") tracking = false;
    if (s.original) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    const reallocate = size !== s.shadows;
    if (reallocate) {
      for (const target of grids) target.dispose();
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
        cascade(1, new T.Vector3(12, 36, -4), 81);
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
    u.contact.value = +(size > 0);
    const captureKey = s.sky + (inside ? "room" : "garden");
    if (s.pass === "beauty" && size > 0 && s.reflection >= 0.7) {
      if (captured !== captureKey) {
        light.hasProbe.value = 0;
        light.probeMap.value = null;
        probe.position.fromArray(inside ? [1, 45, -18] : [-11, 40, 4]);
        probe.update(renderer, scene);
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
    shafts.value = s.moon * s.fog * T.MathUtils.smoothstep(s.fog, 0.4, 0.7);
    const accumulate = hdr && s.temporal && light.wind.value > 0;
    if (
      s.pass !== "beauty" ||
      (!walking &&
        !accumulate &&
        !shafts.value &&
        !s.bloom &&
        s.sky !== "fire" &&
        !inside &&
        !size)
    ) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.getDrawingBufferSize(resolution);
    target.setSize(resolution.x, resolution.y);
    u.pixel.value.set(1 / resolution.x, 1 / resolution.y);
    u.bloom.value = s.bloom;
    u.burn.value = Number(s.sky === "fire");
    u.spatial.value = !accumulate && !(walking && s.preset === "performance");
    features.hdr = hdr;
    features.temporal = accumulate;
    features.volumetric = shafts.value > 0;
    if (accumulate) temporal.begin(camera);
    else temporal.reset();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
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
    highlights.uniforms.bloom.value = s.bloom;
    if (s.bloom > 0 || shafts.value > 0) {
      glow.setSize(Math.ceil(resolution.x / 4), Math.ceil(resolution.y / 4));
      pass(highlights, glow);
    }
    pass(program, null);
  }
  return {
    draw,
    features,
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
      grids.forEach((g) => g.dispose());
      emptyDepth.dispose();
      depth.dispose();
      probeTarget.dispose();
      target.dispose();
      temporal.dispose();
      glow.dispose();
      highlights.dispose();
      quad.geometry.dispose();
      program.dispose();
    },
  };
}
