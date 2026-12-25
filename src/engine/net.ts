import type { Action, Device, End, Hop, Ip4, Kind, Link, Net, Outcome, Params } from './types';
import { isHost, sameNet, withLast } from './ip';

/* ---------- hardware ---------- */
export type PortType = 'rj45' | 'fiber';
export const PORTS: Record<Kind, { id: string; type: PortType }[]> = {
  isp: [{ id: 'fiber', type: 'fiber' }],
  ont: [{ id: 'fiber', type: 'fiber' }, { id: 'lan', type: 'rj45' }],
  router: ['wan', 'lan1', 'lan2'].map((id) => ({ id, type: 'rj45' })),
  switch: Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, type: 'rj45' })),
  ap: [{ id: 'lan', type: 'rj45' }], pc: [{ id: 'lan', type: 'rj45' }], laptop: [{ id: 'lan', type: 'rj45' }],
  printer: [{ id: 'lan', type: 'rj45' }], server: [{ id: 'lan', type: 'rj45' }],
};
export const SPOTS: Record<string, Kind[]> = {
  isp: ['isp'], ont: ['ont'],
  R1: ['router', 'switch', 'server'], R2: ['router', 'switch', 'server'], R3: ['router', 'switch', 'server'], R4: ['router', 'switch', 'server'],
  W1: ['ap'], W2: ['ap'],
  D1: ['pc', 'laptop', 'printer'], D2: ['pc', 'laptop', 'printer'], D3: ['pc', 'laptop', 'printer'],
  D4: ['pc', 'laptop', 'printer'], D5: ['pc', 'laptop', 'printer'], D6: ['pc', 'laptop', 'printer'],
};
/** The room has one internet line, so more than one router or ONT would have nothing to do. */
export const LIMIT: Partial<Record<Kind, number>> = { isp: 1, ont: 1, router: 1 };
export const HOSTS: Kind[] = ['pc', 'laptop', 'printer', 'server'];
export const isHostKind = (k: Kind) => HOSTS.includes(k);
const BRIDGES: Kind[] = ['switch', 'ap', 'ont'];

/** The provider's side of the fiber line. These ranges are reserved for documentation. */
export const ISP = { gw: '203.0.113.1', firstLease: 10, dns: '198.51.100.53', web: '198.51.100.80', site: 'example.com' };
const NAMES: Record<string, string> = { [ISP.site]: ISP.web };
export const lookup = (name: string) => NAMES[name.toLowerCase()];

export const emptyIp = (): Ip4 => ({ dhcp: false, ip: '', mask: 24, gw: '', dns: '' });
export const autoIp = (): Ip4 => ({ ...emptyIp(), dhcp: true });
export function make(kind: Kind, id: string, spot: string): Device {
  const d: Device = { id, kind, spot, on: true };
  if (isHostKind(kind)) d.net = autoIp();
  if (kind === 'laptop') { d.ssid = ''; d.key = ''; }
  if (kind === 'ap') { d.ssid = ''; d.key = ''; }
  if (kind === 'switch') { d.vlans = Array(8).fill(1); d.stp = false; }
  if (kind === 'router') { d.lan1 = { ip: '192.168.1.1', dhcp: false, from: 100, to: 199 }; d.lan2 = { ip: '192.168.2.1', dhcp: false, from: 100, to: 199 }; d.isolate = false; }
  return d;
}
export const emptyNet = (): Net => ({ devs: [make('isp', 'isp1', 'isp')], links: [], n: 0 });

export const dev = (net: Net, id: string) => net.devs.find((d) => d.id === id);
const is = (e: End, d: string, p: string) => e.dev === d && e.port === p;
export const linkAt = (net: Net, d: string, p: string) => net.links.find((l) => is(l.a, d, p) || is(l.b, d, p));
export const portType = (net: Net, e: End) => PORTS[dev(net, e.dev)!.kind].find((p) => p.id === e.port)?.type;
export const other = (l: Link, d: string, p: string): End => (is(l.a, d, p) ? l.b : l.a);

/* ---------- which links work ---------- */
export const linkUp = (net: Net, l: Link) => !l.bad && !!dev(net, l.a.dev)?.on && !!dev(net, l.b.dev)?.on;
/** The access point a laptop is connected to. A working cable is always preferred. */
export function wifiOf(net: Net, d: Device): Device | undefined {
  if (d.kind !== 'laptop' || !d.on || !d.ssid) return undefined;
  const l = linkAt(net, d.id, 'lan');
  if (l && linkUp(net, l)) return undefined;
  return net.devs.find((a) => a.kind === 'ap' && a.on && a.ssid === d.ssid && a.key === d.key);
}
export function liveLinks(net: Net): Link[] {
  const air = net.devs.flatMap((d): Link[] => { const a = wifiOf(net, d); return a ? [{ id: `w:${d.id}`, a: { dev: d.id, port: 'air' }, b: { dev: a.id, port: 'air' } }] : []; });
  return [...net.links.filter((l) => linkUp(net, l)), ...air];
}
/** The port a computer is using now, or undefined when it has no connection. */
export function activePort(net: Net, d: Device): string | undefined {
  const l = linkAt(net, d.id, 'lan');
  if (l && linkUp(net, l)) return 'lan';
  return wifiOf(net, d) ? 'air' : undefined;
}

