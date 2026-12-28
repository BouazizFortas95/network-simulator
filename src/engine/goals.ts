import type { Action, Device, End, Ip4, Kind, Lan, Net } from './types';
import { activePort, apply, dev, liveLinks, PORTS, portType, linkAt, looping, SPOTS, wifiOf } from './net';
import { addresses, addrOf, canPing, targetIp } from './ping';
import { sameNet, toNum } from './ip';

/** "switch1" means any port, "router1:wan" means exactly that one. */
export type Ref = string;
export type Goal =
  | { g: 'has'; kind: Kind; n?: number }
  | { g: 'link'; a: Ref; b: Ref }
  | { g: 'net'; dev: string; net: Partial<Ip4> }
  | { g: 'lan'; dev: string; which: 'lan1' | 'lan2'; lan: Partial<Lan> }
  | { g: 'vlan'; dev: string; ports: number[]; v: number }
  | { g: 'flag'; dev: string; key: 'isolate' | 'stp'; v: boolean }
  | { g: 'wifi'; dev: string; ssid: string; key: string }
  /** The player runs this test. `ok: false` means the lesson expects it to fail. */
  | { g: 'ping'; from: string; to: string; ok: boolean }
  /** The player points at the right device in the room, or picks the right answer (see QUESTIONS). */
  | { g: 'find'; kind: Kind }
  | { g: 'ask'; q: string }
  /** Requirements that are measured, not performed. */
  | { g: 'can'; from: string; to: string; ok: boolean }
  | { g: 'online'; kind: Kind; n: number }
  | { g: 'fixed'; kind: Kind }
  | { g: 'secureWifi' }
  | { g: 'guests' }
  | { g: 'noLoop' };
/** A step may open an introduction card first. `then` is work of the same kind that the game does afterwards. */
export type Step = Goal & { card?: string; then?: Goal[] };

/** What the player did in the current step: tests as "from>to>ok", devices found and questions answered as "find:kind" and "ask:id". */
export type Log = string[];
export const logKey = (from: string, to: string, ok: boolean) => `${from}>${to}>${ok}`;
export const foundKey = (kind: Kind) => `find:${kind}`;
export const askedKey = (q: string) => `ask:${q}`;
/** Steps that leave no trace in the network. They are remembered in the log and cannot be undone. */
const byLog = (g: Goal) => g.g === 'ping' || g.g === 'find' || g.g === 'ask';

const ref = (r: Ref) => { const [d, p] = r.split(':'); return { d, p }; };
const matches = (e: End, r: Ref) => { const { d, p } = ref(r); return e.dev === d && (!p || e.port === p); };
export const linkFor = (net: Net, a: Ref, b: Ref) => net.links.find((l) => (matches(l.a, a) && matches(l.b, b)) || (matches(l.a, b) && matches(l.b, a)));
const holds = <T extends object>(have: T | undefined, want: Partial<T>) => !!have && Object.entries(want).every(([k, v]) => have[k as keyof T] === v);
const online = (net: Net, d: Device) => canPing(net, d.id, 'example.com');

export function met(net: Net, goal: Goal, log: Log = []): boolean {
  switch (goal.g) {
    case 'has': return net.devs.filter((d) => d.kind === goal.kind).length >= (goal.n ?? 1);
    case 'link': return !!linkFor(net, goal.a, goal.b);
    case 'net': return holds(dev(net, goal.dev)?.net, goal.net);
    case 'lan': return holds(dev(net, goal.dev)?.[goal.which], goal.lan);
    case 'vlan': return goal.ports.every((p) => dev(net, goal.dev)?.vlans?.[p - 1] === goal.v);
    case 'flag': return dev(net, goal.dev)?.[goal.key] === goal.v;
    case 'wifi': { const d = dev(net, goal.dev); return d?.ssid === goal.ssid && d.key === goal.key; }
    case 'ping': return log.includes(logKey(goal.from, goal.to, goal.ok));
    case 'find': return log.includes(foundKey(goal.kind));
    case 'ask': return log.includes(askedKey(goal.q));
    case 'can': return canPing(net, goal.from, targetIp(net, goal.to)) === goal.ok;
    case 'online': return net.devs.filter((d) => d.kind === goal.kind && online(net, d)).length >= goal.n;
    case 'fixed': {
      // A fixed address that sits inside the DHCP range can be handed to somebody else later.
      const lans = net.devs.flatMap((r) => [r.lan1, r.lan2]).filter((l): l is Lan => !!l?.dhcp);
      return net.devs.some((d) => d.kind === goal.kind && !!d.net && !d.net.dhcp && !!activePort(net, d)
        && !lans.some((l) => sameNet(l.ip, d.net!.ip, 24) && toNum(d.net!.ip)! % 256 >= l.from && toNum(d.net!.ip)! % 256 <= l.to)
        && net.devs.some((x) => x !== d && !!x.net && canPing(net, x.id, d.net!.ip)));
    }
    case 'secureWifi': return net.devs.some((d) => d.kind === 'laptop' && !!wifiOf(net, d) && online(net, d));
    case 'guests': return guestsApart(net);
    case 'noLoop': return looping(net).size === 0;
  }
}
/**
 * Moves to the first step that is not done. Undoing an earlier step brings the player back to it.
 * A test may also give the result of a later step for the same pair: then the player worked ahead,
 * and the expected result can no longer be seen.
 */
