import * as T from "three";
import type { Lighting } from "./surfaces";
import type { Settings } from "./graphics";

export function atmosphere(scene: T.Scene, light: Lighting) {
  const group = new T.Group();
  const sheets: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>[] = [];
  // Billboard instances share geometry. World-space seed and height keep nearby
  // flames independent and let the smoke drift away from the roof line.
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
      blending: type === 2 ? T.NormalBlending : T.AdditiveBlending,
      vertexShader: `
      attribute vec4 origin;
      varying vec2 coord;
      varying float seed,phase,halo;
      uniform float clock;
      uniform int layer;
      void main(){
       coord=uv;
       seed=fract(dot(origin.xyz,vec3(.231,.528,.797)));
       phase=fract(seed+clock*(.115+.08*seed));
       vec3 p=origin.xyz;
       float scale=origin.w;
       if(layer==2||layer==3){
        float lift=phase*(10.+7.*seed);
        p+=vec3(phase*phase*6.+.75*sin(lift+seed*8.)*phase,lift,sin(seed*23.+phase*4.)*phase*2.);
        if(layer==2)scale*=1.+phase;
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
       if(layer==0)view.z+=.13;
       view.xy+=position.xy*scale*vec2(1.,layer==1||layer==5?2.:1.);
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
        float t=clock*3.1+seed*33.;
        vec4 c=vec4(1.,.42,.095,pow(edge,4.)*power*halo*(.19+.028*sin(t*2.)));
        if(layer==1){
          // Two rising scales of turbulence stretch along the flame, with
          // independent phase and drift for every instanced sheet.
          float h=coord.y;
          vec2 flow=vec2(q.x*.24,h*.61-clock*(.39+.17*seed))+vec2(seed,seed*5.);
          float bend=eddy(flow*.39);
          flow.x+=bend*.13;
          float detail=eddy(flow)+.48*eddy(flow*2.35+seed);
          float x=q.x-.23*h*h+bend*h*1.18+.23*detail;
          float fire=1.-1.08*h-1.32*abs(x)+(.29+.54*h)*detail;
          float plume=smoothstep(.02,.27,fire);
          float hot=smoothstep(.19,.82,fire);
          vec3 emission=mix(vec3(1.35,.092,.012),vec3(3.1,1.28,.24),hot);
          c=vec4(emission,edge*(plume*(.46+.34*hot)+.064*edge));
        }
        if(layer==2){
          vec2 flow=coord*.51+vec2(seed*3.+.02*clock,seed-.08*clock);
          float cloud=eddy(flow*.52)+.56*eddy(flow*1.27);
          vec3 soot=mix(vec3(.032,.027,.031),vec3(.28,.073,.018),pow(1.-phase,4.));
          c=vec4(soot,edge*edge*sin(3.14*phase)*smoothstep(-.34,.29,cloud)*.71);
        }
        if(layer==3)c=vec4(3.,.63,.065,edge*sin(3.14*phase));
        if(layer==4)c=vec4(.97,.91,.78,edge*sin(3.14*phase)*.49);
        if(layer==5){
          float core=exp(-3.8*dot(q,q))*(.98+.075*sin(t*2.));
          c=vec4(7.,3.3,.85,core*edge*power);
        }
        gl_FragColor=c;
        #include <colorspace_fragment>
      }`,
    });
    const mesh = new T.Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4 - type;
    group.add(mesh);
    sheets.push(mesh);
  }
  let seed = 2341;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const batch = (n: number, f: (i: number) => number[]) =>
    Array.from({ length: n }, (_, i) => f(i));
  const roof = () => [rand() * 8 - 3, 49 + rand() * 3, -9 - rand() * 19];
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
  layer(1, [
    ...batch(67, () => [...roof(), 1.35 + rand() * 3.65]),
    ...batch(15, () => [
      rand() * 7 - 2.5,
      45 + rand() * 3,
      -8.68,
      1 + rand() * 1.3,
    ]),
  ]);
  layer(
    2,
    batch(46, () => [...roof(), 4 + rand() * 3]),
  );
  layer(
    3,
    batch(340, () => [...roof(), 0.015 + rand() * 0.053]),
  );
  layer(4, [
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
  scene.add(group);
  return {
    update(s: Settings) {
      group.visible = !s.original && s.pass === "beauty";
      for (let i = 1; i < 4; i++) sheets[i].visible = s.sky === "fire";
      sheets[4].visible = s.animate;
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
