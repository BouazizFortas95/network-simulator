import * as THREE from 'three';
import type { Device, End, Net } from '../engine/types';
import { linkAt, linkUp, PORTS, portType } from '../engine/net';
import { B, C, G, geo, Label, M, Many, mat, R, row } from './kitlib';
import { portAt, RACK_W } from './layout';

const shell = mat('#2b343b', { rough: 0.5, metal: 0.35 }), face = mat('#38444d', { rough: 0.55, metal: 0.2 }), pale = mat('#eef1f0', { rough: 0.45 }), soft = mat('#cfd6d6', { rough: 0.55 }), hole = mat('#0a0d0f', { rough: 0.8 });
const LED = { ok: mat('#35e07c', { emissive: '#1fd467', glow: 2.2 }), off: mat('#3b454c'), storm: mat('#ffb02e', { emissive: '#ff9a00', glow: 2.6 }) };
const hit = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
const target = new THREE.MeshBasicMaterial({ color: '#1b6fd0', transparent: true, opacity: 0.85, depthTest: false }), held = new THREE.MeshBasicMaterial({ color: '#f0b400', transparent: true, opacity: 0.95, depthTest: false });

export interface PortProps { net: Net; cable: End | null; storm: boolean; onPort?: (e: End) => void }
const cursor = (v: boolean) => { document.body.style.cursor = v ? 'pointer' : ''; };

function Port({ d, id, net, cable, storm, onPort }: PortProps & { d: Device; id: string }) {
  const e = { dev: d.id, port: id }, l = linkAt(net, d.id, id), up = !!l && linkUp(net, l), fiber = portType(net, e) === 'fiber';
  const back = d.spot[0] === 'D', big = back ? 1 : 1.15;
  const mine = cable?.dev === d.id && cable.port === id;
  const open = !!cable && !l && !mine && portType(net, cable) === portType(net, e) && (cable.dev !== d.id || d.kind === 'switch');
  return <group position={portAt(d, id)} rotation={back ? [0, Math.PI, 0] : undefined}>
    <B s={[0.105 * big, 0.085 * big, 0.03]} m={fiber ? mat('#1f7a4d') : M.alu} noShadow />
    <B s={[0.078 * big, 0.058 * big, 0.034]} m={hole} noShadow />
    <B s={[0.03, 0.02, 0.012]} p={[0, 0.07 * big, 0.012]} m={up ? (storm ? LED.storm : LED.ok) : LED.off} noShadow />
    {/* Plug of the cable */}
    {l && <R s={[0.07, 0.05, 0.12]} p={[0, 0, 0.06]} m={fiber ? mat('#f0b400') : soft} q={0.01} />}
    {(open || mine) && <mesh geometry={geo('dot', () => new THREE.RingGeometry(0.055, 0.085, 28))} position={[0, 0, back ? -0.03 : 0.06]} rotation={back ? [0, Math.PI, 0] : undefined} material={mine ? held : target} renderOrder={5} />}
    {onPort && <mesh geometry={geo('box', () => new THREE.BoxGeometry(1, 1, 1))} scale={[0.15, 0.24, 0.2]} material={hit} onPointerOver={(ev) => { ev.stopPropagation(); cursor(true); }} onPointerOut={() => cursor(false)} onClick={(ev) => { if (ev.delta > 6) return; ev.stopPropagation(); onPort(e); }} />}
  </group>;
}

/** A shelf unit: a metal box with a front plate. */
const Unit = ({ h = 0.36, on }: { h?: number; on: boolean }) => <>
  <R s={[RACK_W - 0.24, h, 0.86]} m={shell} q={0.02} />
  <B s={[RACK_W - 0.1, h, 0.03]} p={[0, 0, 0.44]} m={face} />
  <B s={[0.04, 0.04, 0.012]} p={[-0.86, -0.12, 0.458]} m={on ? LED.ok : LED.off} noShadow />
</>;
const keys = row(11, [-0.24, 0.031, 0], [0.048, 0, 0]);

