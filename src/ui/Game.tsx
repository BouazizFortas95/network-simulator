import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Scene from '../scene/Scene';
import { COLOR } from '../scene/layout';
import type { Kind } from '../engine/types';
import { emptyNet, ISP, LIMIT, SPOTS } from '../engine/net';
import { addresses, addrOf, ping, targetIp } from '../engine/ping';
import { BRIEFS, FAULTS, office } from '../engine/content';
import { allows, EASY, isGuided, offers, QUESTIONS, tierPassed, TIER_PLAY, type Tier } from '../engine/tiers';
import { goalOf, nextRef, stepsOf, useGame, type Session } from '../store/game';
import { devName, fill, goalText, named, portName, say } from '../i18n';
import { clock, Icon, LangSwitch, Modal, SoundSwitch, Stars, useLanding, useT, type IconName } from './common';
import { DevicePanel } from './Device';
import { Below, Intro, Places, Question, Rungs, ShowAll } from './Tiers';

const KINDS: Kind[] = ['switch', 'router', 'ont', 'ap', 'pc', 'laptop', 'printer', 'server'];

/** Empty the lab or load the example. In the top bar on a computer, in the panel on a phone. */
function LabTools() {
  const T = useT(), { set, start } = useGame(), [ask, setAsk] = useState<'labEmpty' | 'labOffice' | null>(null);
  const load = () => { set({ lab: ask === 'labEmpty' ? emptyNet() : office() }); start('lab'); setAsk(null); };
  return <>
    {(['labEmpty', 'labOffice'] as const).map((k) => <button key={k} className="btn" onClick={() => setAsk(k)}>{T.ui[k]}</button>)}
    {ask && <Modal title={T.ui[ask]} onClose={() => setAsk(null)}><p className="text-mute">{T.ui.labAsk}</p><div className="mt-5 flex justify-end gap-2"><button className="btn" onClick={() => setAsk(null)}>{T.ui.cancel}</button><button className="btn-main" onClick={load}>{T.ui.replace}</button></div></Modal>}
  </>;
}

function Top() {
  const T = useT(), { s, go, submit } = useGame(), [ask, setAsk] = useState(''); if (!s) return null;
  const name = s.mode === 'tier' ? `${s.ref}. ${T.tiers[Number(s.ref)].name}` : s.mode === 'mission' ? T.mission[s.ref].name : s.mode === 'fault' ? T.fault[s.ref].name : s.mode === 'exam' ? T.exam[s.ref].name : T.ui.lab;
  return <header className="flex items-center gap-2 border-b border-line bg-card px-2 py-1.5 [grid-area:top] sm:gap-4 sm:px-3">
    <button className="icon-btn" aria-label={s.tier !== null ? T.ui.tiers : s.mode === 'lab' ? T.ui.home : T.ui.all} onClick={() => (s.tier !== null ? go('tiers') : s.mode === 'lab' ? go('home') : go('list', s.mode))}><Icon n="back" /></button>
    <h1 className="min-w-0 flex-1 truncate text-lg">{name}</h1>
    {s.mode !== 'lab' && s.scoring && <dl className="flex gap-4 text-sm tabular-nums"><div className="flex items-baseline gap-1.5"><dt className="text-mute max-sm:sr-only">{T.ui.time}</dt><dd className="font-semibold">{clock(s.seconds)}</dd></div><div className="flex items-baseline gap-1.5 max-sm:hidden"><dt className="text-mute">{T.ui.mistakes}</dt><dd className="font-semibold">{s.mistakes}</dd></div></dl>}
    {s.mode === 'exam' && <button className="btn-main" onClick={() => setAsk('submit')}>{T.ui.submit}</button>}
    {s.mode === 'lab' && <div className="flex gap-2 max-sm:hidden sm:gap-4"><LabTools /></div>}
    <SoundSwitch /><span className="max-sm:hidden"><LangSwitch /></span>
    {ask === 'submit' && <Modal title={T.ui.submit} onClose={() => setAsk('')}><p className="text-mute">{T.ui.submitAsk}</p><div className="mt-5 flex justify-end gap-2"><button className="btn" onClick={() => setAsk('')}>{T.ui.cancel}</button><button className="btn-main" onClick={() => { setAsk(''); submit(); }}>{T.ui.submit}</button></div></Modal>}
  </header>;
}

