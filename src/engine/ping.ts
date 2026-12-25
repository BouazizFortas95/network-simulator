import type { Device, End, Hop, Net, Params, PingResult } from './types';
import { activePort, dev, flood, ISP, isHostKind, linkAt, linkUp, looping, lookup, stormed, type Flood } from './net';
import { sameNet, toNum, withLast } from './ip';

export interface Addr { end: End; ip: string; mask: number; gw: string; dns: string; via: 'static' | 'dhcp' | 'none' }
export type Addrs = Map<string, Addr>;
const key = (e: End) => `${e.dev}:${e.port}`;
const cableUp = (net: Net, d: string, p: string) => { const l = linkAt(net, d, p); return !!l && linkUp(net, l); };

/** Works out the address of every port, including the leases handed out by DHCP servers. */
export function addresses(net: Net): Addrs {
  const out: Addrs = new Map(), bad = looping(net);
  const clients: End[] = [];
  const router = net.devs.find((d) => d.kind === 'router');
  out.set('isp1:fiber', { end: { dev: 'isp1', port: 'fiber' }, ip: ISP.gw, mask: 24, gw: '', dns: '', via: 'static' });
  if (router?.on) {
    for (const p of ['lan1', 'lan2'] as const) out.set(`${router.id}:${p}`, { end: { dev: router.id, port: p }, ip: router[p]!.ip, mask: 24, gw: '', dns: '', via: 'static' });
    if (cableUp(net, router.id, 'wan')) clients.push({ dev: router.id, port: 'wan' });
  }
  for (const d of net.devs) {
    if (!d.net) continue;
    const port = activePort(net, d);
    if (d.net.dhcp) { if (port) clients.push({ dev: d.id, port }); }
    else if (d.net.ip) { const end = { dev: d.id, port: port ?? 'lan' }; out.set(key(end), { end, ip: d.net.ip, mask: d.net.mask, gw: d.net.gw, dns: d.net.dns, via: 'static' }); }
  }
  const used = new Map<string, number>();
  for (const end of clients) {
    const none = () => out.set(key(end), { end, ip: '', mask: 24, gw: '', dns: '', via: 'none' });
    const f = flood(net, end);
    if (stormed(f, bad)) { none(); continue; }
    const server = [...f.ends.values()].map((x) => x.end).find((e) => e.dev === 'isp1' || (e.dev === router?.id && e.port !== 'wan' && router[e.port as 'lan1' | 'lan2']!.dhcp));
    if (!server) { none(); continue; }
    const i = used.get(key(server)) ?? 0; used.set(key(server), i + 1);
    const lan = server.dev === 'isp1' ? null : router![server.port as 'lan1' | 'lan2']!;
    if (lan && lan.from + i > lan.to) { none(); continue; }
    out.set(key(end), lan
      ? { end, ip: withLast(lan.ip, lan.from + i), mask: 24, gw: lan.ip, dns: lan.ip, via: 'dhcp' }
      : { end, ip: withLast(ISP.gw, ISP.firstLease + i), mask: 24, gw: ISP.gw, dns: ISP.dns, via: 'dhcp' });
  }
  return out;
}
/** Current address of a computer, whichever port it uses. */
export const addrOf = (net: Net, A: Addrs, id: string) => { const d = dev(net, id); return d && (A.get(`${id}:${activePort(net, d) ?? 'lan'}`) ?? A.get(`${id}:lan`)); };

interface Trip { ok: boolean; code: string; p: Params; path: Hop[]; stop: string; end?: End }
/** Carries one packet to `dst`, router by router. */
function deliver(net: Net, A: Addrs, src: End, dst: string): Trip {
  const bad = looping(net);
  const path: Hop[] = [];
  const stop = (at: string, code: string, p: Params = {}): Trip => ({ ok: false, code, p, path, stop: at });
  /** ARP: ask the segment who owns an address. */
  const ask = (from: End, ip: string): { f: Flood; hits: { end: End; path: Hop[] }[] } => {
    const f = flood(net, from);
    return { f, hits: [...f.ends.values()].filter((x) => A.get(key(x.end))?.ip === ip) };
  };
  let at: End = src;
  for (let guard = 0; guard < 6; guard++) {
    const d = dev(net, at.dev)!, me = A.get(key(at));
    let out = at, next = dst;
    if (isHostKind(d.kind)) {
      if (!me?.ip) return stop(d.id, 'noIp', { dev: d.id });
      if (!sameNet(me.ip, dst, me.mask)) {
        if (!me.gw) return stop(d.id, 'noGw', { dev: d.id, ip: dst });
        next = me.gw;
      }
    } else if (d.kind === 'router') {
      const lan = (['lan1', 'lan2'] as const).find((p) => sameNet(d[p]!.ip, dst, 24));
      if (lan) {
        if (d.isolate && at.port !== 'wan' && at.port !== lan) return stop(d.id, 'isolated');
        out = { dev: d.id, port: lan };
      } else {
        const wan = A.get(`${d.id}:wan`);
        if (!wan?.ip) return stop(d.id, 'wanDown');
        out = { dev: d.id, port: 'wan' }; if (!sameNet(wan.ip, dst, 24)) next = wan.gw;
      }
    } else if (sameNet(ISP.gw, dst, 24)) { /* another customer on the same line */ } else return stop(d.id, 'noRoute', { ip: dst });

    const { f, hits } = ask(out, next);
    if (stormed(f, bad)) return stop([...f.bridges].find((b) => bad.has(b))!, 'loop');
    if (hits.length > 1) { path.push(...hits[0].path); return stop(hits[0].end.dev, 'dup', { ip: next }); }
    if (!hits.length) return stop(d.id, next === dst ? 'noHost' : 'noGwAnswer', { ip: next });
    path.push(...hits[0].path);
    at = hits[0].end;
    const here = dev(net, at.dev)!;
    if (next === dst) return { ok: true, code: 'ok', p: {}, path, stop: here.id, end: at };
    if (here.kind === 'router' && [here.lan1!.ip, here.lan2!.ip, A.get(`${here.id}:wan`)?.ip].includes(dst)) return { ok: true, code: 'ok', p: {}, path, stop: here.id, end: at };
    if (here.kind === 'isp' && (dst === ISP.web || dst === ISP.dns)) return { ok: true, code: 'ok', p: {}, path, stop: here.id, end: at };
    // A packet handed to a device that does not route goes nowhere.
    if (isHostKind(here.kind)) return stop(here.id, 'notRouter', { dev: here.id, ip: next });
  }
  return stop(at.dev, 'noRoute', { ip: dst });
}

