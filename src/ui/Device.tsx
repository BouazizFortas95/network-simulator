import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { Device, Ip4, Lan } from '../engine/types';
import { linkAt, linkUp, other, PORTS, portType, wifiOf } from '../engine/net';
import { addresses, addrOf } from '../engine/ping';
import { maskIp } from '../engine/ip';
import { allows } from '../engine/tiers';
import { devOf, useGame } from '../store/game';
import { devName, portName, say } from '../i18n';
import { ShowAll } from './Tiers';
import { Icon, useLanding, useT, type IconName } from './common';

const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="grid gap-1 text-sm"><span className="text-mute">{label}</span>{children}</label>;
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-line px-4 py-4"><h3 className="mb-2.5 text-[15px]">{title}</h3>{children}</section>;
export const Toggle = ({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) => <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-10 w-full items-center justify-between gap-3 text-start text-sm"><span>{label}</span><span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-ok' : 'bg-[#8e9da3]'}`}><span className={`absolute top-0.5 size-5 rounded-full bg-white transition-[inset-inline-start] ${on ? 'start-[22px]' : 'start-0.5'}`} /></span></button>;
const Ip = ({ v, on, label, name }: { v: string; on: (v: string) => void; label: string; name: string }) => <Field label={label}><input className="field addr" name={name} value={v} onChange={(e) => on(e.target.value)} inputMode="decimal" autoComplete="off" spellCheck={false} /></Field>;

function Host({ d }: { d: Device }) {
  // Before the tier that explains automatic addresses, every address is typed.
  const T = useT(), { act, s } = useGame(), can = (k: Parameters<typeof allows>[1]) => allows(s!, k), [n, setN] = useState<Ip4>(can('auto') ? d.net! : { ...d.net!, dhcp: false });
  const now = useMemo(() => (s ? addrOf(s.net, addresses(s.net), d.id) : undefined), [s?.net, d.id]);
  const save = (e: FormEvent) => { e.preventDefault(); act({ t: 'net', dev: d.id, net: { ...n, ip: n.ip.trim(), gw: n.gw.trim(), dns: n.dns.trim() } }); };
  const auto = () => { const x = { ...n, dhcp: true }; setN(x); if (!d.net!.dhcp) act({ t: 'net', dev: d.id, net: x }); };
  return <><Section title={T.ui.current}>
    {now?.ip ? <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">{([[T.ui.ip, now.ip], ...(can('mask') ? [[T.ui.mask, maskIp(now.mask)]] : []), ...(can('gw') ? [[T.ui.gw, now.gw || T.ui.none]] : []), ...(can('dns') ? [[T.ui.dns, now.dns || T.ui.none]] : [])] as [string, string][]).map(([k, v]) => <div key={k} className="col-span-2 grid grid-cols-subgrid"><dt className="text-mute">{k}</dt><dd className="text-end"><span className={/\d/.test(v) ? 'addr' : ''}>{v}</span></dd></div>)}</dl> : <p className="text-sm font-medium text-bad">{T.ui.noAddress}</p>}
  </Section>
  {can('build') && <Section title={T.ui.settings}><form onSubmit={save} className="grid gap-3">
    {can('auto') && <div className="grid grid-cols-2 rounded-lg bg-wash p-1 text-sm" role="radiogroup" aria-label={T.ui.settings}>{[true, false].map((v) => <button key={String(v)} type="button" role="radio" aria-checked={n.dhcp === v} onClick={() => (v ? auto() : setN({ ...n, dhcp: false }))} className={`min-h-9 rounded-md px-2 font-medium ${n.dhcp === v ? 'bg-card shadow-sm' : 'text-mute'}`}>{v ? T.ui.auto : T.ui.manual}</button>)}</div>}
    {!n.dhcp && <><Ip label={T.ui.ip} name="ip" v={n.ip} on={(ip) => setN({ ...n, ip })} />
      {can('mask') && <Field label={T.ui.mask}><select className="field addr" name="mask" value={n.mask} onChange={(e) => setN({ ...n, mask: Number(e.target.value) })}>{[8, 16, 24, 25, 26, 27, 28, 29, 30].map((b) => <option key={b} value={b}>{maskIp(b)} /{b}</option>)}</select></Field>}
      {can('gw') && <Ip label={T.ui.gw} name="gw" v={n.gw} on={(gw) => setN({ ...n, gw })} />}{can('dns') && <Ip label={T.ui.dns} name="dns" v={n.dns} on={(dns) => setN({ ...n, dns })} />}<button className="btn-main">{T.ui.save}</button></>}
  </form></Section>}</>;
}
function LanForm({ d, which }: { d: Device; which: 'lan1' | 'lan2' }) {
  const T = useT(), { act, s } = useGame(), full = allows(s!, 'pool'), [l, setL] = useState<Lan>(d[which]!);
  const toggle = (dhcp: boolean) => { if (act({ t: 'lan', dev: d.id, which, lan: { ...d[which]!, dhcp } })) setL({ ...l, dhcp }); };
  const num = (k: 'from' | 'to') => <input aria-label={T.ui[k]} className="field addr !w-18" type="number" min={1} max={254} value={l[k] || ''} onChange={(e) => setL({ ...l, [k]: Number(e.target.value) })} />;
  return <Section title={T.ui[which]}><form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); act({ t: 'lan', dev: d.id, which, lan: { ...l, ip: l.ip.trim() } }); }}>
    <Toggle on={d[which]!.dhcp} label={T.ui.dhcp} onChange={toggle} />
    {full ? <Ip label={T.ui.ip} name={`${which}-ip`} v={l.ip} on={(ip) => setL({ ...l, ip })} /> : <p className="flex justify-between text-sm"><span className="text-mute">{T.ui.ip}</span><span className="addr">{l.ip}</span></p>}
    {full && <div className="flex flex-wrap items-center gap-2 text-sm"><span className="w-full text-mute">{T.ui.pool}</span>{T.ui.from} {num('from')} {T.ui.to} {num('to')}<button className="btn-small ms-auto !min-h-10">{T.ui.save}</button></div>}
  </form></Section>;
}
function Wifi({ d }: { d: Device }) {
  const T = useT(), { act, s, lang } = useGame(), [ssid, setS] = useState(d.ssid ?? ''), [key, setK] = useState(d.key ?? '');
  const ap = s && wifiOf(s.net, d);
  return <Section title={T.port.air}><form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); act({ t: 'wifi', dev: d.id, ssid, key }); }}>
    {d.kind === 'laptop' && <p className={`text-sm font-medium ${ap ? 'text-ok' : 'text-mute'}`}>{ap ? say(lang, T.ui.joined, { dev: devName(lang, ap.id) }) : T.ui.notJoined}</p>}
    <Field label={T.ui.ssid}><input className="field" dir="ltr" name="ssid" value={ssid} onChange={(e) => setS(e.target.value)} autoComplete="off" spellCheck={false} /></Field>
    <Field label={T.ui.key}><input className="field addr" name="wifi-key" value={key} onChange={(e) => setK(e.target.value)} autoComplete="off" spellCheck={false} /></Field>
    <button className="btn-main">{d.kind === 'laptop' ? T.ui.join : T.ui.save}</button>
  </form></Section>;
}
function Vlans({ d }: { d: Device }) {
  const T = useT(), { act, lang } = useGame();
  return <Section title={T.ui.vlans}><div className="grid grid-cols-4 gap-2" dir="ltr">{d.vlans!.map((v, i) => <label key={i} className="grid gap-0.5 text-center text-xs text-mute">{i + 1}<select aria-label={portName(lang, `p${i + 1}`)} value={v} onChange={(e) => act({ t: 'vlan', dev: d.id, port: i + 1, v: Number(e.target.value) })} className={`min-h-9 rounded-md border bg-card text-sm font-medium ${v === 20 ? 'border-guest text-guest' : v === 0 ? 'border-ink text-ink' : 'border-[#a9b6b9] text-ink'}`}><option value={1}>1</option><option value={10}>10</option><option value={20}>20</option><option value={0}>{T.ui.trunk}</option></select></label>)}</div>
    <div className="mt-2"><Toggle on={d.stp!} label={T.ui.stp} onChange={(v) => act({ t: 'flag', dev: d.id, key: 'stp', v })} /></div></Section>;
}

