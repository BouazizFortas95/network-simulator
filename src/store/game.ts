import { create } from 'zustand';
import type { Action, Device, End, Hop, Kind, Net, Params, PingResult } from '../engine/types';
import { apply, emptyNet } from '../engine/net';
import { ping, targetIp } from '../engine/ping';
import { advance, askedKey, focus, foundKey, logKey, met, solve, type Log, type Step } from '../engine/goals';
import { BRIEFS, FAULTS, MISSIONS, office } from '../engine/content';
import { examScore, stars, type Score } from '../engine/score';
import { allows, isGuided, openingCards, PATHS, QUESTIONS, rulesFor, type GuidedTier, type Rules, type Tier } from '../engine/tiers';
import { upgradeSave } from './save';
import type { Lang } from '../i18n';
import { sfx } from '../audio/audio';

/** "tier" is one of the four guided tiers of the ladder; its reference is the number of the tier. */
export type Mode = 'tier' | 'mission' | 'fault' | 'exam' | 'lab';
export type Screen = 'home' | 'list' | 'game' | 'academy' | 'tiers';
export type View = 'room' | 'rack' | 'desks';
/** `notes` counts the explanations of a tier that takes no points. The rules come from the tier; without one they are the original ones. */
export interface Session extends Rules { mode: Mode; ref: string; net: Net; step: number; log: Log; mistakes: number; notes: number; hints: number; seconds: number; status: 'play' | 'done'; stars?: number; score?: Score }
export interface Shot { id: number; from: string; to: string; ip: string; res: PingResult; ms: number }
export interface Anim { id: number; path: Hop[]; back: Hop[]; ok: boolean; stop: string; hopMs: number }
export interface Note { id: number; ok: boolean; code: string; p: Params }

const KEY = 'network-simulator';
const load = (): unknown => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
const old = upgradeSave(load());
const firstLang = (): Lang => (navigator.languages?.some((l) => l.startsWith('ar')) ? 'ar' : 'en');

interface Game {
  lang: Lang; sound: boolean; best: Record<string, number>; lab: Net | null;
  /** the rung that is open on the ladder, the guided tiers that are finished, and the cards that were read */
  tier: Tier; tiersDone: Tier[]; cards: string[];
  /** cards waiting to be read, and the answers tried in the current question */
  intro: string[]; tried: string[];
  screen: Screen; list: Mode; s: Session | null;
  sel: string | null; placing: Kind | null; cable: End | null;
  view: { v: View; n: number }; zoom: number;
  shot: Shot | null; anim: Anim | null; explained: boolean; note: Note | null; hintsShown: number;
  from: string; to: string; ready: boolean;
  set: (p: Partial<Game>) => void;
  go: (screen: Screen, list?: Mode) => void;
  start: (mode: Mode, ref?: string, tier?: Tier | null) => void;
  act: (...a: Action[]) => boolean;
  port: (e: End) => void;
  send: (from: string, to: string) => void;
  showMe: () => void; hint: () => void; explain: () => void;
  found: (dev: string) => void; answer: (option: string) => void; goOn: () => void;
  openCard: (id: string) => void; closeCard: () => void; showAll: () => void;
  submit: () => void; look: (v: View) => void; tick: () => void; reset: () => void;
}

/** Missions and guided tiers are both a starting network and a list of steps. */
const courseOf = (s: Pick<Session, 'mode' | 'ref'> | null) => (s?.mode === 'mission' ? MISSIONS.find((m) => m.id === s.ref) : s?.mode === 'tier' ? PATHS[Number(s.ref) as GuidedTier] : undefined);
export const stepsOf = (s: Session | null): Step[] => courseOf(s)?.steps ?? [];
export const goalOf = (s: Session | null): Step | undefined => (s?.status === 'play' ? stepsOf(s)[s.step] : undefined);
/** Kinds the player has already found. While another one is searched, only these show their names. */
export const foundKinds = (s: Session): Kind[] => stepsOf(s).slice(0, s.step).flatMap((g) => (g.g === 'find' ? [g.kind] : []));
const listOf = (m: Mode) => (m === 'mission' ? MISSIONS : m === 'fault' ? FAULTS : BRIEFS).map((x) => x.id);
export const nextRef = (s: Session) => { const l = listOf(s.mode); return l[l.indexOf(s.ref) + 1]; };
const parOf = (s: Session) => (s.mode === 'mission' ? MISSIONS.find((m) => m.id === s.ref)!.par : 180);
const SOUND: Record<Action['t'], Parameters<typeof sfx>[0]> = { place: 'place', remove: 'unplug', link: 'plug', unlink: 'unplug', power: 'power', net: 'save', lan: 'save', vlan: 'save', flag: 'save', wifi: 'save' };
let ids = 0, flight = 0;

