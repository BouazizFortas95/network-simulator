import { create } from 'zustand';
import type { Action, Device, End, Hop, Kind, Net, Params, PingResult } from '../engine/types';
import { apply, emptyNet } from '../engine/net';
import { ping, targetIp } from '../engine/ping';
import { advance, focus, logKey, met, solve, type Goal, type Log } from '../engine/goals';
import { BRIEFS, FAULTS, MISSIONS, office } from '../engine/content';
import { examScore, stars, type Score } from '../engine/score';
import type { Lang } from '../i18n';
import { sfx } from '../audio/audio';

export type Mode = 'mission' | 'fault' | 'exam' | 'lab';
export type Screen = 'home' | 'list' | 'game' | 'academy';
export type View = 'room' | 'rack' | 'desks';
export interface Session { mode: Mode; ref: string; net: Net; step: number; log: Log; mistakes: number; hints: number; seconds: number; status: 'play' | 'done'; stars?: number; score?: Score }
export interface Shot { id: number; from: string; to: string; ip: string; res: PingResult; ms: number }
export interface Anim { id: number; path: Hop[]; back: Hop[]; ok: boolean; stop: string; hopMs: number }
export interface Note { id: number; ok: boolean; code: string; p: Params }

interface Saved { lang: Lang; sound: boolean; best: Record<string, number>; lab: Net | null }
const KEY = 'network-simulator';
const load = (): Partial<Saved> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>; } catch { return {}; } };
const old = load();
const firstLang = (): Lang => (navigator.languages?.some((l) => l.startsWith('ar')) ? 'ar' : 'en');

interface Game extends Saved {
  screen: Screen; list: Mode; s: Session | null;
  sel: string | null; placing: Kind | null; cable: End | null;
  view: { v: View; n: number }; zoom: number;
  shot: Shot | null; anim: Anim | null; explained: boolean; note: Note | null; hintsShown: number;
  from: string; to: string; ready: boolean;
  set: (p: Partial<Game>) => void;
  go: (screen: Screen, list?: Mode) => void;
  start: (mode: Mode, ref?: string) => void;
  act: (...a: Action[]) => boolean;
  port: (e: End) => void;
  send: (from: string, to: string) => void;
  showMe: () => void; hint: () => void; explain: () => void;
  submit: () => void; look: (v: View) => void; tick: () => void; reset: () => void;
}

export const stepsOf = (s: Session | null): Goal[] => (s?.mode === 'mission' ? MISSIONS.find((m) => m.id === s.ref)!.steps : []);
export const goalOf = (s: Session | null): Goal | undefined => (s?.status === 'play' ? stepsOf(s)[s.step] : undefined);
const listOf = (m: Mode) => (m === 'mission' ? MISSIONS : m === 'fault' ? FAULTS : BRIEFS).map((x) => x.id);
export const nextRef = (s: Session) => { const l = listOf(s.mode); return l[l.indexOf(s.ref) + 1]; };
const parOf = (s: Session) => (s.mode === 'mission' ? MISSIONS.find((m) => m.id === s.ref)!.par : 180);
const SOUND: Record<Action['t'], Parameters<typeof sfx>[0]> = { place: 'place', remove: 'unplug', link: 'plug', unlink: 'unplug', power: 'power', net: 'save', lan: 'save', vlan: 'save', flag: 'save', wifi: 'save' };
let ids = 0, flight = 0;

const progress = (s: Session): Session => (s.mode === 'mission' ? { ...s, ...advance(s.net, stepsOf(s), s.step, s.log) } : s);
/** Devices that were there when the mission began. The lesson talks about them, so they have to stay. */
const needed = (s: Session, id: string) => s.mode === 'mission' && MISSIONS.find((m) => m.id === s.ref)!.start().devs.some((d) => d.id === id);

