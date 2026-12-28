import { foundKinds, goalOf, useGame } from '../store/game';
import { FAULTS } from '../engine/content';
import { finishedTiers, isGuided, newKinds, QUESTIONS, rungs, TIER_CARDS, TIER_PLAY, TIERS, type Play, type Tier } from '../engine/tiers';
import { devName, fill, say } from '../i18n';
import { Icon, LangSwitch, Modal, Stars, useT, type IconName } from './common';

const DEVICES: IconName[] = ['switch', 'router', 'ont', 'ap'];

/** The introduction card. During a job it waits until the result of a test was read or the next step has begun. */
export function Intro() {
  const T = useT(), { intro, closeCard, shot, anim, placing, sel, s } = useGame(), id = intro[0];
  if (!id || s?.status === 'done' || ((shot || anim) && !placing && !sel)) return null;
  const card = T.cards[id];
  return <Modal key={id} title={card[0]} onClose={closeCard}>
    <div className="flex items-start gap-4">{DEVICES.includes(id as IconName) && <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-wash text-net max-sm:hidden"><Icon n={id as IconName} className="size-10" /></span>}
      <dl className="grid gap-3 leading-relaxed">{[T.ui.cardWhat, T.ui.cardWhere, T.ui.cardTrap].map((h, i) => <div key={h}><dt className={`text-sm font-semibold ${i === 2 ? 'text-guest' : 'text-mute'}`}>{h}</dt><dd>{card[i + 1]}</dd></div>)}</dl></div>
    <button className="btn-main mt-5 min-h-11 w-full" onClick={closeCard}>{T.ui.gotIt}</button>
  </Modal>;
}

/** The question of a guided step. Wrong answers explain themselves, and the right one waits for "Continue". */
export function Question({ q }: { q: string }) {
  const T = useT(), { tried, answer, goOn } = useGame(), { options, right } = QUESTIONS[q], solved = tried.includes(right), last = tried.at(-1);
  return <div className="mt-2.5">
    <div className="grid gap-1.5">{options.map((o) => { const used = tried.includes(o), good = used && o === right; return <button key={o} disabled={used || solved} onClick={() => answer(o)} className={`flex min-h-10 items-center gap-2.5 rounded-lg border px-3 py-1.5 text-start text-sm font-medium transition-colors disabled:opacity-100! ${good ? 'border-ok bg-[#e4f5ea] text-ok' : used ? 'border-line bg-wash text-mute' : solved ? 'border-line text-mute' : 'border-[#a9b6b9] hover:border-net hover:bg-wash'}`}><span className="flex-1">{T.ask[q].options[o][0]}</span>{used && <Icon n={good ? 'check' : 'close'} className="size-4.5" />}</button>; })}</div>
    <div role="status">{last && <p key={last} className="rise mt-2.5 text-sm leading-relaxed">{T.ask[q].options[last][1]}</p>}</div>
    {solved && <button autoFocus className="btn-main rise mt-2.5 w-full sm:w-auto sm:px-8!" onClick={goOn}>{T.ui.goOn}</button>}
  </div>;
}

/** While a device is searched, the panel lists the places and not the names. It also works without a mouse. */
export function Places() {
  const T = useT(), { s, found, lang } = useGame(); if (!s || goalOf(s)?.g !== 'find') return null;
  const known = foundKinds(s);
  return <section className="px-4 py-4"><h2 className="mb-1 text-[15px]">{T.ui.places}</h2><p className="mb-3 text-sm leading-relaxed text-mute">{T.ui.placesText}</p>
    <ul className="grid gap-1.5">{Object.keys(T.spot).flatMap((k) => s.net.devs.filter((d) => d.spot === k)).map((d) => { const k = known.includes(d.kind); return <li key={d.id}><button className="btn w-full !justify-start text-start" onClick={() => found(d.id)}><span className="min-w-0 flex-1">{T.spot[d.spot]}</span>{k && <span className="flex items-center gap-1.5 text-xs text-ok"><Icon n="check" className="size-4" />{devName(lang, d.id)}</span>}</button></li>; })}</ul></section>;
}

/** The four tests of the clinic. Every rung sends a real ping from the customer's computer. */
export function Rungs() {
  const T = useT(), { s, send, anim, shot, lang } = useGame(); if (!s || s.mode !== 'fault' || !s.guide) return null;
  const f = FAULTS.find((x) => x.id === s.ref)!, list = rungs(f, s.log), at = list.findIndex((r) => r.state !== 'ok');
  const tip = at < 0 ? '' : list[at].state === 'bad' ? T.rung[list[at].id][1] : list.some((r) => r.state === 'bad') ? T.ui.rungLow : T.ui.rungsText;
  return <div><h3 className="text-sm">{T.ui.rungs}</h3>
    <ol className="mt-1.5 grid grid-cols-4 gap-1.5">{list.map((r, i) => <li key={r.id}><button disabled={!!anim && !shot} onClick={() => send(f.from, r.to)} title={devName(lang, r.to)}
      aria-label={`${i + 1}. ${T.rung[r.id][0]}, ${devName(lang, r.to)}: ${r.state === 'ok' ? T.ui.rungOk : r.state === 'bad' ? T.ui.rungBad : T.ui.rungOpen}`}
      className={`flex min-h-10 w-full items-center justify-center gap-1 rounded-lg border px-1 text-[13px] font-medium transition-colors max-sm:gap-0.5 max-sm:px-0 max-sm:text-xs ${r.state === 'ok' ? 'border-ok bg-[#e4f5ea] text-ok' : r.state === 'bad' ? 'border-bad bg-[#fbe9e9] text-bad' : 'border-[#a9b6b9] hover:border-net hover:bg-wash'}`}>{r.state === 'open' ? <span className="text-mute tabular-nums" aria-hidden>{i + 1}</span> : <Icon n={r.state === 'ok' ? 'check' : 'close'} className="size-3.5" />}{T.rung[r.id][0]}</button></li>)}</ol>
    <p role="status" className="mt-2 text-sm leading-relaxed text-mute">{tip}</p></div>;
}

/** On narrow screens the question, the hints and the test ladder sit below the room, so the room and the test result stay in view. */
export function Below() {
  const T = useT(), { s, hintsShown } = useGame(), goal = goalOf(s), box = 'border-b border-line px-4 py-4 min-[860px]:hidden'; if (!s) return null;
  if (goal?.g === 'ask') return <section className={box}><p className="text-sm leading-relaxed text-mute">{T.tiers[Number(s.ref)].why[s.step]}</p><Question q={goal.q} /></section>;
  if (s.mode !== 'fault' || s.status === 'done' || (!s.guide && !hintsShown)) return null;
  return <section className={`${box} grid gap-3`}>{T.fault[s.ref].hints.slice(0, hintsShown).map((h) => <p key={h} className="text-sm leading-relaxed">{h}</p>)}<Rungs /></section>;
}

/** Shows what a tier hides. The rules of the tier stay the same. */
export function ShowAll() {
  const T = useT(), { s, showAll } = useGame();
  return s?.strict && s.tier ? <div className="border-t border-line px-4 py-1.5"><button className="min-h-10 text-start text-sm font-medium text-net underline underline-offset-4" onClick={showAll}>{T.ui.tFull}</button></div> : null;
}

/** The ladder. Nothing is locked: progress only decides which rung is suggested. */
export default function Tiers() {
  const T = useT(), { tier, tiersDone, best, go, set, start } = useGame(), done = finishedTiers(tiersDone, best), next = TIERS.find((t) => !done.includes(t));
  return <main className="mx-auto min-h-dvh max-w-3xl px-5 py-5 sm:px-8">
    <div className="flex justify-between"><button className="btn -ms-1" onClick={() => go('home')}><Icon n="back" className="size-4.5" />{T.ui.home}</button><LangSwitch /></div>
    <h1 className="mt-7 text-4xl font-semibold">{T.ui.tiers}</h1>
    <p className="mt-2 max-w-2xl leading-relaxed text-mute">{T.ui.tiersHint}</p><p className="mt-1.5 max-w-2xl leading-relaxed">{T.ui.tiersFree}</p>
    <div className="mt-4 mb-7 flex flex-wrap items-center gap-x-5 gap-y-2"><button className="btn" onClick={() => start('lab')}>{T.ui.tFullLab}</button><span className="text-sm text-mute">{fill(T.ui.tCount, { n: done.length, of: TIERS.length })}</span></div>
    <ol>{TIERS.map((t) => { const open = t === tier, ok = done.includes(t); return <li key={t} className="relative ps-13 pb-3 sm:ps-15">
      {/* The rail that joins the rungs */}
      {t < 5 && <span aria-hidden className={`absolute start-[18px] top-10 bottom-0 w-1 ${ok ? 'bg-ok' : 'bg-line'}`} />}
      <span aria-hidden className={`absolute start-0 top-2.5 grid size-10 place-items-center rounded-full border-2 bg-paper text-lg font-semibold tabular-nums ${ok ? 'border-ok text-ok' : t === next ? 'border-net text-net' : 'border-line text-mute'}`}>{t}</span>
      <section className="rounded-xl border border-line bg-card">
        <h2><button aria-expanded={open} onClick={() => set({ tier: t })} className="flex min-h-15 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-start hover:bg-wash">
          <span className="min-w-0 flex-1"><span className="sr-only">{fill(T.ui.tierN, { n: t })}. </span><span className="block text-lg leading-snug font-semibold">{T.tiers[t].name}</span><span className="block text-sm font-normal text-mute">{T.tiers[t].who}</span></span>
          <span className={`shrink-0 text-end text-sm font-medium max-sm:max-w-22 ${ok ? 'text-ok' : t === next ? 'text-net' : 'text-mute'}`}>{ok ? <><Icon n="check" className="inline size-5" /><span className="sr-only">{fill(T.ui.tDone, { n: t })}</span></> : t === next ? T.ui.tNextUp : t === 0 || done.includes((t - 1) as Tier) ? '' : fill(T.ui.tAfter, { n: t - 1 })}</span>
          <Icon n="down" className={`size-4.5 shrink-0 text-mute transition-transform ${open ? 'rotate-180' : ''}`} />
        </button></h2>
        {open && <Details t={t} />}
      </section></li>; })}</ol>
    <Intro />
  </main>;
}

function Details({ t }: { t: Tier }) {
  const T = useT(), { start, best, openCard, lang } = useGame(), D = T.tiers[t], devs = newKinds(t);
  const head = 'text-sm font-semibold text-mute', groups = [...new Set(TIER_PLAY[t].map((p) => p.mode))];
  const label = (p: Play) => (p.mode === 'mission' ? T.mission[p.ref] : p.mode === 'fault' ? { name: T.fault[p.ref].name, text: say(lang, T.fault[p.ref].say) } : T.exam[p.ref]);
  return <div className="grid gap-5 border-t border-line px-4 pt-4 pb-5">
    <dl className="grid gap-x-8 gap-y-4 leading-relaxed sm:grid-cols-2">{[[T.ui.tGoal, D.goal], [T.ui.tSimple, D.simple]].map(([h, x]) => <div key={h}><dt className={head}>{h}</dt><dd>{x}</dd></div>)}</dl>
    {devs.length > 0 && <div><h3 className={head}>{T.ui.tDevs}</h3><ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1.5">{devs.map((k) => <li key={k} className="flex items-center gap-2 text-sm"><Icon n={k as IconName} className="size-6 text-net" />{T.kind[k]}</li>)}</ul></div>}
    <div><h3 className={head}>{T.ui.tCards}</h3><ul className="mt-1.5 flex flex-wrap gap-2">{TIER_CARDS[t].map((c) => <li key={c}><button className="btn" onClick={() => openCard(c)}><Icon n="info" className="size-4 text-net" />{T.cards[c][0]}</button></li>)}</ul></div>
    {isGuided(t) ? <div><p className="mb-3 text-sm leading-relaxed text-mute">{T.ui.tCalm}</p><button className="btn-main min-h-11 w-full sm:w-auto sm:px-10!" onClick={() => start('tier', String(t), t)}>{T.ui.tStart}</button></div>
      : groups.map((m) => <div key={m}><h3 className="text-base">{m === 'mission' ? T.ui.missions : m === 'fault' ? T.ui.faults : T.ui.exam}</h3>
        <ul className="mt-1 divide-y divide-line">{TIER_PLAY[t].filter((p) => p.mode === m).map((p) => { const x = label(p), b = best[`${p.mode}:${p.ref}`]; return <li key={p.ref}><button className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-4 rounded-lg px-2 py-3 text-start hover:bg-wash" onClick={() => start(p.mode, p.ref, t)}><span className="min-w-0 flex-1"><span className="block font-semibold">{x.name}</span><span className="block text-sm leading-relaxed text-mute">{x.text}</span></span><span className="shrink-0 text-sm text-mute">{m === 'exam' ? (b === undefined ? '' : fill(T.ui.best, { n: b })) : <Stars n={b ?? 0} />}</span></button></li>; })}</ul></div>)}
  </div>;
}
