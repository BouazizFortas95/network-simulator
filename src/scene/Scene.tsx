import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { CameraControls, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { Net } from '../engine/types';
import { looping, SPOTS, wifiOf } from '../engine/net';
import { addresses, addrOf, ping } from '../engine/ping';
import { focus } from '../engine/goals';
import { foundKinds, goalOf, useGame, type Anim } from '../store/game';
import { devName, dicts, fill } from '../i18n';
import { B, G, M, mat, R, tex } from './kitlib';
import { COLOR, curves, DESK_H, labelAt, PLACE, RACK, RACK_W, toneOf, WALL, type Path } from './layout';
import { DeviceModel } from './Devices';

/* ---------- room ---------- */
const floorTex = () => tex('floor', 512, 512, (c, w, h) => { c.fillStyle = '#c3cccb'; c.fillRect(0, 0, w, h); c.fillStyle = '#bbc5c4'; c.fillRect(0, 0, w / 2, h / 2); c.fillRect(w / 2, h / 2, w / 2, h / 2); c.strokeStyle = '#a9b5b5'; c.lineWidth = 3; for (const p of [0, w / 2]) { c.strokeRect(p, -4, w / 2, h + 8); c.strokeRect(-4, p, w + 8, h / 2); } }, [9, 7]);
const top = mat('#d9bf98', { rough: 0.55 }), leg = mat('#f3f5f4', { rough: 0.5 }), wall = mat('#bccfd2', { rough: 0.95 }), rackM = mat('#1f272d', { rough: 0.5, metal: 0.5 });
const Desk = ({ p }: { p: [number, number, number] }) => <G p={[p[0], 0, p[2]]}><R s={[2.05, 0.05, 0.95]} p={[0, DESK_H - 0.025, 0]} m={top} q={0.015} />{[-0.94, 0.94].map((x) => <G key={x} p={[x, 0, 0]}><B s={[0.05, DESK_H - 0.05, 0.05]} p={[0, (DESK_H - 0.05) / 2, -0.38]} m={leg} /><B s={[0.05, DESK_H - 0.05, 0.05]} p={[0, (DESK_H - 0.05) / 2, 0.38]} m={leg} /><B s={[0.05, 0.05, 0.8]} p={[0, 0.05, 0]} m={leg} /></G>)}</G>;
function Room() {
  const h = 2.42;
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={mat('#ffffff', { map: floorTex(), rough: 0.85 })}><planeGeometry args={[34, 24]} /></mesh>
    <mesh position={[0, 4, WALL - 0.02]} receiveShadow material={wall}><planeGeometry args={[34, 8]} /></mesh>
    <B s={[34, 0.12, 0.03]} p={[0, 0.06, WALL]} m={leg} />
    {/* Cable tray on the wall */}
    <B s={[8.4, 0.03, 0.13]} p={[1.85, 2.17, WALL + 0.06]} m={M.alu} /><B s={[8.4, 0.05, 0.012]} p={[1.85, 2.18, WALL + 0.125]} m={M.alu} />
    <G p={[RACK[0], 0, RACK[2]]}>
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => <B key={`${x}${z}`} s={[0.09, h, 0.09]} p={[(x * (RACK_W + 0.02)) / 2, h / 2 + 0.03, z * 0.42]} m={rackM} />))}
      <R s={[RACK_W + 0.14, 0.07, 1]} p={[0, 0.05, 0]} m={rackM} q={0.02} /><R s={[RACK_W + 0.14, 0.07, 1]} p={[0, h + 0.03, 0]} m={rackM} q={0.02} /><B s={[RACK_W - 0.05, h - 0.1, 0.02]} p={[0, h / 2, -0.44]} m={mat('#151b1f', { rough: 0.8 })} />
    </G>
    {['D1', 'D2', 'D3', 'D4', 'D5', 'D6'].map((d) => <Desk key={d} p={PLACE[d]} />)}
  </group>;
}
const Lights = () => <>
  <hemisphereLight args={['#ffffff', '#a9b3ae', 0.8]} />
  <directionalLight position={[5, 9, 7.5]} intensity={1.9} color="#fff3e0" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.03}><orthographicCamera attach="shadow-camera" args={[-9, 9, 7, -7, 1, 26]} /></directionalLight>
  <Environment resolution={64} frames={1}><color attach="background" args={['#7f8b90']} /><Lightformer intensity={2.4} position={[0, 6, 3]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 4, 1]} /><Lightformer intensity={1.4} position={[-7, 2, 3]} rotation={[0, Math.PI / 2, 0]} scale={[5, 3, 1]} /></Environment>
