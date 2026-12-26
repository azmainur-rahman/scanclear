"use client";
/* eslint-disable react-hooks/immutability -- three.js objects are updated in the render loop by design */
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { brainPoints } from "@/lib/brain";

const VERT = `attribute float ridge; uniform float uPlane; uniform float uSize; varying float vLit; varying float vRidge; varying float vDepth; varying float vFace;
void main(){ vFace = smoothstep(-0.15,0.55,normalize(normalMatrix*normalize(position*vec3(1.6,1.6,1.0))).z); float d = position.y - uPlane; vLit = exp(-d*d*420.0) + 0.38*smoothstep(0.55,0.0,d)*step(0.0,d); vRidge = ridge; vec4 mv = modelViewMatrix*vec4(position,1.0); vDepth = smoothstep(4.4,2.6,-mv.z); gl_PointSize = uSize*(1.0+0.9*vLit)*(3.2/-mv.z); gl_Position = projectionMatrix*mv; }`;
const FRAG = `varying float vLit; varying float vRidge; varying float vDepth; varying float vFace;
void main(){ float r = length(gl_PointCoord-0.5); if(r>0.5) discard; vec3 c = mix(vec3(0.20,0.68,0.62), vec3(0.88,1.0,0.97), clamp(vLit,0.0,1.0)); float a = (0.1+0.9*vRidge)*(0.22+0.78*vDepth)+vLit*0.5; a *= 0.1+0.9*vFace; gl_FragColor = vec4(c, a*smoothstep(0.5,0.28,r)); }`;
const SWEEP = 9;
function Brain({ count, onStep }: { count: number; onStep: (n: number) => void }) {
  const tilt = useRef<THREE.Group>(null), spin = useRef<THREE.Group>(null), plane = useRef<THREE.Group>(null), clock = useRef(0), last = useRef(-1), pointer = useRef({ x: 0, y: 0 });
  const [geo, mat, edge] = useMemo(() => {
    const p = brainPoints(count); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p.position, 3)); g.setAttribute("ridge", new THREE.BufferAttribute(p.ridge, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, uniforms: { uPlane: { value: 1 }, uSize: { value: (count > 3000 ? 4.4 : 5.4) * Math.min(devicePixelRatio, 1.75) } } });
    const w = 0.84, d = 1.06; const e = new THREE.BufferGeometry().setFromPoints([[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => new THREE.Vector3(x, 0, z)));
    return [g, m, e];
  }, [count]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); edge.dispose(); }, [geo, mat, edge]);
  useEffect(() => { const f = (e: PointerEvent) => { pointer.current = { x: e.clientX / innerWidth - 0.5, y: e.clientY / innerHeight - 0.5 }; }; window.addEventListener("pointermove", f, { passive: true }); return () => window.removeEventListener("pointermove", f); }, []);
  useFrame((_, dt) => {
    clock.current += Math.min(dt, 0.05); const t = (clock.current % SWEEP) / SWEEP, y = 0.95 - t * 1.95;
    mat.uniforms.uPlane.value = y; if (plane.current) plane.current.position.y = y; if (spin.current) spin.current.rotation.y = 0.75 + clock.current * 0.16;
    if (tilt.current) { tilt.current.rotation.x += (0.3 + pointer.current.y * 0.3 - tilt.current.rotation.x) * 0.05; tilt.current.rotation.z += (-pointer.current.x * 0.2 - tilt.current.rotation.z) * 0.05; }
    const n = Math.min(2, Math.floor(t * 3)); if (n !== last.current) { last.current = n; onStep(n); }
  });
  return <group ref={tilt} rotation={[0.3, 0, 0]}><group ref={spin}><points geometry={geo} material={mat} /><group ref={plane}><mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1.68, 2.12]} /><meshBasicMaterial color="#7fe6da" transparent opacity={0.1} side={THREE.DoubleSide} depthWrite={false} /></mesh><lineLoop geometry={edge}><lineBasicMaterial color="#c9fff7" transparent opacity={0.85} /></lineLoop></group></group></group>;
}
export default function BrainScene({ count, running, onStep }: { count: number; running: boolean; onStep: (n: number) => void }) {
  return <Canvas aria-hidden="true" dpr={[1, 1.75]} frameloop={running ? "always" : "never"} camera={{ position: [0, 0, 3.55], fov: 42 }} gl={{ antialias: false, alpha: true, powerPreference: "low-power" }} style={{ touchAction: "pan-y" }}><Brain count={count} onStep={onStep} /></Canvas>;
}
