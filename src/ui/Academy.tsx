import { useState } from 'react';
import { useGame } from '../store/game';
import { broadcast, maskIp, network, sameNet, toNum } from '../engine/ip';
import { say } from '../i18n';
import { Icon, LangSwitch, useT } from './common';

/** The general subjects. The other cards belong to one step of the ladder. */
const TOPICS = ['ip', 'mask', 'gateway', 'dhcp', 'dns', 'switch', 'router', 'nat', 'ap', 'vlan', 'loop', 'ping'];

/** The 32 bits of an address, coloured by the mask. */
function Bits({ ip, mask }: { ip: string; mask: number }) {
  const n = toNum(ip); if (n === null) return null;
  const bits = n.toString(2).padStart(32, '0');
  return <div className="flex gap-1 text-[11px] tabular-nums sm:gap-2 sm:text-sm" dir="ltr" aria-hidden>{[0, 8, 16, 24].map((o) => <span key={o} className="flex flex-1">{[...bits.slice(o, o + 8)].map((b, i) => <span key={i} className={`grid h-7 flex-1 place-items-center ${o + i < mask ? 'bg-net text-white' : 'bg-[#ffe9d8] text-guest'}`}>{b}</span>)}</span>)}</div>;
}
function Explorer() {
  const T = useT(), lang = useGame((s) => s.lang), [a, setA] = useState('192.168.1.10'), [b, setB] = useState('192.168.1.200'), [m, setM] = useState(24);
  const bad = toNum(a) === null || toNum(b) === null, same = !bad && sameNet(a, b, m);
  const input = (label: string, v: string, on: (x: string) => void) => <div><label className="grid gap-1 text-sm"><span className="text-mute">{label}</span><input className="field addr max-w-60 !text-base" value={v} onChange={(e) => on(e.target.value)} inputMode="decimal" spellCheck={false} aria-invalid={toNum(v) === null} /></label><div className="mt-2 min-h-7"><Bits ip={v} mask={m} /></div></div>;
  return <section className="mt-7 rounded-2xl border border-line bg-card p-5 sm:p-7"><h2 className="text-2xl">{T.ui.address}</h2><p className="mt-1.5 max-w-2xl leading-relaxed text-mute">{T.ui.addressText}</p>
    <div className="mt-5 grid gap-5">{input(T.ui.first, a, setA)}{input(T.ui.second, b, setB)}</div>
    <label className="mt-5 grid gap-2 text-sm"><span className="flex justify-between"><span className="text-mute">{T.ui.mask}</span><span className="addr !text-base">{maskIp(m)} /{m}</span></span><input type="range" dir="ltr" min={8} max={30} value={m} onChange={(e) => setM(Number(e.target.value))} className="h-8 w-full accent-net" /></label>
    <p className="mt-2 flex flex-wrap gap-x-5 text-sm text-mute"><span className="flex items-center gap-2"><span className="size-3.5 bg-net" />{T.ui.netPart}</span><span className="flex items-center gap-2"><span className="size-3.5 border border-guest/40 bg-[#ffe9d8]" />{T.ui.hostPart}</span></p>
    <p role="status" className={`mt-4 text-lg font-semibold ${bad ? 'text-bad' : same ? 'text-ok' : 'text-guest'}`}>{bad ? T.ui.invalid : same ? T.ui.same : T.ui.diff}</p>
    {!bad && <p className="mt-1 text-sm text-mute">{say(lang, T.ui.size, { n: (2 ** (32 - m) - 2).toLocaleString('en'), net: network(a, m)!, bc: broadcast(a, m)! })}</p>}
  </section>;
}
export default function Academy() {
  const T = useT(), go = useGame((s) => s.go);
  return <main className="mx-auto min-h-dvh max-w-4xl px-5 py-5 sm:px-8"><div className="flex justify-between"><button className="btn -ms-1" onClick={() => go('home')}><Icon n="back" className="size-4.5" />{T.ui.home}</button><LangSwitch /></div>
    <h1 className="mt-7 text-4xl font-semibold">{T.ui.academy}</h1><Explorer />
    <dl className="mt-8 grid gap-x-10 md:grid-cols-2">{TOPICS.map((id) => T.cards[id]).map(([name, what, where, trap]) => <div key={name} className="border-t border-line py-5"><dt className="text-lg font-semibold">{name}</dt><dd className="mt-1 leading-relaxed">{what} {where}</dd><dd className="mt-2 flex gap-2 text-sm leading-relaxed text-mute"><Icon n="warn" className="mt-0.5 size-4.5 text-guest" />{trap}</dd></div>)}</dl>
  </main>;
}
