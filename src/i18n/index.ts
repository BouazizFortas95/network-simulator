import en, { type Dict } from './en';
import ar from './ar';
import type { Goal } from '../engine/goals';
import type { Net, Params } from '../engine/types';
import { maskIp } from '../engine/ip';
import { dev } from '../engine/net';

export type Lang = 'en' | 'ar';
/** Word joiners keep "Wi-Fi" on one line. Browsers may otherwise break after the hyphen. */
const tie = <T,>(x: T): T => (typeof x === 'string' ? x.replaceAll('Wi-Fi', 'Wi\u2060-\u2060Fi') : Array.isArray(x) ? x.map(tie) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, tie(v)])) : x) as T;
export const dicts: Record<Lang, Dict> = { en: tie(en), ar: tie(ar) };
export const fill = (s: string, p: Params = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));
/** Unicode isolates keep addresses and Latin names in one piece inside Arabic sentences. */
const iso = (lang: Lang, v: string | number) => (lang === 'ar' ? `\u2068${v}\u2069` : String(v));
export const say = (lang: Lang, s: string, p: Params = {}) => fill(s, Object.fromEntries(Object.entries(p).map(([k, v]) => [k, iso(lang, v)])));

const SINGLE = ['isp', 'ont', 'router'];
/** "switch2" becomes "Switch 2". The kind is part of the id, so this works for removed devices too. */
export function devName(lang: Lang, id: string): string {
  const m = /^([a-z]+)(\d+)$/.exec(id); if (!m) return id;
  const k = dicts[lang].kind[m[1]] ?? m[1];
  return SINGLE.includes(m[1]) ? k : `${k} ${m[2]}`;
}
export const portName = (lang: Lang, port: string) => { const P = dicts[lang].port; return /^p\d$/.test(port) ? fill(P.p, { n: port.slice(1) }) : P[port] ?? port; };
const refName = (lang: Lang, r: string) => { const [d, p] = r.split(':'); return p ? `${devName(lang, d)} (${portName(lang, p)})` : devName(lang, d); };
/** Engine results carry raw ids. They are named just before display. */
export const named = (lang: Lang, p: Params): Params => Object.fromEntries(Object.entries(p).map(([k, v]) => {
  if (k === 'dev' || (k === 'to' && typeof v === 'string')) return [k, devName(lang, String(v))];
  if (k === 'port') return [k, portName(lang, String(v))];
  if (k === 'role') return [k, dicts[lang].role[String(v)]];
  return k === 'kind' ? [k, dicts[lang].kind[String(v)]] : [k, v];
}));

export function goalText(lang: Lang, g: Goal, net?: Net): string {
  const D = dicts[lang], T = D.goal, s = (t: string, p: Params = {}) => say(lang, t, p), who = (x: string) => devName(lang, x);
  // Arabic reads better without brackets inside a sentence, so kinds are lower-cased only in English.
  const kind = (k: string) => (lang === 'en' && k !== 'pc' && k !== 'ont' ? D.kind[k].toLowerCase() : D.kind[k]);
  switch (g.g) {
    case 'has': return s(g.n === 3 ? T.has3 : g.n === 2 ? T.has2 : T.has, { kind: kind(g.kind) });
    case 'link': return s(T.link, { a: refName(lang, g.a), b: refName(lang, g.b) });
    case 'net':
      if (g.net.dhcp) return s(T.netAuto, { dev: who(g.dev) });
      if (!g.net.ip) return s(T.netDns, { dev: who(g.dev), dns: g.net.dns ?? '' });
      // The first tier has not met the mask yet.
      if (!g.net.mask) return s(T.netAddr, { dev: who(g.dev), ip: g.net.ip });
      return s(T.netIp, { dev: who(g.dev), ip: g.net.ip, mask: maskIp(g.net.mask) }) + (g.net.gw ? s(T.netGw, { gw: g.net.gw }) : '');
    case 'lan': return s(T.lan, { lan: g.which === 'lan1' ? D.ui.lan1 : D.ui.lan2 });
    case 'vlan': return s(T.vlan, { ports: g.ports.join(lang === 'ar' ? ' و' : ' and '), dev: who(g.dev), v: g.v });
    case 'flag': return s(g.key === 'stp' ? T.stp : T.isolate, { dev: who(g.dev) });
    case 'wifi': return s(g.dev.startsWith('ap') ? T.wifiAp : T.wifi, { dev: who(g.dev), ssid: g.ssid, key: g.key });
    case 'ping': case 'can': return s(T.ping, { a: who(g.from), b: net && !dev(net, g.to) ? g.to : who(g.to) });
    case 'find': return s(T.find, { kind: kind(g.kind) });
    case 'ask': return D.ask[g.q].q;
    case 'online': return s(g.n === 1 ? T.online1 : T.online, { n: g.n });
    case 'fixed': return s(T.fixed, { kind: kind(g.kind) });
    default: return T[g.g];
  }
}
