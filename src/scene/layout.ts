import * as THREE from 'three';
import type { Device, End, Link, Net } from '../engine/types';
import { dev, flood } from '../engine/net';

export type V3 = [number, number, number];
/** Where things stand, in metres. Network gear is drawn larger than life so its sockets can be clicked. */
export const RACK: V3 = [-3.35, 0, -2.75];
export const RACK_W = 1.9, RACK_FRONT = RACK[2] + 0.45, WALL = -3.5;
const DX = [0, 2.55, 5.1], DZ = [-1.75, 1.35];
export const DESK_H = 0.76;
export const PLACE: Record<string, V3> = {
  isp: [-5.3, 0.55, WALL], ont: [-5.2, 1.5, WALL],
  R1: [RACK[0], 2.0, RACK[2]], R2: [RACK[0], 1.45, RACK[2]], R3: [RACK[0], 0.9, RACK[2]], R4: [RACK[0], 0.35, RACK[2]],
  W1: [0.35, 2.75, WALL], W2: [3.9, 2.75, WALL],
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`D${i + 1}`, [DX[i % 3], DESK_H, DZ[Math.floor(i / 3)]] as V3])),
};
const PORT_AT: Record<string, V3> = {
  'isp:fiber': [0, -0.02, 0.09], 'ont:fiber': [-0.14, -0.13, 0.13], 'ont:lan': [0.14, -0.13, 0.13],
  'router:wan': [0.05, 0, 0.47], 'router:lan1': [0.42, 0, 0.47], 'router:lan2': [0.68, 0, 0.47],
  'server:lan': [0.68, 0, 0.47], 'ap:lan': [0, -0.32, 0.05],
  'pc:lan': [0.72, 0.14, -0.27], 'laptop:lan': [-0.36, 0.05, -0.1], 'printer:lan': [0.2, 0.12, -0.31],
};
export const portAt = (d: Device, port: string): V3 => (d.kind === 'switch' ? [-0.38 + (Number(port.slice(1)) - 1) * 0.152, 0, 0.47] : PORT_AT[`${d.kind}:${port}`] ?? [0, d.kind === 'ap' ? 0 : 0.42, 0]);
const at = (net: Net, e: End): THREE.Vector3 => { const d = dev(net, e.dev)!; return new THREE.Vector3(...PLACE[d.spot]).add(new THREE.Vector3(...portAt(d, e.port))); };
/** Point above a device, for its name label. */
export const labelAt = (d: Device): V3 => { const p = PLACE[d.spot]; const up = d.kind === 'pc' ? 1.02 : d.kind === 'laptop' ? 0.82 : d.kind === 'printer' ? 0.62 : d.kind === 'ap' ? 0.42 : d.kind === 'ont' ? 0.36 : d.kind === 'isp' ? -0.5 : 0; return d.spot[0] === 'R' ? [p[0] - 0.68, p[1] + 0.03, RACK_FRONT + 0.05] : [p[0], p[1] + up, p[2] + 0.1]; };