function Body({ d, ip, storm }: { d: Device; ip: string; storm: boolean }) {
  const screen = (w: number, h: number) => <Label text={d.on ? ip || '?' : ' '} s={[w, h]} bg={!d.on ? '#12181c' : storm ? '#8a4b00' : ip ? '#0d5c8c' : '#7c2f2f'} fg="#ffffff" size={0.2} rough={0.35} />;
  switch (d.kind) {
    case 'isp': return <><R s={[0.34, 0.34, 0.05]} m={pale} q={0.02} /><R s={[0.18, 0.16, 0.08]} m={soft} q={0.02} /></>;
    case 'ont': return <><R s={[0.62, 0.44, 0.13]} p={[0, 0, 0.05]} m={pale} q={0.04} /><Label text="ONT" s={[0.2, 0.09]} p={[-0.14, 0.1, 0.1165]} fg="#24323a" size={0.8} /><Many at={row(4, [0.04, 0.1, 0.118], [0.055, 0, 0])} s={[0.022, 0.022, 0.006]} m={d.on ? LED.ok : LED.off} /></>;
    case 'router': return <><Unit on={d.on} /><Label text="WAN" s={[0.14, 0.055]} p={[0.05, -0.105, 0.457]} fg="#c9b3ee" size={0.9} /><Label text="LAN 1" s={[0.18, 0.055]} p={[0.42, -0.105, 0.457]} fg="#9cc8ff" size={0.9} /><Label text="LAN 2" s={[0.18, 0.055]} p={[0.68, -0.105, 0.457]} fg="#ffc39b" size={0.9} /></>;
    case 'switch': return <><Unit on={d.on} />{d.vlans!.map((v, i) => <Label key={i} text={String(i + 1)} s={[0.07, 0.055]} p={[-0.38 + i * 0.152, -0.105, 0.457]} fg={v === 20 ? '#ffb98a' : v === 0 ? '#ffffff' : '#a9c3d1'} size={0.9} />)}</>;
    case 'server': return <><Unit h={0.42} on={d.on} /><Many at={row(4, [-0.33, 0, 0.46], [0.21, 0, 0])} s={[0.185, 0.28, 0.02]} m={shell} /><Many at={row(4, [-0.4, 0.1, 0.474], [0.21, 0, 0])} s={[0.02, 0.02, 0.006]} m={d.on ? LED.ok : LED.off} /></>;
    case 'ap': return <><C a={0.27} b={0.3} h={0.08} p={[0, 0, 0.04]} m={pale} seg={44} /><C a={0.07} h={0.012} p={[0, 0, 0.084]} m={d.on && d.ssid ? LED.ok : LED.off} seg={24} noShadow /><R s={[0.13, 0.12, 0.06]} p={[0, -0.31, 0.02]} m={soft} q={0.01} /></>;
    case 'pc': return <>
      <R s={[0.98, 0.58, 0.045]} p={[-0.12, 0.52, -0.12]} m={shell} q={0.02} /><G p={[-0.12, 0.525, -0.096]}>{screen(0.92, 0.51)}</G>
      <B s={[0.08, 0.26, 0.04]} p={[-0.12, 0.14, -0.15]} m={shell} /><R s={[0.34, 0.02, 0.22]} p={[-0.12, 0.012, -0.13]} m={shell} q={0.008} />
      <R s={[0.62, 0.025, 0.2]} p={[-0.14, 0.016, 0.2]} m={pale} q={0.01} />{[-0.055, 0, 0.055].map((z) => <G key={z} p={[-0.14, 0, 0.2 + z]}><Many at={keys} s={[0.038, 0.01, 0.04]} m={soft} /></G>)}
      <R s={[0.07, 0.03, 0.11]} p={[0.32, 0.016, 0.21]} m={pale} q={0.012} />
      <R s={[0.24, 0.56, 0.5]} p={[0.72, 0.28, -0.02]} m={shell} q={0.02} /><B s={[0.03, 0.03, 0.012]} p={[0.72, 0.48, 0.232]} m={d.on ? LED.ok : LED.off} noShadow /></>;
    case 'laptop': return <><R s={[0.78, 0.035, 0.52]} p={[0, 0.02, 0.05]} m={soft} q={0.015} />{[-0.12, -0.065, -0.01, 0.045].map((z) => <G key={z} p={[0, 0.012, 0.03 + z]}><Many at={row(12, [-0.31, 0.031, 0], [0.056, 0, 0])} s={[0.046, 0.008, 0.042]} m={shell} /></G>)}<B s={[0.24, 0.004, 0.13]} p={[0, 0.039, 0.21]} m={pale} noShadow />
      <G p={[0, 0.04, -0.2]} r={[-0.22, 0, 0]}><R s={[0.78, 0.5, 0.022]} p={[0, 0.25, 0]} m={soft} q={0.01} /><G p={[0, 0.255, 0.0125]}>{screen(0.72, 0.43)}</G></G></>;
    case 'printer': return <><R s={[0.78, 0.36, 0.6]} p={[0, 0.2, 0]} m={pale} q={0.04} /><B s={[0.6, 0.05, 0.02]} p={[0, 0.2, 0.3]} m={hole} /><B s={[0.5, 0.012, 0.24]} p={[0, 0.17, 0.38]} m={mat('#ffffff')} /><R s={[0.7, 0.03, 0.5]} p={[0, 0.395, 0]} m={soft} q={0.01} /><B s={[0.2, 0.09, 0.01]} p={[0.24, 0.3, 0.302]} m={d.on ? mat('#0d5c8c', { rough: 0.3 }) : hole} /></>;
  }
}
export function DeviceModel({ d, ip, onPick, ...ports }: PortProps & { d: Device; ip: string; onPick?: (id: string) => void }) {
  return <group onPointerOver={onPick && ((e) => { e.stopPropagation(); cursor(true); })} onPointerOut={onPick && (() => cursor(false))} onClick={onPick && ((e) => { if (e.delta > 6) return; e.stopPropagation(); onPick(d.id); })}>
    <Body d={d} ip={ip} storm={ports.storm} />
    {PORTS[d.kind].map((p) => <Port key={p.id} d={d} id={p.id} {...ports} />)}
  </group>;
}
