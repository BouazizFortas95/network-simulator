import type { Kind, Net } from './types';
import { auto, connected, FAULTS, GW, manual, BRIEFS, MISSIONS, setup, SITE, staffed, test, three, WEB, WIFI, wire, type Fault } from './content';
import { logKey, type Goal, type Log, type Step } from './goals';

/**
 * The learning ladder. Tiers 0 to 3 are guided networks that each add one layer, tier 4 is a repair clinic
 * and tier 5 is the full game. Every tier starts from its own network, so any of them can be opened first.
 */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5;
export const TIERS: Tier[] = [0, 1, 2, 3, 4, 5];
export type GuidedTier = Exclude<Tier, 4 | 5>;
export const isGuided = (t: Tier | null): t is GuidedTier => t !== null && t <= 3;

/* ---------- what each tier shows ---------- */
/** Tier in which a device can first be added. */
const KIND_FROM: Partial<Record<Kind, Tier>> = { switch: 1, pc: 1, router: 2, ont: 2, ap: 3, laptop: 3, printer: 4, server: 4 };
export const kindsFor = (t: Tier) => (Object.keys(KIND_FROM) as Kind[]).filter((k) => KIND_FROM[k]! <= t);
/** Devices that a tier introduces. The first one only shows them. */
export const newKinds = (t: Tier): Kind[] => (t === 0 ? ['switch', 'router', 'ont', 'ap'] : kindsFor(t).filter((k) => KIND_FROM[k] === t));
/** Tier in which a part of the device panel first appears. "build" is every change: cables, power and settings. */
const SETTING_FROM = { build: 1, auto: 2, mask: 2, gw: 2, lan1: 2, wan: 2, dns: 3, wifi: 3, pool: 4, lan2: 5, isolate: 5, vlan: 5 } as const;
export type Setting = keyof typeof SETTING_FROM;
export const settingsFor = (t: Tier) => (Object.keys(SETTING_FROM) as Setting[]).filter((k) => SETTING_FROM[k] <= t);

/** How strict a session is. The original modes have no tier and show everything. */
export interface Rules {
  tier: Tier | null;
  /** only the devices and settings of the tier are shown */
  strict: boolean;
  /** refused changes count as mistakes; when false they only explain */
  scoring: boolean;
  /** the test ladder is shown in repairs, and the reason for a failed test costs no hint */
  guide: boolean;
}
export const rulesFor = (tier: Tier | null): Rules => ({ tier, strict: tier !== null && tier < 5, scoring: tier === null || tier >= 4, guide: tier !== null && tier < 5 });
export const allows = (r: Pick<Rules, 'tier' | 'strict'>, k: Setting) => !r.strict || r.tier === null || SETTING_FROM[k] <= r.tier;
export const offers = (r: Pick<Rules, 'tier' | 'strict'>, k: Kind) => !r.strict || r.tier === null || (KIND_FROM[k] ?? 9) <= r.tier;

/** Failed tests whose usual text needs a subject that a later tier teaches. Before that, simpler words are shown. */
export const EASY: Record<string, Setting> = { dup: 'pool', noIp: 'auto', noGw: 'dns', noHost: 'vlan' };

/* ---------- questions ---------- */
/** Answers in the order they are shown. The tests check every right answer against the simulation. */
export const QUESTIONS: Record<string, { options: string[]; right: string }> = {
  between: { options: ['router', 'switch', 'ap'], right: 'switch' },
  exit: { options: ['switch', 'printer', 'router'], right: 'router' },
  light: { options: ['address', 'cable', 'web'], right: 'cable' },
  number: { options: ['a10', 'a11', 'a12'], right: 'a12' },
  apart: { options: ['host', 'net', 'full'], right: 'net' },
  outside: { options: ['cable', 'name', 'gw'], right: 'gw' },
  name: { options: ['dns', 'cable', 'gw'], right: 'dns' },
  rung: { options: ['cable', 'dns', 'line'], right: 'line' },
};