export function advance(net: Net, steps: Step[], step: number, log: Log): { net: Net; step: number; log: Log } {
  // A later step may set the same device again. Then the earlier settings are replaced, not undone.
  const replaced = (g: Goal, i: number) => g.g === 'net' && steps.slice(i + 1, step + 1).some((x) => [x, ...(x.then ?? [])].some((y) => y.g === 'net' && y.dev === g.dev));
  const undone = steps.findIndex((g, i) => i < step && !byLog(g) && !met(net, g) && !replaced(g, i));
  if (undone >= 0) return { net, step: undone, log: [] };
  const ahead = (g: Goal, i: number) => g.g === 'ping' && log.includes(logKey(g.from, g.to, !g.ok)) && steps.some((x, j) => j > i && x.g === 'ping' && x.from === g.from && x.to === g.to && x.ok !== g.ok);
  // The log starts afresh with every step, so an old test never counts for a later one.
  while (step < steps.length && (met(net, steps[step], log) || ahead(steps[step], step))) { net = reach(net, steps[step].then ?? []); step++; log = []; }
  return { net, step, log };
}
/** At least one device lives on the second network, reaches the internet, and cannot reach anything on the first. */
function guestsApart(net: Net): boolean {
  const r = net.devs.find((d) => d.kind === 'router'); if (!r) return false;
  const A = addresses(net), at = (d: Device) => addrOf(net, A, d.id)?.ip ?? '';
  const hosts = net.devs.filter((d) => d.net && at(d));
  const guests = hosts.filter((d) => sameNet(at(d), r.lan2!.ip, 24)), staff = hosts.filter((d) => sameNet(at(d), r.lan1!.ip, 24));
  return guests.length > 0 && staff.length > 0 && guests.every((g) => online(net, g) && staff.every((s) => !canPing(net, g.id, at(s))));
}

/** Finds a free port that fits. Used by "Show me" and by the tests. */
function freePort(net: Net, r: Ref, type?: string): End | undefined {
  const { d, p } = ref(r), x = dev(net, d); if (!x) return undefined;
  if (p) return { dev: d, port: p };
  return PORTS[x.kind].map((q) => ({ dev: d, port: q.id })).find((e) => !linkAt(net, d, e.port) && (!type || portType(net, e) === type));
}
/** The changes that reach a goal from the current state. Empty for goals that are only measured. */
export function solve(net: Net, goal: Goal): Action[] {
  switch (goal.g) {
    case 'has': { const s = Object.keys(SPOTS).find((k) => SPOTS[k].includes(goal.kind) && !net.devs.some((d) => d.spot === k)); return s ? [{ t: 'place', kind: goal.kind, spot: s }] : []; }
    case 'link': {
      const out: Action[] = [];
      let n = net;
      for (const r of [goal.a, goal.b]) { const { d, p } = ref(r); const busy = p && linkAt(n, d, p); if (busy) { out.push({ t: 'unlink', id: busy.id }); n = apply(n, { t: 'unlink', id: busy.id }).net; } }
      const a = freePort(n, goal.a), b = freePort(n, goal.b, a && portType(n, a));
      return a && b ? [...out, { t: 'link', a, b }] : [];
    }
    case 'net': { const d = dev(net, goal.dev); return d?.net ? [{ t: 'net', dev: d.id, net: { ...d.net, ...goal.net } }] : []; }
    case 'lan': { const l = dev(net, goal.dev)?.[goal.which]; return l ? [{ t: 'lan', dev: goal.dev, which: goal.which, lan: { ...l, ...goal.lan } }] : []; }
    case 'vlan': return goal.ports.map((port) => ({ t: 'vlan', dev: goal.dev, port, v: goal.v }));
    case 'flag': return [{ t: 'flag', dev: goal.dev, key: goal.key, v: goal.v }];
    case 'wifi': return [{ t: 'wifi', dev: goal.dev, ssid: goal.ssid, key: goal.key }];
    default: return [];
  }
}
export function reach(net: Net, goals: Goal[]): Net {
  for (const g of goals) for (let i = 0; i < 9 && !met(net, g); i++) {
    const acts = solve(net, g); if (!acts.length) break;
    for (const a of acts) { const r = apply(net, a); if (!r.ok) throw new Error(`${JSON.stringify(a)}: ${r.code}`); net = r.net; }
  }
  return net;
}
/** Devices a goal talks about, for the highlight in the 3D room. */
export function focus(goal: Goal | undefined): string[] {
  if (!goal) return [];
  if (goal.g === 'link') return [ref(goal.a).d, ref(goal.b).d];
  if (goal.g === 'ping' || goal.g === 'can') return [goal.from, goal.to].filter((x) => /^[a-z]+\d$/.test(x));
  return 'dev' in goal ? [goal.dev] : [];
}
export const usedLinks = (net: Net) => liveLinks(net).length;
