import type { Action, Kind, Net } from './types';
import { apply, emptyNet, ISP } from './net';
import { reach, type Goal, type Step } from './goals';

export const WIFI = { ssid: 'Office', key: 'blue-cable-7' };
export const WEB = ISP.web, SITE = ISP.site, GW = '192.168.1.1';

/** Builds a starting network from a list of placements and goals. */
export function setup(spots: [Kind, string][], goals: Goal[] = [], from: Net = emptyNet()): Net {
  for (const [kind, spot] of spots) { const r = apply(from, { t: 'place', kind, spot }); if (!r.ok) throw new Error(`${kind} ${spot}: ${r.code}`); from = r.net; }
  return reach(from, goals);
}
export const manual = (dev: string, last: number, extra = {}): Goal => ({ g: 'net', dev, net: { dhcp: false, ip: `192.168.1.${last}`, mask: 24, gw: '', dns: '', ...extra } });
export const auto = (dev: string): Goal => ({ g: 'net', dev, net: { dhcp: true } });
export const wire = (a: string, b: string): Goal => ({ g: 'link', a, b });
export const test = (from: string, to: string, ok = true): Goal => ({ g: 'ping', from, to, ok });
const can = (from: string, to: string, ok = true): Goal => ({ g: 'can', from, to, ok });

/* Each mission starts where a tidy version of the previous one ended. */
export const three = () => setup([['switch', 'R3'], ['pc', 'D1'], ['pc', 'D2'], ['pc', 'D3']], [wire('pc1', 'switch1'), wire('pc2', 'switch1'), wire('pc3', 'switch1')]);
const routed = () => setup([['router', 'R2']], [wire('router1:lan1', 'switch1'), { g: 'lan', dev: 'router1', which: 'lan1', lan: { dhcp: true } }, auto('pc1'), auto('pc2'), auto('pc3')], three());
export const connected = () => setup([['ont', 'ont']], [wire('isp1', 'ont1:fiber'), wire('ont1:lan', 'router1:wan')], routed());
const wireless = () => setup([['ap', 'W1'], ['laptop', 'D4']], [wire('ap1', 'switch1'), { g: 'wifi', dev: 'ap1', ...WIFI }, { g: 'wifi', dev: 'laptop1', ...WIFI }], connected());
export const staffed = () => setup([['printer', 'D5'], ['server', 'R4']], [wire('printer1', 'switch1'), wire('server1', 'switch1'),
  manual('printer1', 20, { gw: GW, dns: GW }), manual('server1', 21, { gw: GW, dns: GW })], wireless());

const unplug = (n: Net, ...ids: string[]) => ({ ...n, links: n.links.filter((l) => !ids.includes(l.a.dev) && !ids.includes(l.b.dev)) });

