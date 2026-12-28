import { describe, expect, it, vi } from 'vitest';
import en from '../src/i18n/en';
import ar from '../src/i18n/ar';
import { goalText } from '../src/i18n';
import { BRIEFS, connected, FAULTS, MISSIONS, office } from '../src/engine/content';
import { advance, askedKey, foundKey, logKey, met, solve, type Log } from '../src/engine/goals';
import { apply, dev, linkAt, linkUp } from '../src/engine/net';
import { addresses, addrOf, canPing, ping, targetIp } from '../src/engine/ping';
import { sameNet } from '../src/engine/ip';
import { allows, EASY, finishedTiers, isGuided, kindsFor, offers, openingCards, PATHS, QUESTIONS, rulesFor, rungs, settingsFor, TIER_CARDS, TIER_PLAY, tierPassed, TIERS, type GuidedTier } from '../src/engine/tiers';
import { upgradeSave } from '../src/store/save';
import type { Net } from '../src/engine/types';

const GUIDED = TIERS.filter(isGuided);
const send = (n: Net, from: string, to: string) => ping(n, from, targetIp(n, to));
/** Plays a tier up to a step (all of it by default) with the same functions as the game. */
function play(t: GuidedTier, until = Infinity) {
  const { start, steps } = PATHS[t]; let net = start(), step = 0, log: Log = [];
  while (step < Math.min(until, steps.length)) {
    const g = steps[step], at = `tier ${t}, step ${step} (${g.g})`;
    expect(met(net, g, log), `${at} is already done`).toBe(false);
    if (g.g === 'ping') { const r = send(net, g.from, g.to); expect(r.ok, `${at}: ${r.code}`).toBe(g.ok); log = [logKey(g.from, g.to, r.ok)]; }
    else if (g.g === 'find') { expect(net.devs.some((d) => d.kind === g.kind), at).toBe(true); log = [foundKey(g.kind)]; }
    else if (g.g === 'ask') log = [askedKey(g.q)];
    else for (let i = 0; i < 9 && !met(net, g); i++) for (const a of solve(net, g)) { const r = apply(net, a); expect(r.ok, `${at}: ${r.code}`).toBe(true); net = r.net; }
    const r = advance(net, steps, step, log);
    expect(r.step, at).toBe(step + 1);
    ({ net, step, log } = r);
  }
  return net;
}

describe('what a tier shows', () => {
  it('grows from tier to tier and never takes anything away', () => {
    for (const t of TIERS.slice(1)) for (const f of [kindsFor, settingsFor] as const) { const now = f(t) as string[]; for (const k of f((t - 1) as 0)) expect(now, `tier ${t}`).toContain(k); }
    expect(kindsFor(0)).toEqual([]); expect(settingsFor(0)).toEqual([]); expect(kindsFor(5).length).toBe(8);
  });
  it('is enough for every step of the tier', () => {
    for (const t of GUIDED) { const r = rulesFor(t); for (const g of PATHS[t].steps) for (const x of [g, ...(g.then ?? [])]) {
      if (x.g === 'has') expect(offers(r, x.kind), `${t} ${x.kind}`).toBe(true);
      if (x.g === 'link') expect(allows(r, 'build')).toBe(true);
      if (x.g === 'net') { expect(allows(r, 'build')).toBe(true); for (const [k, need] of [['mask', 'mask'], ['gw', 'gw'], ['dns', 'dns']] as const) if (k in x.net) expect(allows(r, need), `${t} ${k}`).toBe(true); if (x.net.dhcp) expect(allows(r, 'auto')).toBe(true); }
      if (x.g === 'lan') expect(allows(r, x.which), `${t} ${x.which}`).toBe(true);
      if (x.g === 'wifi') expect(allows(r, 'wifi')).toBe(true);
    } }
  });
  it('leaves the original game alone', () => {
    const full = rulesFor(null); expect(full).toEqual({ tier: null, strict: false, scoring: true, guide: false });
    expect({ ...rulesFor(5), tier: null }).toEqual(full);
    for (const k of settingsFor(5)) expect(allows(full, k)).toBe(true); for (const k of kindsFor(5)) expect(offers(full, k)).toBe(true);
    for (const t of GUIDED) expect(rulesFor(t).scoring).toBe(false);
    expect(allows({ tier: 1, strict: false }, 'vlan')).toBe(true);
  });
  it('has something to play and leaves nothing out', () => {
    const jobs = [...TIER_PLAY[4], ...TIER_PLAY[5]].map((p) => `${p.mode}:${p.ref}`); expect(new Set(jobs).size).toBe(jobs.length);
    for (const f of FAULTS) expect(jobs).toContain(`fault:${f.id}`); for (const b of BRIEFS) expect(jobs).toContain(`exam:${b.id}`);
    for (const j of jobs) { const [m, id] = j.split(':'); expect((m === 'mission' ? MISSIONS : m === 'fault' ? FAULTS : BRIEFS).some((x) => x.id === id), j).toBe(true); }
  });
});