const zone = (spot: string) => (spot[0] === 'R' ? 'rack' : spot[0] === 'D' ? 'desk' : spot[0] === 'W' ? 'ap' : 'line');
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The way out of a device to the cable run on the floor. */
function exit(net: Net, e: End, lane: number): THREE.Vector3[] {
  const p = at(net, e), spot = dev(net, e.dev)!.spot, off = lane * 0.055;
  const side = RACK[0] + RACK_W / 2 + 0.12 + off;
  switch (zone(spot)) {
    // Cables drop into the gap under their shelf first, so names and sockets stay readable.
    case 'rack': { const z = p.z + 0.13 + off * 0.35, y = p.y - 0.225 - off * 0.12; return [p, V(p.x, p.y, z), V(p.x, y, z), V(side, y, z), V(side, 0.04, z)]; }
    case 'desk': return [p, V(p.x, p.y, PLACE[spot][2] - 0.52), V(p.x, 0.04, PLACE[spot][2] - 0.52), V(p.x, 0.04, PLACE[spot][2] - 0.6 - off)];
    case 'ap': return [p, V(p.x, 2.22 - off * 0.5, p.z + 0.04), V(side, 2.22 - off * 0.5, p.z + 0.04), V(side, 0.04, p.z + 0.04)];
    default: return [p, V(p.x, p.y - 0.12, p.z + 0.06), V(p.x, 0.04, p.z + 0.06), V(p.x, 0.04, -2.0)];
  }
}
function route(net: Net, l: Link, lane: number): THREE.Vector3[] {
  const a = at(net, l.a), b = at(net, l.b), za = zone(dev(net, l.a.dev)!.spot), zb = zone(dev(net, l.b.dev)!.spot);
  if (za === 'rack' && zb === 'rack') { const out = 0.22 + lane * 0.03; return [a, V(a.x, a.y, a.z + out * 0.6), V((a.x + b.x) / 2 + (a.y === b.y ? 0 : 0.06), Math.min(a.y, b.y) + Math.abs(a.y - b.y) * 0.4 - (a.y === b.y ? 0.16 : 0), a.z + out), V(b.x, b.y, b.z + out * 0.6), b]; }
  if (za === 'line' && zb === 'line') return [a, V(a.x, a.y + 0.16, a.z + 0.05), V(b.x, b.y - 0.2, b.z + 0.03), b];
  if ((za === 'line' && zb === 'rack') || (za === 'rack' && zb === 'line')) {
    const [w, r, flip] = za === 'line' ? [a, b, false] : [b, a, true], x = RACK[0] - RACK_W / 2 - 0.12;
    const pts = [w, V(w.x, w.y - 0.16, w.z + 0.03), V(x, w.y - 0.16, w.z + 0.03), V(x, r.y - 0.23, r.z + 0.14), V(r.x, r.y - 0.23, r.z + 0.14), V(r.x, r.y, r.z + 0.14), r];
    return flip ? pts.reverse() : pts;
  }
  if ((za === 'ap' && zb === 'rack') || (za === 'rack' && zb === 'ap')) {
    const [w, r, flip] = za === 'ap' ? [exit(net, l.a, lane), exit(net, l.b, lane), false] : [exit(net, l.b, lane), exit(net, l.a, lane), true];
    const pts = [...w.slice(0, 3), ...r.slice(0, 4).reverse()];
    return flip ? pts.reverse() : pts;
  }
  const A = exit(net, l.a, lane), B = exit(net, l.b, lane), fa = A[A.length - 1], fb = B[B.length - 1];
  // Two desks meet behind the back row; everything else follows the aisle beside the rack.
  return [...A, V(fa.x, 0.04, fb.z), ...B.reverse()];
}
/** Right-angled runs with rounded bends, like real cabling. */
function rounded(pts: THREE.Vector3[], r = 0.13): THREE.CurvePath<THREE.Vector3> {
  const c = new THREE.CurvePath<THREE.Vector3>(), p = pts.filter((v, i) => i === 0 || v.distanceTo(pts[i - 1]) > 0.012);
  let from = p[0];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], d = p[i + 1], q = Math.min(r, a.distanceTo(b) / 2, b.distanceTo(d) / 2);
    const s = b.clone().add(a.clone().sub(b).setLength(q)), e = b.clone().add(d.clone().sub(b).setLength(q));
    if (from.distanceTo(s) > 1e-4) c.add(new THREE.LineCurve3(from, s));
    c.add(new THREE.QuadraticBezierCurve3(s, b, e)); from = e;
  }
  c.add(new THREE.LineCurve3(from, p[p.length - 1]));
  return c;
}
export type Path = THREE.Curve<THREE.Vector3>;
export function curves(net: Net): Map<string, Path> {
  const m = new Map<string, Path>();
  net.links.forEach((l, i) => m.set(l.id, rounded(route(net, l, i % 9))));
  for (const d of net.devs) if (d.kind === 'laptop') for (const a of net.devs) if (a.kind === 'ap') {
    const s = at(net, { dev: d.id, port: 'air' }), e = at(net, { dev: a.id, port: 'air' });
    m.set(`w:${d.id}:${a.id}`, new THREE.QuadraticBezierCurve3(s, s.clone().lerp(e, 0.5).add(V(0, 0.8, 0.4)), e));
  }
  return m;
}

export type Tone = 'fiber' | 'wan' | 'lan1' | 'lan2' | 'none';
/** Colours are the same in the room and in the legend. */
export const COLOR: Record<Tone, string> = { fiber: '#f0b400', wan: '#8a5bd6', lan1: '#1b6fd0', lan2: '#e2711d', none: '#87949c' };
/** Which network a cable belongs to right now, found by asking who is reachable from both of its ends. */
export function toneOf(net: Net, l: Link): Tone {
  if (l.a.port === 'fiber') return 'fiber';
  const seen = new Set([l.a, l.b].flatMap((e) => [`${e.dev}:${e.port}`, ...flood(net, e).ends.keys()]));
  const has = (p: string) => [...seen].some((k) => k.startsWith('router') && k.endsWith(p));
  return has(':lan1') ? 'lan1' : has(':lan2') ? 'lan2' : has(':wan') || seen.has('isp1:fiber') ? 'wan' : 'none';
}