/** What to do now: the current step, the customer's complaint or the exam's list of needs. */
function Task() {
  const T = useT(), { s, lang, showMe, hint, hintsShown, anim, shot, tried, openCard } = useGame(); if (!s || s.mode === 'lab') return null;
  const box = 'rise pointer-events-auto w-full max-w-[560px] rounded-xl bg-card/97 px-4 py-3 shadow-[0_2px_14px_rgb(16_28_35/0.16)]';
  if (s.mode === 'mission' || s.mode === 'tier') {
    const goal = goalOf(s), n = stepsOf(s).length; if (!goal) return null;
    const why = s.mode === 'tier' ? T.tiers[Number(s.ref)].why[s.step] : T.mission[s.ref].why[s.step];
    // The search cannot be solved without its text, so it is not folded away there. A question has it beside the answers.
    const find = goal.g === 'find', ask = goal.g === 'ask';
    return <section className={box} aria-live="polite" key={s.step}>
      <div className="flex items-center justify-between gap-3"><p className="text-xs text-mute">{T.ui.step.replace('{n}', String(s.step + 1)).replace('{of}', String(n))}</p>
        <div className="flex gap-1.5">{goal.card && <button className="btn-small" aria-label={fill(T.ui.cardOpen, { title: T.cards[goal.card][0] })} onClick={() => openCard(goal.card!)}><Icon n="info" className="size-4 text-net" /><span className="max-sm:hidden">{T.cards[goal.card][0]}</span></button>}
          <button className="btn-small" disabled={(!!anim && !shot) || (goal.g === 'ask' && !!tried.length && tried.includes(QUESTIONS[goal.q].right))} onClick={showMe}>{goal.g === 'ping' ? T.ui.showMeTest : goal.g === 'ask' ? T.ui.answer : T.ui.showMe}</button></div></div>
      <h2 className="mt-0.5 text-base leading-snug">{goalText(lang, goal, s.net)}</h2>
      {!find && !ask && <details className="group mt-1 md:hidden"><summary className="cursor-pointer text-sm font-medium text-net">{T.ui.why}</summary><p className="mt-1 text-sm leading-relaxed text-mute">{why}</p></details>}
      <p className={`mt-1 text-sm leading-relaxed text-mute ${find ? '' : ask ? 'max-[859px]:hidden' : 'hidden md:block'}`}>{why}</p>
      {goal.g === 'ask' && <div className="max-[859px]:hidden"><Question q={goal.q} /></div>}
      <div className="mt-2 flex gap-1" aria-hidden>{Array.from({ length: n }, (_, i) => <span key={i} className={`h-1 flex-1 rounded-full ${i < s.step ? 'bg-net' : 'bg-line'}`} />)}</div>
    </section>;
  }
  if (s.mode === 'fault') { const f = T.fault[s.ref]; return <section className={box}>
    <div className="flex items-center justify-between gap-3"><p className="text-xs text-mute">{T.ui.customer}</p><button className="btn-small" disabled={hintsShown >= 2} onClick={hint}>{hintsShown >= 2 ? T.ui.noHints : T.ui.hint}</button></div>
    <p className="mt-1 leading-snug font-medium">{lang === 'ar' ? `«${f.say}»` : `“${f.say}”`}</p>
    {f.hints.slice(0, hintsShown).map((h) => <p key={h} className="rise mt-2 border-t border-line pt-2 text-sm leading-relaxed max-[859px]:hidden">{h}</p>)}
    {s.guide && <div className="mt-3 border-t border-line pt-2.5 max-[859px]:hidden"><Rungs /></div>}
  </section>; }
  const b = BRIEFS.find((x) => x.id === s.ref)!;
  return <section className={`${box} !max-w-[420px]`}><details open={innerWidth >= 860}><summary className="cursor-pointer text-[15px] font-semibold">{T.ui.needs}</summary><ul className="mt-2 grid list-disc gap-1 ps-5 text-sm leading-relaxed">{b.needs.map((g, i) => <li key={i}>{goalText(lang, g)}</li>)}</ul></details></section>;
}