/* ---------- layer 2: where a frame can go without a router ---------- */
const vlanOf = (d: Device, port: string) => (d.kind === 'switch' ? d.vlans![Number(port.slice(1)) - 1] : 1);
const carries = (d: Device, port: string, v: number) => { const x = vlanOf(d, port); return x === 0 || x === v; };

export interface Flood { ends: Map<string, { end: End; path: Hop[] }>; bridges: Set<string> }
export function flood(net: Net, start: End): Flood {
  const live = liveLinks(net), ends: Flood['ends'] = new Map(), bridges = new Set<string>(), seen = new Set<string>();
  const queue: { out: End; tag: number; path: Hop[] }[] = [{ out: start, tag: 0, path: [] }];
  while (queue.length) {
    const { out, tag, path } = queue.shift()!;
    for (const l of live) {
      if (!is(l.a, out.dev, out.port) && !is(l.b, out.dev, out.port)) continue;
      const to = other(l, out.dev, out.port), d = dev(net, to.dev)!;
      const next = [...path, { link: l.id, from: out, to }];
      if (!BRIDGES.includes(d.kind)) {
        const k = `${to.dev}:${to.port}`;
        // Computers and routers drop tagged frames.
        if (!tag && to.dev !== start.dev && !ends.has(k)) ends.set(k, { end: to, path: next });
        continue;
      }
      const at = vlanOf(d, to.port);
      if (d.kind === 'switch' ? at !== 0 && tag !== 0 : tag !== 0) continue;
      const v = at === 0 ? tag || 1 : at;
      if (seen.has(`${d.id}:${v}`)) continue;
      seen.add(`${d.id}:${v}`); bridges.add(d.id);
      const outs = [...PORTS[d.kind].map((p) => p.id), ...(d.kind === 'ap' ? ['air'] : [])];
      for (const p of outs) {
        if (p === to.port && p !== 'air') continue;
        if (!carries(d, p, v)) continue;
        queue.push({ out: { dev: d.id, port: p }, tag: d.kind === 'switch' && vlanOf(d, p) === 0 && v !== 1 ? v : 0, path: next });
      }
    }
  }
  return { ends, bridges };
}

/**
 * Switches caught in a loop. Frames that nobody claims circle for ever, so a ring of switches without
 * loop protection stops the whole segment. One protected switch in the ring is enough to cut it.
 */
export function looping(net: Net): Set<string> {
  const bad = new Set<string>();
  const risky = net.devs.filter((d) => d.kind === 'switch' && d.on && !d.stp);
  const links = liveLinks(net).filter((l) => risky.some((d) => d.id === l.a.dev) && risky.some((d) => d.id === l.b.dev));
  for (const v of new Set(risky.flatMap((d) => d.vlans!).map((x) => x || 1))) {
    let ring = links.filter((l) => carries(dev(net, l.a.dev)!, l.a.port, v) && carries(dev(net, l.b.dev)!, l.b.port, v));
    // Peel off dead ends. Whatever remains is a ring.
    for (let n = -1; n !== ring.length;) {
      n = ring.length;
      const deg = (id: string) => ring.reduce((s, l) => s + Number(l.a.dev === id) + Number(l.b.dev === id), 0);
      ring = ring.filter((l) => deg(l.a.dev) > 1 && deg(l.b.dev) > 1);
    }
    ring.forEach((l) => { bad.add(l.a.dev); bad.add(l.b.dev); });
  }
  return bad;
}
export const stormed = (f: Flood, bad: Set<string>) => [...f.bridges].some((b) => bad.has(b));

/* ---------- changes made by the player ---------- */
const fail = (net: Net, code: string, p: Params = {}): Outcome => ({ ok: false, net, code, p });
const put = (net: Net, id: string, patch: Partial<Device>): Net => ({ ...net, devs: net.devs.map((d) => (d.id === id ? { ...d, ...patch } : d)) });

