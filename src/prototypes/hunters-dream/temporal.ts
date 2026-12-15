import * as T from "three";

// Centred Halton(2, 3) sub-pixel offsets in internal render-pixel units.
// Native 1:1 TAA cycles the first 8 entries; TAAU cycles all 16 so sub-pixel
// samples evenly populate the full-resolution output grid.
const jitter = [
  [0, -1 / 6],
  [-1 / 4, 1 / 6],
  [1 / 4, -7 / 18],
  [-3 / 8, -1 / 18],
  [1 / 8, 5 / 18],
  [-1 / 8, -5 / 18],
  [3 / 8, 1 / 18],
  [0, 7 / 18],
  [-7 / 16, -25 / 54],
  [1 / 16, -7 / 54],
  [-3 / 16, 11 / 54],
  [5 / 16, -19 / 54],
  [-5 / 16, -1 / 54],
  [3 / 16, 17 / 54],
  [-1 / 16, -13 / 54],
  [7 / 16, 5 / 54],
];

export function temporalResolve(source: T.WebGLRenderTarget) {
  const history = () =>
    new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthBuffer: false,
    });
  let previous = history(),
    current = history(),
    frame = 0,
    lastSourceWidth = 0,
    lastSourceHeight = 0;
  const viewProjection = new T.Matrix4();
  const saved = new T.Matrix4();
  const inverse = new T.Matrix4();
  const projection = new T.Matrix4();
  // GTAO resolves after scene colour. Reuse the same unjittered transform and
  // history validity so the two histories agree on camera cuts and resizes.
  const reprojection = {
    toPrevious: { value: new T.Matrix4() },
    blend: { value: 0 },
  };
  const jitterUv = { value: new T.Vector2() };
  const historyPixel = { value: new T.Vector2(1, 1) };
  const upscaling = { value: 0 };

  const resolve = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      frame: { value: source.texture },
      depth: { value: source.depthTexture },
      history: { value: previous.texture },
      jitterUv,
      historyPixel,
      upscaling,
      ...reprojection,
    },
    vertexShader: `
      varying vec2 coord;
      void main(){ coord=uv;gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader: `
      uniform sampler2D frame,depth,history;
      uniform mat4 toPrevious;
      uniform float blend,upscaling;
      uniform vec2 jitterUv,historyPixel;
      varying vec2 coord;
      float linearDepth(float z){
        return .055/(1.-z*(1.-.055/4200.));
      }
      // 5-tap Catmull-Rom reconstruction keeps the upscaled history crisp
      // across sub-pixel camera motion instead of softening like bilinear.
      vec3 sampleHistoryBicubic(vec2 uv){
        vec2 texSize=1./historyPixel;
        vec2 pos=uv*texSize;
        vec2 tc1=floor(pos-.5)+.5;
        vec2 f=pos-tc1;
        vec2 f2=f*f;
        vec2 f3=f2*f;
        vec2 w0=f2-.5*(f3+f);
        vec2 w1=1.5*f3-2.5*f2+1.;
        vec2 w3=.5*(f3-f2);
        vec2 w2=1.-w0-w1-w3;
        vec2 w12=w1+w2;
        vec2 tc0=(tc1-1.)*historyPixel;
        vec2 tc3=(tc1+2.)*historyPixel;
        vec2 tc12=(tc1+w2/max(w12,vec2(.0001)))*historyPixel;
        vec3 res=
          texture2D(history,vec2(tc12.x,tc0.y)).rgb*(w12.x*w0.y)+
          texture2D(history,vec2(tc0.x,tc12.y)).rgb*(w0.x*w12.y)+
          texture2D(history,vec2(tc12.x,tc12.y)).rgb*(w12.x*w12.y)+
          texture2D(history,vec2(tc3.x,tc12.y)).rgb*(w3.x*w12.y)+
          texture2D(history,vec2(tc12.x,tc3.y)).rgb*(w12.x*w3.y);
        float norm=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
        return max(vec3(0.),res/max(.0001,norm));
      }
      void main(){
        vec2 srcSize=vec2(textureSize(frame,0));
        vec2 stepUV=1./srcSize;
        vec2 h=vec2(stepUV.x,0.),v=vec2(0.,stepUV.y);
        bool up=upscaling>.5;
        vec2 srcUv=up
          ?clamp(coord+jitterUv,stepUV*.5,1.-stepUV*.5)
          :coord;
        float z=texture2D(depth,srcUv).r;
        float zRef=z;
        if(up){
          // Dilate closest depth across the 5-tap cross so thin foreground
          // edges (iron gates, twigs, foliage) reproject cleanly at 4K.
          zRef=min(z,min(
            min(texture2D(depth,srcUv+h).r,texture2D(depth,srcUv-h).r),
            min(texture2D(depth,srcUv+v).r,texture2D(depth,srcUv-v).r)
          ));
        }
        float distanceZ=linearDepth(z);
        float refZ=linearDepth(zRef);
        vec3 now=texture2D(frame,srcUv).rgb;
        vec4 clip=toPrevious*vec4(2.*coord-1.,2.*zRef-1.,1.);
        vec2 prior=.5+.5*clip.xy/max(.0001,clip.w);

        float weight=blend;
        if(up){
          // Weight each output pixel by how close this frame's jittered
          // render sample landed to it; off-centre hits rely more on history.
          vec2 sub=fract(srcUv*srcSize)-.5;
          float proximity=exp(-2.8*dot(sub,sub));
          weight=mix(min(blend*1.08,.91),min(blend*.96,.82),proximity);
        }
        // Reject points behind the old camera and newly exposed surfaces.
        if(clip.w<=0.||any(greaterThan(abs(prior-.5),vec2(.5)))){
          weight=0.;
        }
        vec4 oldBilinear=texture2D(history,prior);
        vec3 oldColor=up&&weight>0.?sampleHistoryBicubic(prior):oldBilinear.rgb;
        float predicted=max(.001,clip.w*refZ);
        float error=abs(oldBilinear.a-predicted)/predicted;
        float travel=length((prior-coord)*(up?1./historyPixel:srcSize));
        float motion=smoothstep(.1,2.,travel);
        weight*=1.-motion*max(.36,smoothstep(.015,.075,error));

        // Clamp to this frame's neighbourhood. Moving foliage, sparks and
        // emissive highlights can change even if the camera is stationary.
        vec3 a=texture2D(frame,srcUv+h).rgb,b=texture2D(frame,srcUv-h).rgb;
        vec3 c=texture2D(frame,srcUv+v).rgb,d=texture2D(frame,srcUv-v).rgb;
        vec3 low=min(now,min(min(a,b),min(c,d)));
        vec3 high=max(now,max(max(a,b),max(c,d)));
        if(up){
          // Allow slight sub-pixel headroom so reconstructed 4K detail
          // is not crushed back down to the lower-res neighbourhood.
          vec3 pad=(high-low)*.08;
          low=max(vec3(0.),low-pad);
          high+=pad;
        }
        vec3 clipped=clamp(oldColor,low,high);
        vec3 diff=abs(clipped-now);
        float change=dot(diff,vec3(.2126,.7152,.0722));
        weight*=1.-.55*smoothstep(.13,.58,change);
        // Sharpen only the new sample to avoid feeding contrast back into itself.
        vec3 residual=now-.25*(a+b+c+d);
        vec3 sharp=now+(up?.34:.29)*clamp(residual,-now*.3,now*.3);
        gl_FragColor=vec4(mix(sharp,clipped,weight),distanceZ);
      }
    `,
  });
  function begin(
    camera: T.PerspectiveCamera,
    outputWidth = source.width,
    outputHeight = source.height,
  ) {
    if (
      outputWidth !== previous.width ||
      outputHeight !== previous.height ||
      source.width !== lastSourceWidth ||
      source.height !== lastSourceHeight
    ) {
      previous.setSize(outputWidth, outputHeight);
      current.setSize(outputWidth, outputHeight);
      historyPixel.value.set(1 / outputWidth, 1 / outputHeight);
      lastSourceWidth = source.width;
      lastSourceHeight = source.height;
      frame = 0;
    }
    const isUpscaling =
      outputWidth > source.width || outputHeight > source.height;
    upscaling.value = isUpscaling ? 1 : 0;
    projection.copy(camera.projectionMatrix);
    const period = isUpscaling ? jitter.length : 8;
    const offset = jitter[frame % period];
    camera.projectionMatrix.elements[8] += (2 * offset[0]) / source.width;
    camera.projectionMatrix.elements[9] += (2 * offset[1]) / source.height;
    // Adding +2*offset/size to P[8,9] shifts projected NDC by -2*offset/size
    // (because w = -z), so unjittered world points land at coord - offset/size.
    jitterUv.value.set(-offset[0] / source.width, -offset[1] / source.height);
    // Visit all eight angular strata without rotating by just one stratum per frame.
    return ((frame * 5) % 8) / 8;
  }
  function finish(
    camera: T.PerspectiveCamera,
    pass: (material: T.ShaderMaterial, target: T.WebGLRenderTarget) => void,
  ) {
    // The accumulated image lives at pixel centres. Reproject between the
    // two unjittered grids to avoid blurring a stationary view every frame.
    camera.projectionMatrix.copy(projection);
    viewProjection.multiplyMatrices(projection, camera.matrixWorldInverse);
    inverse.copy(viewProjection).invert();
    resolve.uniforms.toPrevious.value.multiplyMatrices(saved, inverse);
    resolve.uniforms.blend.value = Math.min(frame / (frame + 1), 0.84);
    resolve.uniforms.history.value = previous.texture;
    pass(resolve, current);
    saved.copy(viewProjection);
    [previous, current] = [current, previous];
    frame++;
    return previous.texture;
  }
  function reset() {
    frame = 0;
    reprojection.blend.value = 0;
  }
  function dispose() {
    previous.dispose();
    current.dispose();
    resolve.dispose();
  }
  return { begin, finish, reset, dispose, reprojection };
}