</>;

/* ---------- cables and packets ---------- */
function Cable({ path, color, dim }: { path: Path; color: string; dim: boolean }) {
  const g = useMemo(() => new THREE.TubeGeometry(path, Math.min(420, Math.ceil(path.getLength() * 26)), 0.021, 7), [path]);
  useEffect(() => () => g.dispose(), [g]);
  return <mesh geometry={g} material={mat(color, { rough: 0.55, ...(dim ? { opacity: 0.9 } : {}) })} castShadow />;
}
/** Radio links are drawn as beads instead of a line, so nobody takes them for a cable. */
function Air({ path }: { path: Path }) {
  const pts = useMemo(() => path.getSpacedPoints(26), [path]);
  return <group>{pts.map((p, i) => <mesh key={i} position={p} material={air}><sphereGeometry args={[0.018, 8, 6]} /></mesh>)}</group>;
}
const air = new THREE.MeshBasicMaterial({ color: COLOR.lan1, transparent: true, opacity: 0.55 });
const ask = new THREE.MeshBasicMaterial({ color: '#0f4f9e', depthTest: false, transparent: true }), reply = new THREE.MeshBasicMaterial({ color: '#149a50', depthTest: false, transparent: true }), halo = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthTest: false });
const keyOf = (link: string, a: string, b: string) => (link.startsWith('w:') ? `w:${a.startsWith('laptop') ? `${a}:${b}` : `${b}:${a}`}` : link);

/** Moves one bead along the real path of the packet, out and back. */
function Packet({ anim, paths, net }: { anim: Anim; paths: Map<string, Path>; net: Net }) {
  const ref = useRef<THREE.Group>(null), bead = useRef<THREE.Mesh>(null), t = useRef(0);
  useEffect(() => { t.current = 0; }, [anim.id]);
  useFrame((_, dt) => {
    const g = ref.current; if (!g) return;
    t.current += Math.min(dt, 0.1) * 1000;
    const hops = [...anim.path, ...anim.back], i = Math.floor(t.current / anim.hopMs), h = hops[i];
    const path = h && paths.get(keyOf(h.link, h.from.dev, h.to.dev));
    g.visible = !!path; if (!h || !path) return;
    const l = net.links.find((x) => x.id === h.link);
    const forward = l ? l.a.dev === h.from.dev && l.a.port === h.from.port : h.from.dev.startsWith('laptop');
    const f = (t.current % anim.hopMs) / anim.hopMs, u = f * f * (3 - 2 * f);
    path.getPointAt(forward ? u : 1 - u, g.position);
    bead.current!.material = i < anim.path.length ? ask : reply;
  });
  return <group ref={ref} visible={false}><mesh material={halo} renderOrder={8}><sphereGeometry args={[0.115, 20, 14]} /></mesh><mesh ref={bead} material={ask} renderOrder={9}><sphereGeometry args={[0.082, 20, 14]} /></mesh></group>;
}