describe('guided tiers', () => {
  for (const t of GUIDED) it(`tier ${t} can be played to its end`, () => { play(t); });
  it('settings made by the game do not send the player back', () => {
    const net = play(2), auto = (d: string) => dev(net, d)!.net!.dhcp; expect([auto('pc1'), auto('pc2'), auto('pc3')]).toEqual([true, true, true]);
    for (const step of [8, 9, 10]) expect(advance(net, PATHS[2].steps, step, []).step).toBeGreaterThanOrEqual(step);
  });
  it('an address that is really undone still counts as undone', () => {
    const net = play(2, 4), r = apply(net, { t: 'net', dev: 'pc3', net: { dhcp: false, ip: '192.168.7.12', mask: 24, gw: '', dns: '' } });
    expect(advance(r.net, PATHS[2].steps, 4, []).step).toBe(2);
  });
  it('ask only what the simulation confirms', () => {
    const path = (n: Net, a: string, b: string) => send(n, a, b).path.map((h) => h.to.dev);
    let n = play(0), p = path(n, 'pc1', 'printer1'); expect(p).toContain('switch1'); expect(p).not.toContain('router1'); expect(p).not.toContain('ap1');
    p = path(n, 'pc1', 'example.com'); expect(p).toContain('router1'); expect(p).not.toContain('printer1');
    n = play(1, 3); const l = linkAt(n, 'pc1', 'lan')!; expect(linkUp(n, l)).toBe(true); expect(addrOf(n, addresses(n), 'pc1')?.ip ?? '').toBe(''); expect(canPing(n, 'pc1', '198.51.100.80')).toBe(false);
    n = play(1, 6); const used = n.devs.flatMap((d) => d.net?.ip || []); expect(used).toEqual(expect.arrayContaining(['192.168.1.10', '192.168.1.11'])); expect(used).not.toContain('192.168.1.12');
    n = play(2, 1); expect(sameNet(dev(n, 'pc1')!.net!.ip, dev(n, 'pc3')!.net!.ip, 24)).toBe(false); expect(linkUp(n, linkAt(n, 'pc3', 'lan')!)).toBe(true); expect(n.links.length).toBe(3);
    n = FAULTS.find((f) => f.id === 'gateway')!.make(office()); expect(send(n, 'pc1', 'printer1').ok).toBe(true); expect(send(n, 'pc1', '198.51.100.80').ok).toBe(false);
    n = play(3, 2); expect(dev(n, 'pc1')!.net!.dns).toBe(''); expect(send(n, 'pc1', 'example.com').code).toBe('noDns');
    n = connected(); n = apply(n, { t: 'unlink', id: linkAt(n, 'ont1', 'lan')!.id }).net; for (const a of ['pc1', 'pc2', 'pc3']) expect([a === 'pc2' ? 'pc1' : 'pc2', 'router1', '198.51.100.80'].map((x) => send(n, a, x).ok), a).toEqual([true, true, false]);
  });
  it('every question is asked once and has its answer among the options', () => {
    const asked = GUIDED.flatMap((t) => PATHS[t].steps.flatMap((g) => (g.g === 'ask' ? [g.q] : []))); expect(asked.sort()).toEqual(Object.keys(QUESTIONS).sort());
    for (const q of Object.values(QUESTIONS)) expect(q.options).toContain(q.right);
  });
});