/** Sends an echo request from a device to an address or a name, and brings the answer back. */
export function ping(net: Net, from: string, target: string): PingResult {
  const A = addresses(net), d = dev(net, from);
  const no = (code: string, p: Params = {}, t?: Trip, ip = ''): PingResult => ({ ok: false, code, p, path: t?.path ?? [], back: [], ip, stop: t?.stop ?? from });
  if (!d?.net) return no('gone');
  if (!d.on) return no('off', { dev: from });
  const port = activePort(net, d);
  if (!port) return no(d.kind === 'laptop' && !linkAt(net, from, 'lan') ? 'noWifi' : 'noLink', { dev: from });
  const src: End = { dev: from, port }, f = flood(net, src);
  if (stormed(f, looping(net))) return no('loop', {}, { ok: false, code: '', p: {}, path: [], stop: [...f.bridges][0] });
  const me = A.get(key(src));
  if (!me?.ip) return no(d.net.dhcp ? 'noLease' : 'noIp', { dev: from });
  const twin = [...f.ends.values()].find((x) => A.get(key(x.end))?.ip === me.ip);
  if (twin) return no('dup', { ip: me.ip }, { ok: false, code: '', p: {}, path: twin.path, stop: twin.end.dev });

  let ip = target.trim();
  if (!ip) return no('noTarget');
  if (toNum(ip) === null) {
    if (!me.dns) return no('noDns', { dev: from });
    const q = deliver(net, A, src, me.dns);
    if (!q.ok) return no('dnsFail', { ip: me.dns }, q);
    const server = dev(net, q.end!.dev)!;
    if (server.kind === 'router') { const up = deliver(net, A, { dev: server.id, port: 'lan1' }, ISP.dns); if (!up.ok) return no('dnsFail', { ip: me.dns }, { ...up, path: [...q.path, ...up.path] }); }
    else if (server.kind !== 'isp') return no('dnsFail', { ip: me.dns }, q);
    const found = lookup(ip);
    if (!found) return no('noName', { name: ip }, q);
    ip = found;
  }
  if (ip === me.ip) return { ok: true, code: 'ok', p: {}, path: [], back: [], ip, stop: from };
  const go = deliver(net, A, src, ip);
  if (!go.ok) return no(go.code, go.p, go, ip);
  const end = dev(net, go.end!.dev)!;
  const reversed = go.path.map((h) => ({ link: h.link, from: h.to, to: h.from })).reverse();
  // Routers and the provider remember who asked. A computer has to find its own way back.
  if (isHostKind(end.kind)) {
    const back = deliver(net, A, go.end!, me.ip);
    if (!back.ok) return { ...no('noReturn', { dev: end.id, ip: me.ip }, go, ip), back: back.path };
    return { ok: true, code: 'ok', p: {}, path: go.path, back: back.path, ip, stop: end.id };
  }
  return { ok: true, code: 'ok', p: {}, path: go.path, back: reversed, ip, stop: end.id };
}
export const canPing = (net: Net, from: string, to: string) => ping(net, from, to).ok;
/** Resolves a goal's target: a device id becomes its current address. */
export function targetIp(net: Net, t: string): string {
  const d = dev(net, t);
  if (!d) return t;
  if (d.kind === 'router') return d.lan1!.ip;
  return addrOf(net, addresses(net), t)?.ip ?? '';
}
export const portLive = (net: Net, d: Device, port: string) => cableUp(net, d.id, port);