export interface Mission { id: string; par: number; start: () => Net; steps: Step[] }
export const MISSIONS: Mission[] = [
  { id: 'cable', par: 180, start: () => setup([['pc', 'D1'], ['pc', 'D2']], [manual('pc2', 11)]),
    steps: [{ g: 'has', kind: 'switch' }, wire('pc1', 'switch1'), wire('pc2', 'switch1'), { g: 'net', dev: 'pc1', net: { dhcp: false, ip: '192.168.1.10', mask: 24 } }, test('pc1', 'pc2')] },
  { id: 'subnet', par: 120, start: () => setup([], [manual('pc1', 10), manual('pc2', 11), { g: 'net', dev: 'pc3', net: { dhcp: false, ip: '192.168.7.12', mask: 24 } }], three()),
    steps: [test('pc1', 'pc2'), test('pc1', 'pc3', false), { g: 'net', dev: 'pc3', net: { ip: '192.168.1.12', mask: 24 } }, test('pc1', 'pc3')] },
  { id: 'dhcp', par: 200, start: () => setup([], [manual('pc1', 10), manual('pc2', 11), auto('pc3')], three()),
    steps: [{ g: 'has', kind: 'router' }, wire('router1:lan1', 'switch1'), { g: 'lan', dev: 'router1', which: 'lan1', lan: { dhcp: true } }, auto('pc1'), auto('pc2'), test('pc1', 'router1')] },
  { id: 'internet', par: 160, start: routed,
    steps: [test('pc1', WEB, false), { g: 'has', kind: 'ont' }, wire('isp1', 'ont1:fiber'), wire('ont1:lan', 'router1:wan'), test('pc1', WEB)] },
  { id: 'dns', par: 120, start: () => setup([], [manual('pc1', 10, { gw: GW })], connected()),
    steps: [test('pc1', WEB), test('pc1', SITE, false), { g: 'net', dev: 'pc1', net: { dhcp: false, dns: GW } }, test('pc1', SITE)] },
  { id: 'wifi', par: 200, start: () => setup([['laptop', 'D4']], [], connected()),
    steps: [{ g: 'has', kind: 'ap' }, wire('ap1', 'switch1'), { g: 'wifi', dev: 'ap1', ...WIFI }, { g: 'wifi', dev: 'laptop1', ...WIFI }, test('laptop1', SITE)] },
  { id: 'static', par: 240, start: wireless,
    steps: [{ g: 'has', kind: 'printer' }, wire('printer1', 'switch1'), manual('printer1', 20, { gw: GW }), { g: 'has', kind: 'server' }, wire('server1', 'switch1'), manual('server1', 21, { gw: GW }), test('laptop1', 'printer1'), test('laptop1', 'server1')] },
  { id: 'guests', par: 300, start: () => unplug(staffed(), 'pc3'),
    steps: [{ g: 'lan', dev: 'router1', which: 'lan2', lan: { dhcp: true } }, { g: 'has', kind: 'switch', n: 2 }, wire('router1:lan2', 'switch2'), wire('pc3', 'switch2'),
      test('pc3', SITE), test('pc3', 'printer1'), { g: 'flag', dev: 'router1', key: 'isolate', v: true }, test('pc3', 'printer1', false), test('pc3', SITE)] },
  { id: 'vlan', par: 300, start: () => { let n = unplug(staffed(), 'pc3', 'server1'); n = reach(n, [wire('server1', 'switch1:p3')]); return reach(n, [{ g: 'lan', dev: 'router1', which: 'lan2', lan: { dhcp: true } }, { g: 'flag', dev: 'router1', key: 'isolate', v: true }]); },
    steps: [{ g: 'vlan', dev: 'switch1', ports: [7, 8], v: 20 }, wire('router1:lan2', 'switch1:p7'), wire('pc3', 'switch1:p8'), test('pc3', SITE), test('pc3', 'server1', false), test('pc1', 'server1')] },
];

/* ---------- faults ---------- */
/** A complete, healthy office. Every fault is one change to it. */
export const office = (): Net => {
  let n = setup([['switch', 'R1']], [wire('switch1', 'switch2')], staffed());
  n = reach(unplug(n, 'pc3', 'server1'), [wire('pc3', 'switch2'), wire('server1', 'switch2')]);
  return n;
};
export interface Fault { id: string; from: string; to: string; stars: 1 | 2 | 3; need: Goal[]; make: (n: Net) => Net }
const act = (n: Net, ...a: Action[]) => a.reduce((x, y) => { const r = apply(x, y); if (!r.ok) throw new Error(`${y.t}: ${r.code}`); return r.net; }, n);
const linkOf = (n: Net, d: string, p = 'lan') => n.links.find((l) => (l.a.dev === d && l.a.port === p) || (l.b.dev === d && l.b.port === p))!;
const cfg = (dev: string, last: number, gw = GW, dns = GW): Action => ({ t: 'net', dev, net: { dhcp: false, ip: `192.168.1.${last}`, mask: 24, gw, dns } });
const everyone: Goal[] = ['pc1', 'pc2', 'pc3', 'laptop1'].map((d) => can(d, SITE));
export const FAULTS: Fault[] = [
  { id: 'badCable', stars: 1, from: 'pc2', to: SITE, need: [can('pc2', SITE)], make: (n) => ({ ...n, links: n.links.map((l) => (l === linkOf(n, 'pc2') ? { ...l, bad: true } : l)) }) },
  { id: 'powerOff', stars: 1, from: 'pc3', to: SITE, need: everyone, make: (n) => act(n, { t: 'power', dev: 'switch2' }) },
  { id: 'gateway', stars: 1, from: 'pc1', to: SITE, need: [can('pc1', SITE), can('pc1', 'printer1')], make: (n) => act(n, cfg('pc1', 30, '192.168.1.254')) },
  { id: 'dnsWrong', stars: 1, from: 'pc3', to: SITE, need: [can('pc3', SITE)], make: (n) => act(n, cfg('pc3', 32, GW, '192.168.1.99')) },
  { id: 'dhcpOff', stars: 2, from: 'laptop1', to: SITE, need: everyone, make: (n) => act(n, { t: 'lan', dev: 'router1', which: 'lan1', lan: { ip: GW, dhcp: false, from: 100, to: 199 } }) },
  { id: 'wifiKey', stars: 1, from: 'laptop1', to: SITE, need: [can('laptop1', SITE)], make: (n) => act(n, { t: 'wifi', dev: 'laptop1', ssid: WIFI.ssid, key: 'blue-cable-1' }) },
  { id: 'duplicate', stars: 2, from: 'pc1', to: 'printer1', need: [can('pc1', 'printer1'), can('pc1', SITE), can('laptop1', 'printer1'), { g: 'fixed', kind: 'printer' }], make: (n) => act(n, cfg('printer1', 100)) },
  { id: 'wanPort', stars: 2, from: 'pc1', to: SITE, need: everyone, make: (n) => { const l = linkOf(n, 'router1', 'wan'); return act(n, { t: 'unlink', id: l.id }, { t: 'link', a: { dev: 'ont1', port: 'lan' }, b: { dev: 'router1', port: 'lan2' } }); } },
  { id: 'vlanWrong', stars: 3, from: 'pc1', to: 'server1', need: [can('pc1', 'server1'), can('laptop1', 'server1')], make: (n) => { const l = linkOf(n, 'server1'), e = l.a.dev === 'switch2' ? l.a : l.b; return act(n, { t: 'vlan', dev: 'switch2', port: Number(e.port.slice(1)), v: 20 }); } },
  { id: 'loop', stars: 3, from: 'pc2', to: SITE, need: [...everyone, can('pc1', 'server1')], make: (n) => act(n, { t: 'link', a: { dev: 'switch2', port: 'p7' }, b: { dev: 'switch2', port: 'p8' } }) },
];

