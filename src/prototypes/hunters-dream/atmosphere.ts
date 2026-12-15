import * as T from "three";
import type { Lighting } from "./surfaces";
import type { Settings } from "./graphics";

export function atmosphere(scene: T.Scene, light: Lighting) {
  const group = new T.Group();
  const sheets: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>[] = [];
  // Billboard instances share geometry for lantern glows/cores, drifting dust
  // motes, and the Workshop fireplace hearth.
  function layer(type: number, points: number[][]) {
    const geo = new T.InstancedBufferGeometry();
    const plane = new T.PlaneGeometry(1, 1);
    geo.index = plane.index;
    geo.attributes = plane.attributes;
    geo.setAttribute(
      "origin",
      new T.InstancedBufferAttribute(new Float32Array(points.flat()), 4),
    );
    geo.instanceCount = points.length;
    const material = new T.ShaderMaterial({
      uniforms: {
        clock: light.clock,
        layer: { value: type },
        power: light.heat,
        turbulence: light.grainMap,
      },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
      attribute vec4 origin;
      varying vec2 coord;
      varying float seed,phase,halo;
      uniform float clock;
      uniform int layer;
      void main(){
       coord=uv;
       seed=fract(dot(origin.xyz,vec3(.231,.528,.797)));
       phase=fract(seed+clock*(layer==8?.28+.18*seed:.115+.08*seed));
       vec3 p=origin.xyz;
       float scale=origin.w;
       if(layer==8){
        float lift=phase*(.55+.55*seed);
        p+=vec3(-.06*sin(clock*3.4+seed*19.)*phase,lift,.12*cos(clock*2.8+seed*27.)*phase);
       }
       if(layer==4){
         p.y+=1.5*phase;p.x+=sin(clock*.6+seed*12.)*.37;
         p.z+=cos(clock*.45+seed*31.)*.4;
       }
       vec4 view=modelViewMatrix*vec4(p,1.);
       if(layer==4)scale*=smoothstep(.4,2.,-view.z);
       // The broad glow sits just ahead of the frame. Depth testing keeps
       // the bright core behind the lantern's individual metal bars.
       halo=mix(.14,1.,smoothstep(.6,3.5,-view.z));
       if(layer==0||layer==6)view.z+=.13;
       view.xy+=position.xy*scale*vec2(1.,layer==5||layer==7?2.:1.);
       gl_Position=projectionMatrix*view;
      }`,
      fragmentShader: `
      varying vec2 coord;
      varying float seed,phase,halo;
      uniform float clock,power;
      uniform sampler2D turbulence;
      uniform int layer;
      float eddy(vec2 uv){
        return texture2D(turbulence,uv).a-.5;
      }
      void main(){
        vec2 q=coord*2.-1.;
        float edge=max(0.,1.-dot(q,q));
        float edge2=edge*edge;
        float t=clock*3.1+seed*33.;
        vec4 c=vec4(1.,.42,.095,edge2*edge2*power*halo*(.19+.028*sin(t*2.)));
        if(layer==7){
          // Two rising scales of turbulence stretch along the brazier flame,
          // with independent phase and drift for every instanced sheet.
          float h=coord.y;
          float speed=.62+.22*seed;
          vec2 flow=vec2(q.x*.24,h*.61-clock*speed)+vec2(seed,seed*5.);
          float bend=eddy(flow*.39);
          flow.x+=bend*.13;
          float detail=eddy(flow)+.48*eddy(flow*2.35+seed);
          float x=q.x-.11*h*h+bend*h*.72+.23*detail;
          float fire=1.-1.08*h-1.32*abs(x)+(.29+.54*h)*detail;
          float plume=smoothstep(.02,.27,fire);
          float hot=smoothstep(.19,.82,fire);
          vec3 emission=mix(vec3(1.2,.095,.01),vec3(2.25,.76,.13),hot);
          c=vec4(emission,edge*(plume*(.46+.34*hot)+.064*edge)*power*.44);
        }
        if(layer==4)c=vec4(.97,.91,.78,edge*sin(3.14*phase)*.49);
        if(layer==5){
          float core=exp(-3.8*dot(q,q))*(.98+.075*sin(t*2.));
          c=vec4(7.,3.3,.85,core*edge*power);
        }
        if(layer==6){
          float pulse=.88+.12*sin(t*2.1)+.06*cos(t*4.3);
          c=vec4(1.25,.40,.07,pow(edge,3.2)*power*pulse*.18);
        }
        if(layer==8){
          c=vec4(3.2,.72,.10,edge*sin(3.14*phase)*power*.85);
        }
        gl_FragColor=c;
        #include <colorspace_fragment>
      }`,
    });
    const mesh = new T.Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4 - Math.min(type, 4);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    sheets.push(mesh);
    return mesh;
  }
  let seed = 2341;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const batch = (n: number, f: (i: number) => number[]) =>
    Array.from({ length: n }, (_, i) => f(i));
  // Centres of the eight window cutouts in the Blender lamp meshes.
  const lamps = [
    [-17.378, 38.263, 8.906],
    [-9.972, 38.285, -11.082],
    [-7.88, 39.568, -3.01],
    [3.839, 44.609, -21.48],
    [-0.757, 44.559, -16.444],
    [4.797, 45.651, -13.733],
    [-4.905, 46.029, -20.049],
    [-5.112, 45.998, -25.707],
  ];
  layer(
    0,
    lamps.map((p) => [...p, 0.88]),
  );
  const motes = layer(4, [
    ...batch(80, () => [
      -3 + rand() * 8,
      43.1 + rand() * 3,
      -10 - rand() * 16,
      0.018,
    ]),
    ...batch(190, () => [
      18 + rand() * 37,
      29 + rand() * 6,
      -12 + rand() * 33,
      0.045,
    ]),
  ]);
  layer(
    5,
    lamps.map((p) => [...p, 0.135]),
  );
  // Workshop fireplace hearth: warm glow halo, dancing brazier flames, and rising embers.
  layer(6, [
    [4.88, 44.08, -18.38, 0.85],
    [4.92, 44.04, -18.56, 0.62],
    [4.92, 44.04, -18.2, 0.62],
  ]);
  layer(
    7,
    batch(10, (i) => {
      const u = (i + 0.5) / 10;
      const z = -18.68 + u * 0.6 + (rand() - 0.5) * 0.06;
      const edge = 1 - Math.abs(u * 2 - 1);
      return [
        4.84 + rand() * 0.16,
        43.96 + rand() * 0.08 + edge * 0.05,
        z,
        0.16 + edge * 0.14 + rand() * 0.06,
      ];
    }),
  );
  const hearthEmbers = layer(
    8,
    batch(20, () => [
      4.8 + rand() * 0.2,
      43.96 + rand() * 0.14,
      -18.68 + rand() * 0.6,
      0.011 + rand() * 0.011,
    ]),
  );
  group.matrixAutoUpdate = false;
  group.updateMatrix();
  scene.add(group);
  return {
    update(s: Settings) {
      group.visible = !s.original && s.pass === "beauty";
      motes.visible = s.animate;
      hearthEmbers.visible = s.animate;
    },
    dispose() {
      scene.remove(group);
      for (const m of sheets) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
  };
}