/* ---------- camera ---------- */
function Rig({ demo }: { demo: boolean }) {
  const ref = useRef<CameraControls>(null), view = useGame((s) => s.view), zoom = useGame((s) => s.zoom), size = useThree((s) => s.size), last = useRef(zoom);
  const ratio = size.width / size.height;
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const k = Math.max(1, Math.min(2.2, 1.85 / ratio)), go = (p: number[], t: number[], s = k) => { const q = p.map((x, i) => t[i] + (x - t[i]) * s); void c.setLookAt(q[0], q[1], q[2], t[0], t[1], t[2], view.n > 1 && !demo); };
    if (demo) go([3.4, 5.4, 9.4], [0.35, 0.9, -0.9], Math.max(1, Math.min(1.9, 1.5 / ratio)));
    else if (view.v === 'rack') go([-3.3, 2.2, 3.1], [-3.95, 1.2, -2.6], Math.max(1, Math.min(1.7, 1.25 / ratio)));
    else if (view.v === 'desks') go([2.55, 4.3, 6.6], [2.55, 0.75, -0.3]);
    else if (ratio < 1.2) go([0.63, 7.2, 9.3], [0.3, 1.75, -0.7]); // On a phone the task card covers the top, so the room sits lower.
    else go([0.95, 6.5, 9.3], [0.62, 1.0, -0.7]);
  }, [view, ratio, demo]);
  useEffect(() => { const d = zoom - last.current; last.current = zoom; if (d) void ref.current?.dolly(d * 1.4, true); }, [zoom]);
  return <CameraControls ref={ref} makeDefault minDistance={1.6} maxDistance={24} maxPolarAngle={Math.PI / 2 - 0.05} smoothTime={0.4} draggingSmoothTime={0.09} mouseButtons={demo ? { left: 0, middle: 0, right: 0, wheel: 0 } : { left: 1, middle: 8, right: 2, wheel: 8 }} touches={demo ? { one: 0, two: 0, three: 0 } : undefined} />;
}
function Ready() { const n = useRef(0); useFrame(() => { if (++n.current === 3) useGame.setState({ ready: true }); }); return null; }

/* ---------- name labels: plain HTML above the canvas, moved with the camera ---------- */
const spots = new Map<string, { el: HTMLElement; at: THREE.Vector3 }>();
const hang = (id: string, at: [number, number, number]) => (el: HTMLElement | null) => { if (el) spots.set(id, { el, at: new THREE.Vector3(...at) }); else spots.delete(id); };
function Track() {
  const v = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    // Seen from far away the shelves are only a few pixels apart: then their names would cover each other.
    const y = (s: string) => v.current.set(...PLACE[s]).project(camera).y, tight = ((y('R1') - y('R4')) / 6) * size.height < 20;
    for (const [id, { el, at }] of spots) {
      const p = v.current.copy(at).project(camera), tag = el.firstElementChild as HTMLElement | null;
      const quiet = tight && /^(isp|ont|router|switch|server)/.test(id) && tag?.dataset.on !== 'true' && tag?.dataset.want !== 'true';
      el.style.visibility = p.z < 1 && !quiet ? 'visible' : 'hidden';
      el.style.transform = `translate(${((p.x + 1) / 2) * size.width}px, ${((1 - p.y) / 2) * size.height}px) translate(-50%, -50%)`;
    }
  });
  return null;
}
function Names({ net }: { net: Net }) {
  const { lang, sel, s, anim, shot } = useGame(), goal = goalOf(s), hot = focus(goal), T = dicts[lang].ui;
  const known = s && goal?.g === 'find' ? foundKinds(s) : null, hidden = (d: Net['devs'][number]) => !!known && !known.includes(d.kind);
  const lost = shot && !shot.res.ok && anim ? net.devs.find((d) => d.id === anim.stop) : undefined;
  return <div className="pointer-events-none absolute inset-0 overflow-hidden">
    {net.devs.map((d) => <div key={d.id} className="tag-at" ref={hang(d.id, labelAt(d))}><button type="button" tabIndex={-1} dir="auto" onClick={() => pick(d.id)} className="tag" data-on={sel === d.id} data-want={hot.includes(d.id)} data-off={!d.on} data-ask={hidden(d)} aria-label={hidden(d) ? fill(T.unknown, { place: dicts[lang].spot[d.spot] }) : undefined}>{hidden(d) ? (lang === 'ar' ? '؟' : '?') : devName(lang, d.id)}</button></div>)}
    {lost && <div key={anim!.id} className="tag-at z-10" ref={hang('lost', labelAt(lost))}><span className="stopped">{T.stop}</span></div>}
  </div>;
}
/** With a cable in hand, clicking a device with one fitting socket plugs it in directly. */
function pick(id: string) {
  const g = useGame.getState(); if (g.placing) return;
  if (goalOf(g.s)?.g === 'find') { g.found(id); return; }
  if (g.cable && g.cable.dev !== id && !/^(switch|router)/.test(id)) { g.port({ dev: id, port: id.startsWith('isp') || (id.startsWith('ont') && g.cable.port === 'fiber') ? 'fiber' : 'lan' }); return; }
  g.set({ sel: id });
}