/* ---------- guided tiers ---------- */
const find = (kind: Kind): Goal => ({ g: 'find', kind });
const ask = (q: string): Goal => ({ g: 'ask', q });
const add = (kind: Kind, n?: number): Goal => ({ g: 'has', kind, ...(n ? { n } : {}) });
const address = (dev: string, ip: string, extra = {}): Goal => ({ g: 'net', dev, net: { dhcp: false, ip, ...extra } });
export const PATHS: Record<GuidedTier, { start: () => Net; steps: Step[] }> = {
  0: { start: staffed, steps: [
    { ...find('switch'), card: 'switch' }, { ...find('router'), card: 'router' }, { ...find('ont'), card: 'ont' }, { ...find('ap'), card: 'ap' },
    { ...test('pc1', 'printer1'), card: 'ping' }, ask('between'), test('pc1', SITE), ask('exit')] },
  1: { start: () => setup([['pc', 'D1'], ['pc', 'D2']], [manual('pc2', 11)]), steps: [
    { ...add('switch'), card: 'switch' }, { ...wire('pc1', 'switch1'), card: 'cable' }, wire('pc2', 'switch1'), ask('light'),
    { ...address('pc1', '192.168.1.10'), card: 'ip' }, { ...test('pc1', 'pc2'), card: 'ping' }, ask('number'),
    add('pc', 3), wire('pc3', 'switch1'), address('pc3', '192.168.1.12'), test('pc3', 'pc2')] },
  2: { start: () => setup([], [manual('pc1', 10), manual('pc2', 11), address('pc3', '192.168.7.12')], three()), steps: [
    test('pc1', 'pc3', false), ask('apart'), { ...address('pc3', '192.168.1.12', { mask: 24 }), card: 'mask' }, test('pc1', 'pc3'),
    { ...add('router'), card: 'router' }, wire('router1:lan1', 'switch1'), { g: 'lan', dev: 'router1', which: 'lan1', lan: { dhcp: true }, card: 'dhcp' },
    { ...auto('pc1'), then: [auto('pc2'), auto('pc3')] }, { ...test('pc1', 'router1'), card: 'gateway' },
    { ...add('ont'), card: 'ont' }, wire('isp1', 'ont1:fiber'), wire('ont1:lan', 'router1:wan'), test('pc1', WEB), ask('outside')] },
  3: { start: () => setup([], [manual('pc1', 10, { gw: GW })], connected()), steps: [
    test('pc1', WEB), test('pc1', SITE, false), ask('name'), { g: 'net', dev: 'pc1', net: { dhcp: false, dns: GW }, card: 'dns' }, test('pc1', SITE),
    { ...add('ap'), card: 'ap' }, wire('ap1', 'switch1'), { g: 'wifi', dev: 'ap1', ...WIFI, card: 'wifi' }, add('laptop'), { g: 'wifi', dev: 'laptop1', ...WIFI }, test('laptop1', SITE),
    { ...ask('rung'), card: 'ladder' }] },
};

/* ---------- tiers 4 and 5 ---------- */
export interface Play { mode: 'tier' | 'mission' | 'fault' | 'exam'; ref: string }
const CLINIC = ['badCable', 'dnsWrong', 'duplicate'], EXTRA = ['static', 'guests', 'vlan'];
/** What can be started in each tier. The clinic uses the three faults of the club's first-aid lesson. */
export const TIER_PLAY: Record<Tier, Play[]> = {
  0: [{ mode: 'tier', ref: '0' }], 1: [{ mode: 'tier', ref: '1' }], 2: [{ mode: 'tier', ref: '2' }], 3: [{ mode: 'tier', ref: '3' }],
  4: CLINIC.map((ref) => ({ mode: 'fault', ref })),
  5: [...MISSIONS.filter((m) => EXTRA.includes(m.id)).map((m): Play => ({ mode: 'mission', ref: m.id })), ...FAULTS.filter((f) => !CLINIC.includes(f.id)).map((f): Play => ({ mode: 'fault', ref: f.id })), ...BRIEFS.map((b): Play => ({ mode: 'exam', ref: b.id }))],
};
/** Introduction cards of each tier, in reading order. */
export const TIER_CARDS: Record<Tier, string[]> = {
  0: ['switch', 'router', 'ont', 'ap', 'ping'], 1: ['cable', 'ip'], 2: ['mask', 'dhcp', 'gateway'], 3: ['dns', 'wifi', 'ladder'], 4: ['fixed'], 5: ['vlan', 'loop', 'nat', 'needs', 'grade'],
};
/** Cards that open by themselves when a job starts. Guided steps carry their own card. */
export const openingCards = (tier: Tier | null, p: Play): string[] => (tier === 4 ? ['ladder'] : tier !== 5 ? [] : p.mode === 'exam' ? ['needs', 'grade'] : p.ref === 'static' ? ['fixed'] : p.ref === 'vlan' ? ['vlan'] : []);

/** Tier 4 is finished when its three networks work again, tier 5 with a passed exam. `best` holds the saved results. */
export const PASS = 60;
export const tierPassed = (t: Tier, best: Record<string, number>) => (t === 4 ? TIER_PLAY[4].every((p) => best[`fault:${p.ref}`]) : t === 5 && BRIEFS.some((b) => (best[`exam:${b.id}`] ?? 0) >= PASS));
/** Tiers 4 and 5 are read from the saved results, so repairs and exams done outside the ladder count too. */
export const finishedTiers = (done: Tier[], best: Record<string, number>) => TIERS.filter((t) => done.includes(t) || tierPassed(t, best));

/* ---------- the test ladder ---------- */
export type RungId = 'near' | 'gateway' | 'number' | 'name';
export interface Rung { id: RungId; to: string; state: 'ok' | 'bad' | 'open' }
/**
 * Four tests from near to far, for the computer the customer complains about. Only tests that the player ran are
 * answered, and the store forgets them after every change. The first rung that fails shows where to look.
 */
export function rungs(f: Fault, log: Log): Rung[] {
  const near = /^[a-z]+\d$/.test(f.to) ? f.to : 'server1';
  return ([['near', near], ['gateway', 'router1'], ['number', WEB], ['name', SITE]] as const).map(([id, to]) => {
    const ok = log.lastIndexOf(logKey(f.from, to, true)), bad = log.lastIndexOf(logKey(f.from, to, false));
    return { id, to, state: ok === bad ? 'open' : ok > bad ? 'ok' : 'bad' };
  });
}