export const useGame = create<Game>((set, get) => {
  const save = () => { const { lang, sound, best, lab } = get(); try { localStorage.setItem(KEY, JSON.stringify({ lang, sound, best, lab })); } catch { /* private mode: play without saving */ } };
  const record = (key: string, n: number) => set((g) => ({ best: { ...g.best, [key]: Math.max(g.best[key] ?? 0, n) } }));
  /** Stores a changed session, checks progress and finishes the job when everything is met. */
  const commit = (next: Session) => {
    let s = progress(next);
    const won = s.status === 'play' && ((s.mode === 'mission' && s.step >= stepsOf(s).length) || (s.mode === 'fault' && FAULTS.find((f) => f.id === s.ref)!.need.every((g) => met(s.net, g))));
    if (won) { s = { ...s, status: 'done', stars: stars({ mistakes: s.mistakes, hints: s.hints, seconds: s.seconds, par: parOf(s) }) }; record(`${s.mode}:${s.ref}`, s.stars!); sfx('win'); }
    if (s.mode === 'lab') set({ lab: s.net });
    const moved = s.step !== get().s?.step;
    set({ s }); save();
    if (moved && s.status === 'play') aim();
  };
  /** Points the camera and the test bar at the current step. */
  const aim = () => {
    const goal = goalOf(get().s); if (!goal) return;
    if (goal.g === 'ping') { set({ from: goal.from, to: goal.to, sel: null }); get().look('room'); return; }
    const racked = ['router', 'switch', 'server', 'ont', 'isp'];
    const about = goal.g === 'has' ? [goal.kind] : focus(goal).map((x) => x.replace(/\d+$/, ''));
    get().look(about.length && about.every((k) => racked.includes(k)) ? 'rack' : 'room');
  };
  return {
    lang: old.lang ?? firstLang(), sound: old.sound ?? true, best: old.best ?? {}, lab: old.lab ?? null,
    screen: 'home', list: 'mission', s: null, sel: null, placing: null, cable: null, view: { v: 'room', n: 0 }, zoom: 0,
    shot: null, anim: null, explained: false, note: null, hintsShown: 0, from: '', to: 'example.com', ready: false,
    set: (p) => { set(p); save(); },
    go: (screen, list) => { clearTimeout(flight); set({ screen, ...(list ? { list } : {}), s: null, sel: null, placing: null, cable: null, shot: null, anim: null, note: null, ready: false }); },
    start: (mode, ref = '') => {
      clearTimeout(flight);
      const net = mode === 'mission' ? MISSIONS.find((m) => m.id === ref)!.start() : mode === 'fault' ? FAULTS.find((f) => f.id === ref)!.make(office()) : mode === 'exam' ? emptyNet() : get().lab ?? office();
      const f = mode === 'fault' ? FAULTS.find((x) => x.id === ref)! : null;
      set({ screen: 'game', ready: get().screen === 'game' && get().ready, s: { mode, ref, net, step: 0, log: [], mistakes: 0, hints: 0, seconds: 0, status: 'play' }, sel: null, placing: null, cable: null, shot: null, anim: null, explained: false, note: null, hintsShown: 0, from: f?.from ?? net.devs.find((d) => d.net)?.id ?? '', to: f?.to ?? 'example.com', view: { v: 'room', n: 0 } });
      aim();
    },
    act: (...list) => {
      const { s } = get(); if (!s || s.status !== 'play') return false;
      const refuse = (code: string, p: Params = {}) => { set({ note: { id: ++ids, ok: false, code, p } }); sfx('error'); return false; };
      if (!list.length) return refuse('stuck');
      const gone = list.find((a) => a.t === 'remove' && needed(s, a.dev)); if (gone?.t === 'remove') return refuse('needed', { dev: gone.dev });
      let net = s.net, last = { code: '', p: {} as Params };
      for (const a of list) {
        const r = apply(net, a);
        if (!r.ok) { set({ s: { ...s, mistakes: s.mistakes + 1 }, note: { id: ++ids, ok: false, code: r.code, p: r.p } }); sfx('error'); return false; }
        net = r.net; last = r;
      }
      sfx(SOUND[list[list.length - 1].t]);
      set((g) => ({ note: { id: ++ids, ok: true, code: last.code, p: last.p }, sel: g.sel && net.devs.some((d) => d.id === g.sel) ? g.sel : null, from: net.devs.some((d) => d.id === g.from) ? g.from : net.devs.find((d) => d.net)?.id ?? '' }));
      commit({ ...s, net });
      return true;
    },
    /** First click picks up a cable, second click plugs in the other end. */
    port: (e) => {
      const { cable, act } = get();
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
      set({ shot: null, explained: s.mode === 'mission' || s.mode === 'lab', note: null, cable: null, placing: null, anim: { id, path: res.path, back: res.back, ok: res.ok, stop: res.stop, hopMs } });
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
      act(...solve(s.net, goal));
    },
    hint: () => set((g) => (g.s && g.hintsShown < 2 ? { hintsShown: g.hintsShown + 1, s: { ...g.s, hints: g.s.hints + 1 } } : {})),
    explain: () => set((g) => (g.s && !g.explained ? { explained: true, s: { ...g.s, hints: g.s.hints + 1 } } : {})),
    submit: () => {
      const { s } = get(); if (!s || s.mode !== 'exam' || s.status !== 'play') return;
      clearTimeout(flight);
      const score = examScore(s.net, BRIEFS.find((b) => b.id === s.ref)!, s.mistakes, s.seconds);
      record(`exam:${s.ref}`, score.total); set({ s: { ...s, status: 'done', score }, anim: null }); save(); sfx(score.total >= 60 ? 'win' : 'lost');
    },
    look: (v) => set((g) => ({ view: { v, n: g.view.n + 1 } })),
    tick: () => set((g) => (g.s?.status === 'play' && g.ready ? { s: { ...g.s, seconds: g.s.seconds + 1 } } : {})),
    reset: () => { set({ best: {}, lab: null }); save(); },
  };
});
export const devOf = (s: Session | null, id: string | null): Device | undefined => s?.net.devs.find((d) => d.id === id);
if (import.meta.env.DEV) (window as unknown as { __game: typeof useGame }).__game = useGame;
