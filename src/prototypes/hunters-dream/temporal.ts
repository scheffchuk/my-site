import * as T from "three";

// Centred Halton samples. Each offset is measured in pixels of the full-size
// target, so the projected geometry moves by less than half a pixel.
const jitter = [
  [0, -1 / 6],
  [-1 / 4, 1 / 6],
  [1 / 4, -7 / 18],
  [-3 / 8, -1 / 18],
  [1 / 8, 5 / 18],
  [-1 / 8, -5 / 18],
  [3 / 8, 1 / 18],
  [0, 7 / 18],
];

export function temporalResolve(source: T.WebGLRenderTarget) {
  const history = () =>
    new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthBuffer: false,
    });
  let previous = history(),
    current = history(),
    frame = 0;
  const viewProjection = new T.Matrix4();
  const saved = new T.Matrix4();
  const inverse = new T.Matrix4();
  const projection = new T.Matrix4();

  const resolve = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      frame: { value: source.texture },
      depth: { value: source.depthTexture },
      history: { value: previous.texture },
      toPrevious: { value: new T.Matrix4() },
      blend: { value: 0 },
    },
    vertexShader: `
      varying vec2 coord;
      void main(){ coord=uv;gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader: `
      uniform sampler2D frame,depth,history;
      uniform mat4 toPrevious;
      uniform float blend;
      varying vec2 coord;
      void main(){
        float z=texture2D(depth,coord).r;
        float distanceZ=.055/(1.-z*(1.-.055/4200.));
        vec3 now=texture2D(frame,coord).rgb;
        vec4 clip=toPrevious*vec4(2.*coord-1.,2.*z-1.,1.);
        vec2 prior=.5+.5*clip.xy/max(.0001,clip.w);
        // Reject points behind the old camera and newly exposed surfaces.
        float weight=blend;
        if(clip.w<=0.||any(greaterThan(abs(prior-.5),vec2(.5)))){
          weight=0.;
        }
        vec4 old=texture2D(history,prior);
        float predicted=max(.001,clip.w*distanceZ);
        float error=abs(old.a-predicted)/predicted;
        float travel=length((prior-coord)*vec2(textureSize(frame,0)));
        float motion=smoothstep(.1,2.,travel);
        weight*=1.-motion*max(.36,smoothstep(.015,.075,error));

        // Clamp to this frame's neighbourhood. Moving foliage, sparks and
        // emissive highlights can change even if the camera is stationary.
        vec2 stepUV=1./vec2(textureSize(frame,0));
        vec2 h=vec2(stepUV.x,0.),v=vec2(0.,stepUV.y);
        vec3 a=texture2D(frame,coord+h).rgb,b=texture2D(frame,coord-h).rgb;
        vec3 c=texture2D(frame,coord+v).rgb,d=texture2D(frame,coord-v).rgb;
        vec3 low=min(now,min(min(a,b),min(c,d)));
        vec3 high=max(now,max(max(a,b),max(c,d)));
        vec3 clipped=clamp(old.rgb,low,high);
        vec3 diff=abs(clipped-now);
        float change=dot(diff,vec3(.2126,.7152,.0722));
        weight*=1.-.55*smoothstep(.13,.58,change);
        // Sharpen only the new sample to avoid feeding contrast back into itself.
        vec3 residual=now-.25*(a+b+c+d);
        vec3 sharp=now+.29*clamp(residual,-now*.3,now*.3);
        gl_FragColor=vec4(mix(sharp,clipped,weight),distanceZ);
      }
    `,
  });
  function begin(camera: T.PerspectiveCamera) {
    if (source.width !== previous.width || source.height !== previous.height) {
      previous.setSize(source.width, source.height);
      current.setSize(source.width, source.height);
      frame = 0;
    }
    projection.copy(camera.projectionMatrix);
    const offset = jitter[frame % jitter.length];
    camera.projectionMatrix.elements[8] += (2 * offset[0]) / source.width;
    camera.projectionMatrix.elements[9] += (2 * offset[1]) / source.height;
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
  }
  function dispose() {
    previous.dispose();
    current.dispose();
    resolve.dispose();
  }
  return { begin, finish, reset, dispose };
}
