import { lazy, Suspense, useMemo, useState } from 'react';
import { useGame, type Mode } from '../store/game';
import { BRIEFS, FAULTS, MISSIONS, office } from '../engine/content';
import { finishedTiers, TIERS } from '../engine/tiers';
import { clock, Icon, LangSwitch, Modal, SoundSwitch, Stars, useT } from './common';

const Scene = lazy(() => document.fonts.load('600 24px "Readex Pro Variable"').catch(() => undefined).then(() => import('../scene/Scene')));

export function Home() {
  const T = useT(), { go, start, best, tiersDone, reset, ready } = useGame(), [ask, setAsk] = useState(false), rungs = finishedTiers(tiersDone, best).length;
  const net = useMemo(office, []);
  const count = (m: Mode) => Object.keys(best).filter((k) => k.startsWith(m + ':')).length;
  const rows: { name: string; text: string; note: string; run: () => void }[] = [
    { name: T.ui.tiers, text: T.ui.tiersText, note: rungs ? `${rungs} / ${TIERS.length}` : '', run: () => go('tiers') },
    { name: T.ui.faults, text: T.ui.faultsText, note: count('fault') ? `${count('fault')} / ${FAULTS.length}` : '', run: () => go('list', 'fault') },
    { name: T.ui.exam, text: T.ui.examText, note: count('exam') ? `${count('exam')} / ${BRIEFS.length}` : '', run: () => go('list', 'exam') },
    { name: T.ui.lab, text: T.ui.labText, note: '', run: () => start('lab') },
    { name: T.ui.academy, text: T.ui.academyText, note: '', run: () => go('academy') },
  ];
  return <main className="grid min-h-dvh grid-rows-[38dvh_auto] lg:h-dvh lg:grid-cols-[minmax(400px,470px)_1fr] lg:grid-rows-1">
    <div className="order-2 flex flex-col px-6 py-5 sm:px-9 lg:order-1 lg:overflow-y-auto">
      <div className="flex items-center justify-between"><LangSwitch /><SoundSwitch /></div>
      <div className="my-auto py-6">
        <h1 className="text-[2.700rem] leading-[1.080] font-semibold tracking-tight rtl:tracking-normal">{T.ui.title}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-mute">{T.ui.subtitle}</p>
        <button className="mt-6 flex w-full items-center gap-4 rounded-xl bg-net px-5 py-4 text-start text-white transition-colors hover:bg-[#0f4f9e]" onClick={() => go('list', 'mission')}>
          <span className="flex-1"><span className="block text-lg font-semibold">{T.ui.missions}</span><span className="block text-sm text-white/85">{T.ui.missionsText}</span></span>
          {count('mission') > 0 && <span className="text-sm tabular-nums">{count('mission')} / {MISSIONS.length}</span>}<Icon n="arrow" />
        </button>
        <ul className="mt-2 divide-y divide-line">{rows.map((r) => <li key={r.name}><button className="flex w-full items-center gap-4 rounded-lg px-5 py-3.5 text-start transition-colors hover:bg-wash" onClick={r.run}><span className="flex-1"><span className="block font-semibold">{r.name}</span><span className="block text-sm text-mute">{r.text}</span></span><span className="text-sm text-mute tabular-nums">{r.note}</span><Icon n="arrow" className="size-4.5 text-mute" /></button></li>)}</ul>
      </div>
      {(Object.keys(best).length > 0 || tiersDone.length > 0) && <button className="self-start text-sm text-mute underline underline-offset-4 hover:text-ink" onClick={() => setAsk(true)}>{T.ui.reset}</button>}
    </div>
    <div className="relative isolate order-1 min-h-0 bg-[#bccfd2] lg:order-2" aria-hidden dir="ltr"><Suspense fallback={null}><div className="absolute inset-0"><Scene net={net} demo /></div></Suspense>{!ready && <span className="absolute inset-0 m-auto size-8 animate-spin rounded-full border-4 border-white/60 border-t-net" />}</div>
    {ask && <Modal title={T.ui.reset} onClose={() => setAsk(false)}><p className="text-mute">{T.ui.resetAsk}</p><div className="mt-5 flex justify-end gap-2"><button className="btn" onClick={() => setAsk(false)}>{T.ui.cancel}</button><button className="btn-main !bg-bad" onClick={() => { reset(); setAsk(false); }}>{T.ui.erase}</button></div></Modal>}
  </main>;
}

export function List() {
  const T = useT(), { list, go, start, best } = useGame();
  const items = list === 'mission' ? MISSIONS.map((m) => ({ id: m.id, ...T.mission[m.id], par: m.par, hard: 0 })) : list === 'fault' ? FAULTS.map((f) => ({ id: f.id, name: T.fault[f.id].name, text: T.fault[f.id].say, par: 0, hard: f.stars })) : BRIEFS.map((b) => ({ id: b.id, ...T.exam[b.id], par: b.par, hard: 0 }));
  const title = list === 'mission' ? T.ui.missions : list === 'fault' ? T.ui.faults : T.ui.exam;
  return <main className="mx-auto min-h-dvh max-w-3xl px-5 py-5 sm:px-8">
    <button className="btn -ms-1" onClick={() => go('home')}><Icon n="back" className="size-4.5" />{T.ui.home}</button>
    <h1 className="mt-7 text-4xl font-semibold">{title}</h1>
    <ol className="mt-5 divide-y divide-line border-y border-line">{items.map((x, i) => { const b = best[`${list}:${x.id}`]; return <li key={x.id}>
      <button className="flex w-full items-center gap-4 px-2 py-4 text-start transition-colors hover:bg-wash sm:gap-5" onClick={() => start(list, x.id)}>
        {list === 'mission' && <span className="w-7 text-center text-xl font-semibold text-mute tabular-nums">{i + 1}</span>}
        <span className="min-w-0 flex-1"><span className="block text-[17px] font-semibold">{x.name}</span><span className="block text-sm leading-relaxed text-mute">{x.text}</span></span>
        <span className="shrink-0 text-end text-sm text-mute">{list === 'exam' ? (b !== undefined ? T.ui.best.replace('{n}', String(b)) : T.ui.par.replace('{t}', clock(x.par))) : <Stars n={b ?? 0} />}</span>
      </button></li>; })}</ol>
  </main>;
}