/* ---------- exams ---------- */
export interface Brief { id: string; par: number; needs: Goal[]; solution: Goal[] }
const core: Goal[] = [{ g: 'has', kind: 'ont' }, { g: 'has', kind: 'router' }, { g: 'has', kind: 'switch' }, wire('isp1', 'ont1:fiber'), wire('ont1:lan', 'router1:wan'), wire('router1:lan1', 'switch1'), { g: 'lan', dev: 'router1', which: 'lan1', lan: { dhcp: true } }];
const pcs = (n: number): Goal[] => [{ g: 'has', kind: 'pc', n }, ...Array.from({ length: n }, (_, i) => wire(`pc${i + 1}`, 'switch1'))];
const air: Goal[] = [{ g: 'has', kind: 'ap' }, wire('ap1', 'switch1'), { g: 'wifi', dev: 'ap1', ...WIFI }, { g: 'has', kind: 'laptop' }, { g: 'wifi', dev: 'laptop1', ...WIFI }];
export const BRIEFS: Brief[] = [
  { id: 'home', par: 300, needs: [{ g: 'online', kind: 'pc', n: 1 }, { g: 'secureWifi' }, { g: 'noLoop' }], solution: [...core, ...pcs(1), ...air] },
  { id: 'shop', par: 480, needs: [{ g: 'online', kind: 'pc', n: 3 }, { g: 'fixed', kind: 'printer' }, { g: 'secureWifi' }, { g: 'noLoop' }],
    solution: [...core, ...pcs(3), ...air, { g: 'has', kind: 'printer' }, wire('printer1', 'switch1'), manual('printer1', 20, { gw: GW })] },
  { id: 'clinic', par: 600, needs: [{ g: 'online', kind: 'pc', n: 3 }, { g: 'fixed', kind: 'printer' }, { g: 'fixed', kind: 'server' }, { g: 'guests' }, { g: 'noLoop' }],
    solution: [...core, ...pcs(3), { g: 'has', kind: 'printer' }, wire('printer1', 'switch1'), manual('printer1', 20, { gw: GW }), { g: 'has', kind: 'server' }, wire('server1', 'switch1'), manual('server1', 21, { gw: GW }),
      { g: 'lan', dev: 'router1', which: 'lan2', lan: { dhcp: true } }, { g: 'flag', dev: 'router1', key: 'isolate', v: true }, { g: 'has', kind: 'switch', n: 2 }, wire('router1:lan2', 'switch2'), { g: 'has', kind: 'laptop' }, wire('laptop1', 'switch2')] },
];