function World({ net, demo }: { net: Net; demo: boolean }) {
  const { placing, cable, anim } = useGame();
  const info = useMemo(() => ({ A: addresses(net), bad: looping(net), paths: curves(net), tones: new Map(net.links.map((l) => [l.id, toneOf(net, l)])) }), [net]);
  const st = useGame.getState;
  return <>
    <Lights /><Room />
    {net.devs.map((d) => {
      const ip = addrOf(net, info.A, d.id)?.ip ?? '';
      return <group key={d.id} position={PLACE[d.spot]}><DeviceModel d={d} ip={ip} net={net} cable={demo ? null : cable} storm={info.bad.size > 0 && d.kind !== 'isp'} onPick={demo ? undefined : pick} onPort={demo ? undefined : (e) => st().port(e)} /></group>;
    })}
    {net.links.map((l) => <Cable key={l.id} path={info.paths.get(l.id)!} color={COLOR[info.tones.get(l.id)!]} dim={false} />)}
    {net.devs.map((d) => { const a = wifiOf(net, d); return a && <Air key={d.id} path={info.paths.get(`w:${d.id}:${a.id}`)!} />; })}
    {placing && !demo && Object.keys(SPOTS).filter((k) => SPOTS[k].includes(placing) && !net.devs.some((d) => d.spot === k)).map((k) => <Ghost key={k} spot={k} onClick={() => { if (st().act({ t: 'place', kind: placing, spot: k })) st().set({ placing: null }); }} />)}
    {anim && <Packet anim={anim} paths={info.paths} net={net} />}
  </>;
}
const ghost = new THREE.MeshBasicMaterial({ color: '#1b6fd0', transparent: true, opacity: 0.3, depthWrite: false }), edge = new THREE.LineBasicMaterial({ color: '#1b6fd0' });
function Ghost({ spot, onClick }: { spot: string; onClick: () => void }) {
  const size: [number, number, number] = spot[0] === 'R' ? [RACK_W - 0.1, 0.4, 0.9] : spot[0] === 'D' ? [1.3, 0.6, 0.6] : [0.6, 0.45, 0.16];
  const box = useMemo(() => new THREE.BoxGeometry(...size), [spot]);
  const p = PLACE[spot];
  return <group position={[p[0], p[1] + (spot[0] === 'D' ? 0.31 : 0), p[2] + (size[2] < 0.2 ? 0.08 : 0)]}>
    <mesh geometry={box} material={ghost} onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); onClick(); document.body.style.cursor = ''; }} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}/>
    <lineSegments material={edge}><edgesGeometry args={[box]} /></lineSegments>
  </group>;
}

/** Endless traffic for the main menu. */
function useDemo(net: Net, on: boolean) {
  useEffect(() => {
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let n = 0;
    const trips = [['pc1', 'example.com'], ['laptop1', '192.168.1.20'], ['pc3', '192.168.1.21'], ['laptop1', 'example.com'], ['pc2', '192.168.1.20']];
    const fire = () => { if (document.hidden) return; const [a, b] = trips[n++ % trips.length], r = ping(net, a, b); useGame.setState({ anim: { id: -n, path: r.path, back: r.back, ok: r.ok, stop: r.stop, hopMs: 400 } }); };
    const first = setTimeout(fire, 900), t = setInterval(fire, 4600);
    return () => { clearTimeout(first); clearInterval(t); useGame.setState({ anim: null }); };
  }, [net, on]);
}
export default function Scene({ net, demo = false }: { net: Net; demo?: boolean }) {
  useDemo(net, demo);
  return <><Canvas shadows="percentage" dpr={[1, 1.75]} gl={{ toneMapping: THREE.NeutralToneMapping }} camera={{ fov: 34, near: 0.2, far: 60, position: [0.6, 7.2, 10] }} style={{ touchAction: demo ? 'auto' : 'none' }} onPointerMissed={() => { if (!demo) useGame.setState({ sel: null }); }}>
    <color attach="background" args={['#bccccf']} /><World net={net} demo={demo} /><Rig demo={demo} /><Ready /><Track />
  </Canvas>{!demo && <Names net={net} />}</>;
}