describe('texts of the ladder', () => {
  for (const [name, D] of [['en', en], ['ar', ar]] as const) it(`are complete in ${name}`, () => {
    expect(D.tiers.length).toBe(TIERS.length); expect(Object.keys(D.easy).sort()).toEqual(Object.keys(EASY).sort());
    // Subjects of later tiers stay out of the simpler words.
    for (const [code, t] of Object.entries(D.easy)) { expect(D.ping[code].length, code).toBe(3); expect(t.join(' '), code).not.toMatch(/DHCP|VLAN|gateway|mask|automatic|بوابة|قناع|تلقائي/i); }
    for (const t of GUIDED) { expect(D.tiers[t].why.length, `tier ${t}`).toBe(PATHS[t].steps.length); for (const g of PATHS[t].steps) { expect(goalText(name, g)).not.toMatch(/[{}]|undefined/); if (g.card) expect(D.cards[g.card], g.card).toBeTruthy(); } }
    for (const t of TIERS) for (const c of TIER_CARDS[t]) expect(D.cards[c]?.length, c).toBe(4);
    for (const [q, { options, right }] of Object.entries(QUESTIONS)) { expect(Object.keys(D.ask[q].options).sort(), q).toEqual([...options].sort()); expect(D.ask[q].options[right][1]).toMatch(/^(Right|صحيح)/); for (const o of options) if (o !== right) expect(D.ask[q].options[o][1]).not.toMatch(/^(Right|صحيح)/); }
  });
  it('every card belongs to one tier, and guided tiers open all of theirs', () => {
    const all = TIERS.flatMap((t) => TIER_CARDS[t]); expect(all.slice().sort()).toEqual(Object.keys(en.cards).sort());
    for (const t of GUIDED) for (const c of TIER_CARDS[t]) expect(PATHS[t].steps.some((g) => g.card === c), c).toBe(true);
    for (const t of TIERS) for (const p of TIER_PLAY[t]) for (const c of openingCards(t, p)) expect(all).toContain(c);
  });
});

describe('the clinic', () => {
  const climb = (id: string) => { const f = FAULTS.find((x) => x.id === id)!, n = f.make(office()); return rungs(f, rungs(f, []).map((r) => logKey(f.from, r.to, send(n, f.from, r.to).ok))); };
  it('the first rung that fails points at the fault', () => { for (const [id, rung] of [['badCable', 'near'], ['dnsWrong', 'name'], ['duplicate', 'near']]) expect(climb(id).find((r) => r.state === 'bad')?.id, id).toBe(rung); });
  // The router is a neighbour, so it answers even when the gateway setting is wrong. The advice of the third rung says so.
  it('the gateway setting shows only at the third rung', () => { for (const [id, rung] of [['gateway', 'number'], ['dhcpOff', 'near'], ['wanPort', 'number']]) expect(climb(id).find((r) => r.state === 'bad')?.id, id).toBe(rung); });
  it('counts only the latest test and starts empty', () => { const f = FAULTS[0], a = rungs(f, []); expect(a.every((r) => r.state === 'open')).toBe(true); expect(rungs(f, [logKey(f.from, a[0].to, false), logKey(f.from, a[0].to, true)])[0].state).toBe('ok'); });
});