const Title = ({ children, className }: { children: ReactNode; className: string }) => { const ref = useLanding<HTMLHeadingElement>(); return <h2 ref={ref} tabIndex={-1} className={`outline-none ${className}`}>{children}</h2>; };
function Equipment() {
  const T = useT(), { s, placing, set, act, lang } = useGame(); if (!s) return null;
  const net = s.net, A = addresses(net);
  const spots = placing ? Object.keys(SPOTS).filter((k) => SPOTS[k].includes(placing) && !net.devs.some((d) => d.spot === k)) : [];
  if (placing) return <div className="rise px-4 py-4"><Title key={placing} className="flex items-center gap-2.5 text-lg"><Icon n={placing as IconName} className="size-6 text-net" />{T.kind[placing]}</Title><p className="mt-1 text-sm text-mute">{T.ui.choose}</p>
    <div className="mt-3 grid gap-1.5">{spots.map((k) => <button key={k} className="btn !justify-start text-start" onClick={() => { if (act({ t: 'place', kind: placing, spot: k })) set({ placing: null }); }}>{T.spot[k]}</button>)}<button className="mt-1 min-h-10 text-sm font-medium text-mute underline underline-offset-4" onClick={() => set({ placing: null })}>{T.ui.cancel}</button></div></div>;
  const goal = goalOf(s), kinds = KINDS.filter((k) => offers(s, k));
  if (goal?.g === 'find') return <Places />;
  return <div>
    {s.mode !== 'fault' && kinds.length > 0 && <section className="px-4 pt-4 pb-3"><Title className="mb-1.5 text-[15px]">{T.ui.equipment}</Title><ul>{kinds.map((k) => {
      const full = net.devs.filter((d) => d.kind === k).length >= (LIMIT[k] ?? 9) || !Object.keys(SPOTS).some((p) => SPOTS[p].includes(k) && !net.devs.some((d) => d.spot === p));
      const want = goal?.g === 'has' && goal.kind === k;
      return <li key={k}><button disabled={full} onClick={() => set({ placing: k, cable: null })} className={`-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-start transition-colors hover:bg-wash ${want ? 'bg-[#fff1bd] hover:bg-[#ffe99a]' : ''}`}><Icon n={k as IconName} className="size-6 text-net" /><span className="min-w-0 flex-1 leading-tight"><span className="block text-sm font-medium">{T.kind[k]}</span><span className="block text-xs text-mute">{T.role[k]}</span></span><Icon n="plus" className="size-4 text-mute" /></button></li>; })}</ul></section>}
    <section className="border-t border-line px-4 py-3 first:border-0"><Title className="mb-1.5 text-[15px]">{T.ui.inRoom}</Title><ul>{net.devs.map((d) => { const ip = d.net && addrOf(net, A, d.id)?.ip; return <li key={d.id}><button className="-mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1 text-start hover:bg-wash" onClick={() => set({ sel: d.id })}><Icon n={d.kind as IconName} className={`size-5 ${d.on ? 'text-ink' : 'text-[#9aa8ad]'}`} /><span className="flex-1 text-sm font-medium">{devName(lang, d.id)}</span>{!d.on ? <span className="text-xs font-medium text-bad">{T.ui.off}</span> : d.net ? ip ? <span className="addr text-xs text-mute">{ip}</span> : <span className="text-xs font-medium text-bad">{T.ui.noAddress}</span> : null}</button></li>; })}</ul></section>
    {s.mode === 'lab' && <section className="grid gap-2 border-t border-line px-4 py-3 sm:hidden"><LabTools /></section>}
    <ShowAll />
  </div>;
}