function checkIp(n: Ip4): [string, Params] | null {
  if (n.dhcp) return null;
  if (!isHost(n.ip, n.mask)) return ['badIp', { ip: n.ip || '—' }];
  if (n.gw && !isHost(n.gw, n.mask)) return ['badIp', { ip: n.gw }];
  if (n.gw && !sameNet(n.ip, n.gw, n.mask)) return ['gwOutside', { ip: n.gw }];
  if (n.gw && n.gw === n.ip) return ['gwSelf', { ip: n.gw }];
  if (n.dns && !isHost(n.dns, 0)) return ['badIp', { ip: n.dns }];
  return null;
}

/** Applies one change. An impossible change leaves the network as it was and says why. */
export function apply(net: Net, a: Action): Outcome {
  const done = (next: Net, code: string, p: Params = {}): Outcome => ({ ok: true, net: next, code, p });
  if (a.t === 'place') {
    if (!SPOTS[a.spot]?.includes(a.kind)) return fail(net, 'spotKind');
    if (net.devs.some((d) => d.spot === a.spot)) return fail(net, 'spotBusy');
    if (net.devs.filter((d) => d.kind === a.kind).length >= (LIMIT[a.kind] ?? 9)) return fail(net, 'limit', { kind: a.kind });
    let i = 1; while (dev(net, a.kind + i)) i++;
    return done({ ...net, devs: [...net.devs, make(a.kind, a.kind + i, a.spot)] }, 'place', { dev: a.kind + i });
  }
  if (a.t === 'unlink') {
    if (!net.links.some((l) => l.id === a.id)) return fail(net, 'gone');
    return done({ ...net, links: net.links.filter((l) => l.id !== a.id) }, 'unlink');
  }
  if (a.t === 'link') {
    const da = dev(net, a.a.dev), db = dev(net, a.b.dev);
    if (!da || !db) return fail(net, 'gone');
    if (is(a.a, a.b.dev, a.b.port)) return fail(net, 'samePort');
    if (da === db && da.kind !== 'switch') return fail(net, 'sameDev');
    if (portType(net, a.a) !== portType(net, a.b)) return fail(net, 'portType');
    for (const e of [a.a, a.b]) if (linkAt(net, e.dev, e.port)) return fail(net, 'portBusy', { dev: e.dev, port: e.port });
    return done({ ...net, n: net.n + 1, links: [...net.links, { id: `c${net.n + 1}`, a: a.a, b: a.b }] }, 'link', { dev: a.a.dev, to: a.b.dev });
  }
  const d = dev(net, a.dev);
  if (!d) return fail(net, 'gone');
  const wrong = () => fail(net, 'notHere', { dev: d.id });
  switch (a.t) {
    case 'remove': return d.kind === 'isp' ? wrong() : done({ ...net, devs: net.devs.filter((x) => x !== d), links: net.links.filter((l) => l.a.dev !== d.id && l.b.dev !== d.id) }, 'remove', { dev: d.id });
    case 'power': return d.kind === 'isp' ? wrong() : done(put(net, d.id, { on: !d.on }), d.on ? 'off' : 'on', { dev: d.id });
    case 'net': { if (!d.net) return wrong(); const e = checkIp(a.net); return e ? fail(net, ...e) : done(put(net, d.id, { net: a.net }), 'saved', { dev: d.id }); }
    case 'lan': {
      if (!d[a.which]) return wrong();
      const twin = d[a.which === 'lan1' ? 'lan2' : 'lan1']!;
      if (!isHost(a.lan.ip, 24)) return fail(net, 'badIp', { ip: a.lan.ip || '—' });
      if (sameNet(a.lan.ip, twin.ip, 24)) return fail(net, 'lanOverlap');
      const own = Number(a.lan.ip.split('.')[3]);
      if (!(a.lan.from >= 1 && a.lan.to <= 254 && a.lan.from <= a.lan.to) || (own >= a.lan.from && own <= a.lan.to)) return fail(net, 'badPool');
      return done(put(net, d.id, { [a.which]: a.lan }), 'saved', { dev: d.id });
    }
    case 'vlan': return d.vlans && d.vlans[a.port - 1] !== undefined ? done(put(net, d.id, { vlans: d.vlans.map((x, i) => (i === a.port - 1 ? a.v : x)) }), 'saved', { dev: d.id }) : wrong();
    case 'flag': return d[a.key] === undefined ? wrong() : done(put(net, d.id, { [a.key]: a.v }), 'saved', { dev: d.id });
    case 'wifi': {
      if (d.ssid === undefined) return wrong();
      if (!a.ssid.trim()) return fail(net, 'noSsid');
      if (a.key.length < 8) return fail(net, 'shortKey');
      return done(put(net, d.id, { ssid: a.ssid.trim(), key: a.key }), 'saved', { dev: d.id });
    }
  }
}
export const leaseIp = (base: string, from: number, i: number) => withLast(base, from + i);