function Ports({ d }: { d: Device }) {
  const T = useT(), { s, cable, port, act, lang } = useGame(), net = s!.net, build = allows(s!, 'build');
  return <Section title={T.ui.ports}><ul className="grid gap-1.5">{PORTS[d.kind].map((p) => {
    const l = linkAt(net, d.id, p.id), far = l && other(l, d.id, p.id), up = l && linkUp(net, l), mine = cable?.dev === d.id && cable.port === p.id;
    const fits = cable && !mine && !l && portType(net, cable) === p.type;
    return <li key={p.id} className="flex min-h-9 items-center gap-2.5 text-sm">
      <span className={`size-2.5 shrink-0 rounded-full ${up ? 'bg-[#1fb564]' : 'bg-[#aebabd]'}`} role="img" aria-label={up ? T.ui.linkOk : T.ui.noLight} title={up ? T.ui.linkOk : T.ui.noLight} />
      <span className="min-w-0 flex-1 leading-tight"><span className="font-medium">{portName(lang, p.id)}</span>{far ? <span className="block truncate text-xs text-mute">{devName(lang, far.dev)}{PORTS[net.devs.find((x) => x.id === far.dev)!.kind].length > 1 ? (lang === 'ar' ? '، ' : ', ') + portName(lang, far.port) : ''}</span> : null}</span>
      {!build ? null : l ? <button className="btn-small" onClick={() => act({ t: 'unlink', id: l.id })}>{T.ui.unplug}</button> : <button className={`btn-small ${fits ? '!border-net !bg-net text-white' : ''}`} onClick={() => port({ dev: d.id, port: p.id })}>{mine ? T.ui.cancel : fits ? T.ui.plugHere : T.ui.connect}</button>}
    </li>; })}</ul></Section>;
}
export function DevicePanel() {
  const T = useT(), { s, sel, set, act, lang } = useGame(), d = devOf(s, sel), top = useLanding<HTMLHeadingElement>(); if (!s || !d) return null;
  const can = (k: Parameters<typeof allows>[1]) => allows(s, k);
  // The key changes when settings change from outside ("Show me"), so the forms show the new values.
  const stamp = JSON.stringify([d.id, d.net, d.lan1, d.lan2, d.ssid, d.key, s.strict]);
  return <div className="rise">
    <div className="flex items-center gap-3 px-4 py-3"><button className="icon-btn -ms-2" aria-label={T.ui.back} onClick={() => set({ sel: null })}><Icon n="back" /></button><Icon n={d.kind as IconName} className="size-6 text-net" /><h2 ref={top} tabIndex={-1} className="min-w-0 flex-1 truncate text-lg outline-none">{devName(lang, d.id)}</h2></div>
    <Ports d={d} />
    <div key={stamp}>
      {d.kind === 'router' && <>{can('lan1') && <LanForm d={d} which="lan1" />}{can('lan2') && <LanForm d={d} which="lan2" />}{can('wan') && <Section title={T.ui.wan}><WanNow />{can('isolate') && <Toggle on={d.isolate!} label={T.ui.isolate} onChange={(v) => act({ t: 'flag', dev: d.id, key: 'isolate', v })} />}</Section>}</>}
      {d.ssid !== undefined && can('wifi') && <Wifi d={d} />}
      {d.net && <Host d={d} />}
    </div>
    {d.vlans && can('vlan') && <Vlans d={d} />}
    {d.kind !== 'isp' && can('build') && <div className="border-t border-line px-4 py-3"><Toggle on={d.on} label={T.ui.power} onChange={() => act({ t: 'power', dev: d.id })} />{s.mode !== 'fault' && <button className="mt-2 text-sm font-medium text-bad underline underline-offset-4" onClick={() => act({ t: 'remove', dev: d.id })}>{T.ui.remove}</button>}</div>}
    <ShowAll />
  </div>;
}
function WanNow() {
  const T = useT(), s = useGame((g) => g.s)!, ip = useMemo(() => addresses(s.net).get('router1:wan')?.ip, [s.net]);
  return <p className="mb-1 flex justify-between text-sm"><span className="text-mute">{T.ui.ip}</span>{ip ? <span className="addr">{ip}</span> : <span className="font-medium text-bad">{T.ui.noAddress}</span>}</p>;
}