/** The test bar: choose who asks whom, send, and read the answer. */
function Tester({ onMatrix }: { onMatrix: () => void }) {
  const T = useT(), { s, from, to, set, send, shot, anim, explained, explain, lang, intro, tried } = useGame(), [free, setFree] = useState(false);
  if (!s) return null;
  const hosts = s.net.devs.filter((d) => d.net), busy = !!anim && !shot, inside = s.strict && s.tier === 1, goal = goalOf(s), router = s.net.devs.some((d) => d.kind === 'router');
  const known = [...hosts.filter((d) => d.id !== from).map((d) => d.id), ...(router ? ['router1'] : []), ...(inside ? [] : s.strict && s.tier === 2 ? [ISP.web] : [ISP.web, ISP.site])], own = free || !known.includes(to);
  const sel = 'min-h-10 min-w-0 rounded-lg border border-white/25 bg-white/10 px-1.5 sm:px-2 text-sm text-white [&>option]:text-ink';
  const path = shot ? [shot.from, ...shot.res.path.map((h) => h.to.dev)].filter((x, i, a) => x !== a[i - 1]) : [];
  // The question about this result comes first. Its answer would be given away here.
  const quiz = goal?.g === 'ask' && !tried.includes(QUESTIONS[goal.q].right);
  const full = shot && !shot.res.ok ? T.ping[shot.res.code] : null, need = shot ? EASY[shot.res.code] : undefined, text = full && need && !allows(s, need) ? [full[0], ...T.easy[shot!.res.code]] : full, p = shot ? named(lang, shot.res.p) : {};
  return <div className="pointer-events-auto flex min-h-0 w-full max-w-[720px] flex-col">
    {shot && <div role="status" className="rise mb-2 max-h-[34dvh] min-h-13 overflow-y-auto rounded-xl bg-card px-4 py-3 shadow-[0_2px_14px_rgb(16_28_35/0.18)]">
      <div className="flex items-start gap-3"><p className={`flex-1 font-semibold ${shot.res.ok ? 'text-ok' : 'text-bad'}`}>{shot.res.ok ? say(lang, T.ui.reply, { ip: shot.ip, ms: shot.ms }) : text![0]}</p><button className="icon-btn -me-2 -mt-1.5 !size-9" aria-label={T.ui.close} onClick={() => set({ shot: null, anim: null })}><Icon n="close" className="size-4.5" /></button></div>
      {path.length > 1 && <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-mute"><span className="sr-only">{T.ui.route}</span>{path.map((x, i) => <span key={i} className="inline-flex items-center gap-1.5">{i > 0 && <Icon n="arrow" className="size-3.5" />}{devName(lang, x)}</span>)}</p>}
      {text && !quiz && (explained ? <p className="mt-2 text-sm leading-relaxed">{say(lang, text[1], p)} <span className="font-medium">{say(lang, text[2], p)}</span></p> : <button className="mt-1 min-h-9 text-sm font-medium text-net underline underline-offset-4" onClick={explain}>{T.ui.explain}</button>)}
      {intro.length > 0 && <button className="btn-main mt-2.5 !min-h-9" onClick={() => set({ shot: null, anim: null })}>{T.ui.goOn}</button>}
    </div>}
    <form className="flex shrink-0 items-center gap-1.5 rounded-xl bg-deep p-2 text-sm text-white shadow-lg sm:gap-2 sm:ps-4" onSubmit={(e) => { e.preventDefault(); send(from, to); }}>
      <span className="shrink-0 max-sm:sr-only">{T.ui.testFrom}</span>
      <select className={`${sel} flex-1`} aria-label={T.ui.testFrom} value={from} onChange={(e) => set({ from: e.target.value })}>{!hosts.length && <option value="">{T.ui.noHosts}</option>}{hosts.map((d) => <option key={d.id} value={d.id}>{devName(lang, d.id)}</option>)}</select>
      <span className="shrink-0 max-sm:sr-only">{T.ui.testTo}</span>
      {own ? <span className="flex min-w-0 flex-[1.4] items-center gap-1"><input autoFocus={free} className={`${sel} addr w-full placeholder:text-white/55`} aria-label={T.ui.other} placeholder={T.ui.otherPh} value={known.includes(to) ? '' : to} onChange={(e) => { setFree(true); set({ to: e.target.value }); }} /><button type="button" className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-white/15" aria-label={T.ui.cancel} onClick={() => { setFree(false); set({ to: known.at(-1)! }); }}><Icon n="close" className="size-4" /></button></span>
        : <select className={`${sel} flex-1 sm:flex-[1.4]`} aria-label={T.ui.testTo} value={to} onChange={(e) => (e.target.value === '*' ? setFree(true) : set({ to: e.target.value }))}>{known.map((k) => <option key={k} value={k}>{/^[a-z]+\d$/.test(k) ? devName(lang, k) : k}</option>)}{!inside && <option value="*">{T.ui.other}</option>}</select>}
      <button className="btn-main shrink-0 max-sm:!px-3" aria-label={T.ui.send} disabled={!from || busy}><span className="sm:hidden">Ping</span><span className="max-sm:hidden">{T.ui.send}</span></button>
      {!inside && <button type="button" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-white/15 max-sm:hidden" aria-label={T.ui.matrix} title={T.ui.matrix} onClick={onMatrix}><Icon n="grid" /></button>}
    </form>
  </div>;
}
function Matrix({ onClose }: { onClose: () => void }) {
  const T = useT(), { s, lang } = useGame(), net = s!.net, hosts = net.devs.filter((d) => d.net), cols = [...hosts.map((d) => d.id), ISP.site];
  const r = useMemo(() => hosts.map((h) => cols.map((c) => (c === h.id ? null : ping(net, h.id, targetIp(net, c)).ok))), [net]);
  return <Modal title={T.ui.matrix} onClose={onClose} wide>{hosts.length ? <><p className="mb-3 text-sm text-mute">{T.ui.matrixText}</p><div className="overflow-x-auto"><table className="text-sm"><thead><tr><td />{cols.map((c) => <th key={c} scope="col" className="px-2 pb-2 text-center text-xs font-medium">{devName(lang, c)}</th>)}</tr></thead><tbody>{hosts.map((h, i) => <tr key={h.id} className="border-t border-line"><th scope="row" className="py-1 pe-3 text-start font-medium whitespace-nowrap">{devName(lang, h.id)}</th>{r[i].map((ok, j) => <td key={j} className="p-1 text-center">{ok === null ? '' : <span role="img" aria-label={ok ? T.ui.on : T.ping.loop[0]} className={`inline-grid size-8 place-items-center rounded-md ${ok ? 'bg-[#d9f2e3] text-ok' : 'bg-[#f8dddd] text-bad'}`}><Icon n={ok ? 'check' : 'close'} className="size-4" /></span>}</td>)}</tr>)}</tbody></table></div></> : <p className="text-mute">{T.ui.noHosts}</p>}</Modal>;
}

/** What follows a finished job of the ladder: the next customer of the clinic, the next job of the last tier, or the tier above. */
function useNext(s: Session | null) {
  const T = useT(), { best, start, go, set } = useGame(); if (!s || s.tier === null) return null;
  const t = s.tier, jobs = TIER_PLAY[t], open = t === 4 ? jobs.find((p) => !best[`${p.mode}:${p.ref}`]) : t === 5 ? jobs[jobs.findIndex((p) => p.mode === s.mode && p.ref === s.ref) + 1] : undefined;
  if (open) return { text: t === 4 ? T.ui.tNextJob : T.ui.next, run: () => start(open.mode, open.ref, t) };
  const up = (t + 1) as Tier; if (t === 5) return null;
  return { text: `${T.ui.tNext}: ${up}. ${T.tiers[up].name}`, run: () => { if (isGuided(up)) start('tier', String(up), up); else { set({ tier: up }); go('tiers'); } } };
}
function Done() {
  const T = useT(), { s, go, start, lang, best } = useGame(), climb = useNext(s); if (!s || s.status !== 'done') return null;
  if (isGuided(s.tier)) return <Modal title={fill(T.ui.tDone, { n: s.tier })}>
    <p className="text-sm font-semibold text-mute">{T.ui.tCan}</p><p className="mt-1 text-lg leading-relaxed">{T.tiers[s.tier].can}</p>
    <dl className="mt-4 flex gap-6 text-sm">{([[T.ui.tNotes, s.notes], [T.ui.hints, s.hints]] as const).map(([k, v]) => <div key={k}><dt className="text-mute">{k}</dt><dd className="text-lg font-semibold tabular-nums">{v}</dd></div>)}</dl>
    <div className="mt-6 grid gap-2"><button className="btn-main min-h-11" onClick={climb!.run}>{climb!.text}</button><button className="btn" onClick={() => start('tier', s.ref, s.tier)}>{T.ui.again}</button><button className="btn" onClick={() => go('tiers')}>{T.ui.tiers}</button></div>
  </Modal>;
  const passed = !s.score || s.score.total >= 60, ref = nextRef(s), next = !passed ? null : s.tier !== null ? climb : ref ? { text: T.ui.next, run: () => start(s.mode, ref) } : null, f = s.mode === 'fault' ? FAULTS.find((x) => x.id === s.ref)! : null;
  return <Modal title={s.mode === 'mission' ? T.ui.done : f ? T.ui.fixed : T.ui.graded}>
    {s.stars && <Stars n={s.stars} big />}
    {f && <p className="mt-3 leading-relaxed">{T.fault[f.id].cause}</p>}
    {s.tier === 4 && tierPassed(4, best) && <p className="mt-3 border-t border-line pt-3 leading-relaxed"><span className="block font-semibold text-ok">{fill(T.ui.tDone, { n: 4 })}</span>{T.tiers[4].can}</p>}
    {s.score ? <><p className="flex items-baseline gap-3"><span className="text-5xl font-semibold tabular-nums">{s.score.total}</span><span className="text-xl text-mute">/ 100</span><span className="ms-auto text-mute">{T.ui.grade}</span><span className="text-3xl font-semibold">{s.score.grade}</span></p>
      <dl className="mt-3 grid gap-1 text-sm">{s.score.rows.map((r) => <div key={r.k} className="flex justify-between"><dt>{r.k === 'needs' ? T.ui.needsRow : r.k === 'care' ? T.ui.care : T.ui.speed}</dt><dd className="tabular-nums" dir="ltr">{r.got} / {r.max}</dd></div>)}</dl>
      <ul className="mt-3 grid gap-1.5 border-t border-line pt-3 text-sm">{BRIEFS.find((b) => b.id === s.ref)!.needs.map((g, i) => { const ok = s.score!.met[i]; return <li key={i} className="flex gap-2"><Icon n={ok ? 'check' : 'close'} className={`mt-0.5 size-4.5 ${ok ? 'text-ok' : 'text-bad'}`} />{goalText(lang, g)}</li>; })}</ul></>
      : <dl className="mt-4 flex gap-6 text-sm">{([[T.ui.time, clock(s.seconds)], [T.ui.mistakes, s.mistakes], [T.ui.hints, s.hints]] as const).map(([k, v]) => <div key={k}><dt className="text-mute">{k}</dt><dd className="text-lg font-semibold tabular-nums">{v}</dd></div>)}</dl>}
    <div className="mt-6 grid gap-2">{next && <button className="btn-main min-h-11" onClick={next.run}>{next.text}</button>}<button className="btn" onClick={() => start(s.mode, s.ref, s.tier)}>{T.ui.again}</button><button className="btn" onClick={() => (s.tier !== null ? go('tiers') : go('list', s.mode))}>{s.tier !== null ? T.ui.tiers : T.ui.all}</button></div>
  </Modal>;
}
function Notes() {
  const T = useT(), { note, cable, lang, set, s } = useGame(), calm = !!s && !s.scoring;
  useEffect(() => { if (!note) return; const t = setTimeout(() => useGame.setState((g) => (g.note?.id === note.id ? { note: null } : {})), note.ok ? 1900 : 6500); return () => clearTimeout(t); }, [note]);
  if (note && !note.ok) return <div role="alert" key={note.id} className={`rise pointer-events-auto flex max-w-[520px] items-start gap-2.5 rounded-xl border-2 bg-card px-4 py-2.5 text-sm leading-relaxed shadow-lg ${calm ? 'border-net' : 'border-bad'}`}><Icon n={calm ? 'info' : 'warn'} className={`mt-0.5 size-5 ${calm ? 'text-net' : 'text-bad'}`} />{say(lang, T.err[note.code], named(lang, note.p))}</div>;
  if (cable) return <div role="status" className="rise pointer-events-auto flex items-center gap-3 rounded-xl bg-[#ffd95e] py-1.5 ps-4 pe-1.5 text-sm font-medium shadow-lg">{say(lang, T.ui.cableFrom, { dev: devName(lang, cable.dev), port: portName(lang, cable.port) })}<button className="btn-small" onClick={() => set({ cable: null })}>{T.ui.cancel}</button></div>;
  return note ? <div role="status" key={note.id} className="rise rounded-full bg-deep px-4 py-1.5 text-sm text-white shadow">{say(lang, T.okay[note.code], named(lang, note.p))}</div> : null;
}
function Views({ onMatrix }: { onMatrix: () => void }) {
  const T = useT(), { view, look, zoom } = useGame(), z = (d: number) => useGame.setState({ zoom: zoom + d });
  return <div className="pointer-events-auto flex flex-col items-end gap-1.5"><div className="grid overflow-hidden rounded-lg bg-card text-sm shadow">{(['room', 'rack', 'desks'] as const).map((v) => <button key={v} className={`min-h-9 px-3 font-medium ${view.v === v ? 'bg-ink text-white' : 'hover:bg-wash'}`} aria-pressed={view.v === v} onClick={() => look(v)}>{T.ui[v]}</button>)}</div>
    <button className="grid size-10 place-items-center rounded-lg bg-card shadow sm:hidden" aria-label={T.ui.matrix} onClick={onMatrix}><Icon n="grid" /></button>
    <div className="flex overflow-hidden rounded-lg bg-card shadow max-md:hidden"><button className="grid size-9 place-items-center hover:bg-wash" aria-label={T.ui.zoomIn} onClick={() => z(1)}><Icon n="plus" className="size-4" /></button><button className="grid size-9 place-items-center hover:bg-wash" aria-label={T.ui.zoomOut} onClick={() => z(-1)}><Icon n="minus" className="size-4" /></button></div></div>;
}
function Legend() {
  const T = useT();
  return <dl aria-label={T.ui.colours} className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-xs text-mute">{([['fiber', T.ui.cFiber], ['wan', T.ui.cWan], ['lan1', T.ui.cLan1], ['lan2', T.ui.cLan2], ['none', T.ui.cNone]] as const).map(([k, t]) => <div key={k} className="flex items-center gap-1.5"><dt className="h-1.5 w-5 rounded-full" style={{ background: COLOR[k] }} /><dd>{t}</dd></div>)}</dl>;
}

export default function Game() {
  const T = useT(), { s, sel, ready, tick, hintsShown } = useGame(), [matrix, setMatrix] = useState(false);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) tick(); }, 1000); return () => clearInterval(t); }, [tick]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; const g = useGame.getState(); if (g.cable) g.set({ cable: null }); else if (g.placing) g.set({ placing: null }); else if (g.shot) g.set({ shot: null, anim: null }); else g.set({ sel: null }); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  if (!s) return null;
  return <div className="game">
    <Top />
    <aside className="flex min-h-0 flex-col border-line bg-card [grid-area:panel] max-[859px]:border-t min-[860px]:border-e" key={`${sel ?? 'list'} ${goalOf(s)?.g === 'ask'} ${hintsShown}`}><div className="min-h-0 flex-1 overflow-y-auto"><Below />{sel ? <DevicePanel /> : <Equipment />}<div className="min-[860px]:hidden"><Legend /></div></div><div className="max-[859px]:hidden"><Legend /></div></aside>
    <div className="relative isolate min-h-0 min-w-0 overflow-hidden bg-[#bccfd2] [grid-area:view]">
      <div className="absolute inset-0 isolate" dir="ltr"><Scene net={s.net} /></div>
      {!ready && <div role="status" className="absolute inset-0 z-30 grid place-content-center justify-items-center gap-4 bg-[#bccfd2] text-mute"><span className="size-8 animate-spin rounded-full border-4 border-line border-t-net" />{T.ui.loading}</div>}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-2 p-2.5 sm:p-3">
        <div className="flex shrink-0 items-start justify-between gap-2"><div className="min-w-0 flex-1"><Task /></div><Views onMatrix={() => setMatrix(true)} /></div>
        <div className="flex min-h-0 flex-col items-center gap-2"><Notes />{goalOf(s)?.g !== 'find' && <Tester onMatrix={() => setMatrix(true)} />}</div>
      </div>
    </div>
    {matrix && <Matrix onClose={() => setMatrix(false)} />}
    <Done /><Intro />
  </div>;
}