describe('progress and saved games', () => {
  it('tier 4 needs its three repairs, tier 5 a passed exam', () => {
    const three = Object.fromEntries(TIER_PLAY[4].map((p) => [`fault:${p.ref}`, 1]));
    expect(tierPassed(4, three)).toBe(true); expect(tierPassed(4, { ...three, 'fault:dnsWrong': 0 })).toBe(false); expect(tierPassed(4, {})).toBe(false);
    expect(tierPassed(5, { 'exam:shop': 59 })).toBe(false); expect(tierPassed(5, { 'exam:shop': 60 })).toBe(true);
    expect(finishedTiers([1], { ...three, 'exam:home': 90 })).toEqual([1, 4, 5]);
  });
  it('a game saved by version 1.0 keeps everything', () => {
    const old = { lang: 'ar', sound: false, best: { 'mission:cable': 3, 'exam:home': 88 }, lab: office() };
    expect(upgradeSave(old)).toEqual({ ...old, tier: 0, tiersDone: [], cards: [] });
  });
  it('damaged values get a safe default', () => {
    for (const x of [null, 7, 'x', [], {}]) expect(upgradeSave(x)).toEqual({ sound: true, best: {}, lab: null, tier: 0, tiersDone: [], cards: [] });
    expect(upgradeSave({ lang: 'fr', sound: 1, best: { a: 'x', b: 2 }, lab: { devs: 3 }, tier: 9, tiersDone: [1, 1, '2', 8], cards: ['ping', 'ping', 'nope', 4] })).toEqual({ sound: true, best: { b: 2 }, lab: null, tier: 0, tiersDone: [1], cards: ['ping'] });
  });
});

describe('the game itself', async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('window', globalThis); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
  const { useGame, goalOf } = await import('../src/store/game'), g = () => useGame.getState(), wrong = { t: 'link', a: { dev: 'pc1', port: 'lan' }, b: { dev: 'pc1', port: 'lan' } } as const;
  it('a refused change costs nothing in a guided tier, and one mistake everywhere else', () => {
    for (const t of GUIDED) { g().start('tier', String(t), t); expect(g().act(wrong)).toBe(false); expect([g().s!.mistakes, g().s!.notes], `tier ${t}`).toEqual([0, 1]); }
    for (const [m, r, t] of [['fault', 'badCable', 4], ['exam', 'home', 5], ['mission', 'cable', null], ['fault', 'badCable', null]] as const) { g().start(m, r, t); g().act(m === 'mission' ? wrong : { t: 'remove', dev: 'isp1' }); expect([g().s!.mistakes, g().s!.notes], `${m} ${t}`).toEqual([1, 0]); }
  });
  it('tier 0 is finished with searches, tests and answers, and is remembered without stars', () => {
    vi.useFakeTimers(); g().reset(); g().start('tier', '0', 0); expect(g().intro).toEqual(['switch']); g().closeCard(); expect(g().cards).toEqual(['switch']);
    g().found('router1'); expect([g().s!.step, g().s!.notes]).toEqual([0, 1]);
    for (let i = 0; i < 20 && g().s!.status === 'play'; i++) { const goal = goalOf(g().s)!; g().showMe(); if (goal.g === 'ping') vi.runAllTimers(); if (goal.g === 'ask') { expect(goalOf(g().s)).toBe(goal); g().goOn(); } }
    expect(g().s!.status).toBe('done'); expect(g().tiersDone).toEqual([0]); expect(g().best).toEqual({}); expect(JSON.parse(kept.get('network-simulator')!).tiersDone).toEqual([0]); vi.useRealTimers();
  });
  it('nothing can be changed in tier 0', () => { g().start('tier', '0', 0); g().port({ dev: 'switch1', port: 'p1' }); expect(g().cable).toBeNull(); expect(g().s!.step).toBe(1); });
  it('a wrong answer explains and leaves the question open', () => {
    g().start('tier', '2', 2); useGame.setState({ s: { ...g().s!, step: 1 } }); g().answer('host'); g().goOn(); expect([g().s!.step, g().s!.notes, g().s!.mistakes]).toEqual([1, 1, 0]);
    g().answer('net'); g().goOn(); expect(g().s!.step).toBe(2); expect(g().tried).toEqual([]);
  });
  it('a change clears the test ladder', () => {
    vi.useFakeTimers(); g().start('fault', 'dnsWrong', 4); g().send('pc3', 'example.com'); vi.runAllTimers(); expect(g().s!.log.length).toBe(1);
    g().act({ t: 'power', dev: 'printer1' }); expect(g().s!.log).toEqual([]); vi.useRealTimers();
  });
});