const progress = (s: Session): Session => (courseOf(s) ? { ...s, ...advance(s.net, stepsOf(s), s.step, s.log) } : s);
/** Devices that were there when the mission began. The lesson talks about them, so they have to stay. */
const needed = (s: Session, id: string) => !!courseOf(s)?.start().devs.some((d) => d.id === id);

export const useGame = create<Game>((set, get) => {
  const save = () => { const { lang, sound, best, lab, tier, tiersDone, cards } = get(); try { localStorage.setItem(KEY, JSON.stringify({ lang, sound, best, lab, tier, tiersDone, cards })); } catch { /* private mode: play without saving */ } };
  const record = (key: string, n: number) => set((g) => ({ best: { ...g.best, [key]: Math.max(g.best[key] ?? 0, n) } }));
  /** Cards open once, when their subject first appears. After that they are one press away. */
  const queue = (ids: (string | undefined)[]) => { const fresh = ids.filter((c): c is string => !!c && !get().cards.includes(c)); if (fresh.length) set({ intro: fresh }); };
  /** Stores a changed session, checks progress and finishes the job when everything is met. */
  const commit = (next: Session) => {
    let s = progress(next);
    const won = s.status === 'play' && ((!!courseOf(s) && s.step >= stepsOf(s).length) || (s.mode === 'fault' && FAULTS.find((f) => f.id === s.ref)!.need.every((g) => met(s.net, g))));
    if (won && isGuided(s.tier)) { const t = s.tier; s = { ...s, status: 'done' }; set((g) => ({ tiersDone: [...new Set([...g.tiersDone, t])] })); sfx('win'); }
    else if (won) { s = { ...s, status: 'done', stars: stars({ mistakes: s.mistakes, hints: s.hints, seconds: s.seconds, par: parOf(s) }) }; record(`${s.mode}:${s.ref}`, s.stars!); sfx('win'); }
    if (s.mode === 'lab') set({ lab: s.net });
    const moved = s.step !== get().s?.step;
    set({ s }); save();
    if (moved && s.status === 'play') { set({ tried: [] }); queue([goalOf(s)?.card]); aim(); }
  };
  /** Points the camera and the test bar at the current step. */
  const aim = () => {
    const goal = goalOf(get().s); if (!goal || goal.g === 'ask') return;
    if (goal.g === 'ping') { set({ from: goal.from, to: goal.to, sel: null }); get().look('room'); return; }
    const racked = ['router', 'switch', 'server', 'ont', 'isp'];
    const about = goal.g === 'has' || goal.g === 'find' ? [goal.kind] : focus(goal).map((x) => x.replace(/\d+$/, ''));
    get().look(about.length && about.every((k) => racked.includes(k)) ? 'rack' : 'room');
  };
  /** Explains without refusing anything: used by questions and by the search for a device. */
  const explainOnly = (code: string, p: Params) => { set((g) => ({ note: { id: ++ids, ok: false, code, p }, s: g.s && { ...g.s, notes: g.s.notes + 1 } })); sfx('error'); };
  return {
    ...old, lang: old.lang ?? firstLang(), intro: [], tried: [],
    screen: 'home', list: 'mission', s: null, sel: null, placing: null, cable: null, view: { v: 'room', n: 0 }, zoom: 0,
    shot: null, anim: null, explained: false, note: null, hintsShown: 0, from: '', to: 'example.com', ready: false,
    set: (p) => { set(p); save(); },
    go: (screen, list) => { clearTimeout(flight); set({ screen, ...(list ? { list } : {}), s: null, sel: null, placing: null, cable: null, shot: null, anim: null, note: null, intro: [], ready: false }); },
    start: (mode, ref = '', tier = null) => {
      clearTimeout(flight);
      const course = courseOf({ mode, ref });
      const net = course ? course.start() : mode === 'fault' ? FAULTS.find((f) => f.id === ref)!.make(office()) : mode === 'exam' ? emptyNet() : get().lab ?? office();
      const f = mode === 'fault' ? FAULTS.find((x) => x.id === ref)! : null;
      set({ screen: 'game', ready: get().screen === 'game' && get().ready, s: { ...rulesFor(tier), mode, ref, net, step: 0, log: [], mistakes: 0, notes: 0, hints: 0, seconds: 0, status: 'play' }, intro: [], tried: [], ...(tier === null ? {} : { tier }), sel: null, placing: null, cable: null, shot: null, anim: null, explained: false, note: null, hintsShown: 0, from: f?.from ?? net.devs.find((d) => d.net)?.id ?? '', to: f?.to ?? (mode === 'tier' ? course!.steps.find((g) => g.g === 'ping')!.to : 'example.com'), view: { v: 'room', n: 0 } });
      save(); queue([...openingCards(tier, { mode: mode as Exclude<Mode, 'lab'>, ref }), course?.steps[0].card]); aim();
    },
    act: (...list) => {
      const { s } = get(); if (!s || s.status !== 'play') return false;
      const refuse = (code: string, p: Params = {}) => { set({ note: { id: ++ids, ok: false, code, p } }); sfx('error'); return false; };
      if (!list.length) return refuse('stuck');
      const gone = list.find((a) => a.t === 'remove' && needed(s, a.dev)); if (gone?.t === 'remove') return refuse('needed', { dev: gone.dev });
      let net = s.net, last = { code: '', p: {} as Params };
      for (const a of list) {
        const r = apply(net, a);
        if (!r.ok) { set({ s: { ...s, ...(s.scoring ? { mistakes: s.mistakes + 1 } : { notes: s.notes + 1 }) }, note: { id: ++ids, ok: false, code: r.code, p: r.p } }); sfx('error'); return false; }
        net = r.net; last = r;
      }
      sfx(SOUND[list[list.length - 1].t]);
      set((g) => ({ note: { id: ++ids, ok: true, code: last.code, p: last.p }, sel: g.sel && net.devs.some((d) => d.id === g.sel) ? g.sel : null, from: net.devs.some((d) => d.id === g.from) ? g.from : net.devs.find((d) => d.net)?.id ?? '' }));
      // Old results of the test ladder say nothing about a changed network.
      commit({ ...s, net, log: s.mode === 'fault' ? [] : s.log });
      return true;
    },
    /** First click picks up a cable, second click plugs in the other end. */
    port: (e) => {
      const { cable, act, s, found } = get();
      if (goalOf(s)?.g === 'find') { found(e.dev); return; }
      if (s && !allows(s, 'build')) { set({ sel: e.dev }); return; }
      if (!cable) {
        set({ cable: e, placing: null }); sfx('unplug');
        // Nearly every cable from a desk or the ceiling ends in the rack, so show its sockets.
        if (/^(pc|laptop|printer|ap)/.test(e.dev)) get().look('rack');
        return;
      }
      if (cable.dev === e.dev && cable.port === e.port) { set({ cable: null }); return; }
      if (act({ t: 'link', a: cable, b: e })) set({ cable: null });
    },
    send: (from, to) => {
      const { s } = get(); if (!s || s.status !== 'play' || !from) return;
      clearTimeout(flight);
      const ip = targetIp(s.net, to), res = ping(s.net, from, ip), hops = res.path.length + res.back.length;
      const id = ++ids, hopMs = Math.min(420, 3400 / Math.max(1, hops));
      sfx('send');
      set({ shot: null, explained: s.mode === 'mission' || s.mode === 'lab' || s.guide, note: null, cable: null, placing: null, anim: { id, path: res.path, back: res.back, ok: res.ok, stop: res.stop, hopMs } });
      flight = window.setTimeout(() => {
        const now = get().s; if (!now) return;
        const far = res.path.some((h) => h.to.dev === 'isp1');
        set({ shot: { id, from, to, ip: res.ip, res, ms: res.path.length + (far ? 9 : 0) || 1 }, anim: res.ok ? null : get().anim });
        sfx(res.ok ? 'ok' : 'lost');
        commit({ ...now, log: [...now.log, logKey(from, to, res.ok)] });
      }, hops * hopMs + 260);
    },
    showMe: () => {
      const { s, act, send } = get(), goal = goalOf(s); if (!s || !goal) return;
      set({ s: { ...s, hints: s.hints + 1 }, cable: null, placing: null });
      if (goal.g === 'ping') { send(goal.from, goal.to); return; }
      if (goal.g === 'find') { get().found(s.net.devs.find((d) => d.kind === goal.kind)!.id); return; }
      if (goal.g === 'ask') { get().answer(QUESTIONS[goal.q].right); return; }
      act(...solve(s.net, goal));
    },
    hint: () => set((g) => (g.s && g.hintsShown < 2 ? { hintsShown: g.hintsShown + 1, s: { ...g.s, hints: g.s.hints + 1 } } : {})),
    explain: () => set((g) => (g.s && !g.explained ? { explained: true, s: { ...g.s, hints: g.s.hints + 1 } } : {})),
    found: (id) => {
      const { s } = get(), goal = goalOf(s), d = devOf(s, id); if (!s || !d || goal?.g !== 'find') return;
      if (d.kind !== goal.kind) { explainOnly('notThis', { dev: id, role: d.kind }); return; }
      set({ note: { id: ++ids, ok: true, code: 'found', p: { dev: id } } }); sfx('ok');
      commit({ ...s, log: [...s.log, foundKey(d.kind)] });
    },
    /** A wrong answer explains itself and stays crossed out. The right one waits for "Continue", so it can be read. */
    answer: (o) => {
      const { s, tried } = get(), goal = goalOf(s); if (!s || goal?.g !== 'ask' || tried.includes(o)) return;
      const right = QUESTIONS[goal.q].right === o;
      set({ tried: [...tried, o], ...(right ? {} : { s: { ...s, notes: s.notes + 1 } }) }); sfx(right ? 'ok' : 'error');
    },
    goOn: () => { const { s, tried } = get(), goal = goalOf(s); if (s && goal?.g === 'ask' && tried.includes(QUESTIONS[goal.q].right)) { set({ shot: null, anim: null }); commit({ ...s, log: [...s.log, askedKey(goal.q)] }); } },
    openCard: (id) => set({ intro: [id] }),
    closeCard: () => { set((g) => ({ intro: g.intro.slice(1), cards: [...new Set([...g.cards, ...g.intro.slice(0, 1)])] })); save(); },
    showAll: () => set((g) => ({ s: g.s && { ...g.s, strict: false } })),
    submit: () => {
      const { s } = get(); if (!s || s.mode !== 'exam' || s.status !== 'play') return;
      clearTimeout(flight);
      const score = examScore(s.net, BRIEFS.find((b) => b.id === s.ref)!, s);
      record(`exam:${s.ref}`, score.total); set({ s: { ...s, status: 'done', score }, anim: null }); save(); sfx(score.total >= 60 ? 'win' : 'lost');
    },
    look: (v) => set((g) => ({ view: { v, n: g.view.n + 1 } })),
    tick: () => set((g) => (g.s?.status === 'play' && g.ready && !g.intro.length ? { s: { ...g.s, seconds: g.s.seconds + 1 } } : {})),
    reset: () => { set({ best: {}, lab: null, tier: 0, tiersDone: [], cards: [] }); save(); },
  };
});
export const devOf = (s: Session | null, id: string | null): Device | undefined => s?.net.devs.find((d) => d.id === id);
if (import.meta.env.DEV) (window as unknown as { __game: typeof useGame }).__game = useGame;
