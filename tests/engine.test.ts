import { describe, expect, it } from 'vitest';
import { apply, dev, emptyNet, flood, looping, make } from '../src/engine/net';
import { addresses, addrOf, ping, targetIp } from '../src/engine/ping';
import { advance, logKey, met, reach, solve, type Goal, type Log } from '../src/engine/goals';
import { BRIEFS, FAULTS, MISSIONS, office } from '../src/engine/content';
import { broadcast, isHost, maskIp, network, sameNet, toNum } from '../src/engine/ip';
import { examScore, stars } from '../src/engine/score';
import type { Action, Net } from '../src/engine/types';

const run = (n: Net, ...a: Action[]) => a.reduce((x, y) => { const r = apply(x, y); expect(r.ok, `${JSON.stringify(y)} ${r.code}`).toBe(true); return r.net; }, n);
const code = (n: Net, from: string, to: string) => ping(n, from, targetIp(n, to)).code;

describe('ip arithmetic', () => {
  it('masks', () => {
    expect(maskIp(26)).toBe('255.255.255.192'); expect(maskIp(0)).toBe('0.0.0.0'); expect(maskIp(32)).toBe('255.255.255.255');
    expect(network('192.168.1.77', 26)).toBe('192.168.1.64'); expect(broadcast('192.168.1.77', 26)).toBe('192.168.1.127');
    expect(sameNet('192.168.1.10', '192.168.1.200', 24)).toBe(true); expect(sameNet('192.168.1.10', '192.168.1.200', 25)).toBe(false);
  });
  it('rejects text that is not a host address', () => {
    for (const x of ['', 'abc', '1.2.3', '1.2.3.256', '1.2.3.4.5']) expect(toNum(x)).toBeNull();
    expect(isHost('192.168.1.0', 24)).toBe(false); expect(isHost('192.168.1.255', 24)).toBe(false); expect(isHost('127.0.0.1', 24)).toBe(false); expect(isHost('192.168.1.1', 24)).toBe(true);
  });
});

describe('missions', () => {
  for (const m of MISSIONS) it(m.id, () => {
    let net = m.start(); const log: Log = [];
    m.steps.forEach((s, i) => {
      if (s.g === 'ping') { const r = ping(net, s.from, targetIp(net, s.to)); expect(r.ok, `${m.id} step ${i}: ${r.code}`).toBe(s.ok); log.push(logKey(s.from, s.to, r.ok)); }
      else { expect(met(net, s, log), `${m.id} step ${i} is already done`).toBe(false); expect(solve(net, s).length).toBeGreaterThan(0); net = reach(net, [s]); }
      expect(met(net, s, log), `${m.id} step ${i}`).toBe(true);
    });
  });
});

describe('mission steps', () => {
  // Runs the test of the current step until nothing moves any more, as a player would.
  const play = (net: Net, steps: Goal[], step = 0) => {
    let log: Log = [];
    for (let i = 0; i < 40; i++) {
      const g = steps[step]; if (g?.g === 'ping') log = [...log, logKey(g.from, g.to, ping(net, g.from, targetIp(net, g.to)).ok)];
      const r = advance(net, steps, step, log); if (r.step === step && g?.g !== 'ping') break; ({ step, log } = r);
    }
    return step;
  };
  for (const m of MISSIONS) it(`${m.id}: can be finished after building everything first`, () => {
    const built = reach(m.start(), m.steps.filter((g) => g.g !== 'ping'));
    expect(play(built, m.steps)).toBe(m.steps.length);
  });
  it('does not accept a wrong result that no later step expects', () => {
    const m = MISSIONS.find((x) => x.id === 'subnet')!; // PC 1 cannot reach PC 3 yet, so the last test must not count.
    expect(advance(m.start(), m.steps, 3, [logKey('pc1', 'pc3', false)]).step).not.toBe(4);
  });
  it('goes back when an earlier step is undone', () => {
    const m = MISSIONS.find((x) => x.id === 'cable')!, net = reach(m.start(), m.steps.slice(0, 3));
    expect(advance(net, m.steps, 0, []).step).toBe(3);
    expect(advance(run(net, { t: 'unlink', id: net.links[0].id }), m.steps, 3, []).step).toBe(1);
  });
  it('has no answer when every desk is taken', () => {
    let n = emptyNet(); for (const spot of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6']) n = run(n, { t: 'place', kind: 'pc', spot });
    expect(solve(n, { g: 'has', kind: 'printer' })).toEqual([]);
  });
});

describe('faults', () => {
  it('the office is healthy', () => { const n = office(); for (const f of FAULTS) { expect(code(n, f.from, f.to), f.id).toBe('ok'); expect(f.need.every((g) => met(n, g)), f.id).toBe(true); } });
  const symptom: Record<string, string> = { badCable: 'noLink', powerOff: 'noLink', gateway: 'noGwAnswer', dnsWrong: 'dnsFail', dhcpOff: 'noLease', wifiKey: 'noWifi', duplicate: 'dup', wanPort: 'dnsFail', vlanWrong: 'noHost', loop: 'loop' };
  for (const f of FAULTS) it(f.id, () => { const n = f.make(office()); expect(code(n, f.from, f.to)).toBe(symptom[f.id]); expect(f.need.every((g) => met(n, g))).toBe(false); });
  it('can be repaired', () => {
    const start = (id: string) => FAULTS.find((f) => f.id === id)!.make(office());
    const ok = (id: string, n: Net) => expect(FAULTS.find((f) => f.id === id)!.need.every((g) => met(n, g)), id).toBe(true);
    const cable = (n: Net, d: string) => n.links.find((l) => l.a.dev === d || l.b.dev === d)!;
    let n = start('badCable'), l = cable(n, 'pc2'); ok('badCable', run(n, { t: 'unlink', id: l.id }, { t: 'link', a: l.a, b: l.b }));
    ok('powerOff', run(start('powerOff'), { t: 'power', dev: 'switch2' }));
    for (const [id, d] of [['gateway', 'pc1'], ['dnsWrong', 'pc3']]) { n = start(id); ok(id, run(n, { t: 'net', dev: d, net: { ...dev(n, d)!.net!, dhcp: true } })); }
    n = start('dhcpOff'); ok('dhcpOff', run(n, { t: 'lan', dev: 'router1', which: 'lan1', lan: { ...dev(n, 'router1')!.lan1!, dhcp: true } }));
    ok('wifiKey', run(start('wifiKey'), { t: 'wifi', dev: 'laptop1', ssid: 'Office', key: 'blue-cable-7' }));
    n = start('duplicate'); ok('duplicate', run(n, { t: 'net', dev: 'printer1', net: { ...dev(n, 'printer1')!.net!, ip: '192.168.1.20' } }));
    n = start('wanPort'); l = cable(n, 'router1'); l = n.links.find((x) => x.a.dev === 'ont1' && x.a.port === 'lan')!; ok('wanPort', run(n, { t: 'unlink', id: l.id }, { t: 'link', a: l.a, b: { dev: 'router1', port: 'wan' } }));
    n = start('vlanWrong'); ok('vlanWrong', run(n, { t: 'vlan', dev: 'switch2', port: dev(n, 'switch2')!.vlans!.indexOf(20) + 1, v: 1 }));
    ok('loop', run(start('loop'), { t: 'flag', dev: 'switch2', key: 'stp', v: true }));
  });
});

describe('simulation details', () => {
  it('two switches joined twice loop, unless one is protected or the cables carry different VLANs', () => {
    let n = run(emptyNet(), { t: 'place', kind: 'switch', spot: 'R1' }, { t: 'place', kind: 'switch', spot: 'R2' }, { t: 'link', a: { dev: 'switch1', port: 'p1' }, b: { dev: 'switch2', port: 'p1' } });
    expect(looping(n).size).toBe(0);
    n = run(n, { t: 'link', a: { dev: 'switch1', port: 'p2' }, b: { dev: 'switch2', port: 'p2' } }); expect(looping(n).size).toBe(2);
    expect(looping(run(n, { t: 'flag', dev: 'switch1', key: 'stp', v: true })).size).toBe(0);
    expect(looping(run(n, { t: 'vlan', dev: 'switch1', port: 2, v: 20 }, { t: 'vlan', dev: 'switch2', port: 2, v: 20 })).size).toBe(0);
  });
  it('a trunk carries every VLAN between two switches and keeps them apart', () => {
    const place = (kind: 'pc' | 'switch', spot: string): Action => ({ t: 'place', kind, spot });
    const link = (a: string, p: string, b: string, q: string): Action => ({ t: 'link', a: { dev: a, port: p }, b: { dev: b, port: q } });
    const n = run(emptyNet(), place('switch', 'R1'), place('switch', 'R2'), place('pc', 'D1'), place('pc', 'D2'), place('pc', 'D3'), link('switch1', 'p1', 'switch2', 'p1'), link('pc1', 'lan', 'switch1', 'p2'), link('pc2', 'lan', 'switch2', 'p2'), link('pc3', 'lan', 'switch2', 'p3'),
      { t: 'vlan', dev: 'switch1', port: 1, v: 0 }, { t: 'vlan', dev: 'switch2', port: 1, v: 0 }, { t: 'vlan', dev: 'switch1', port: 2, v: 20 }, { t: 'vlan', dev: 'switch2', port: 2, v: 20 });
    expect([...flood(n, { dev: 'pc1', port: 'lan' }).ends.keys()]).toEqual(['pc2:lan']);
    expect(flood(run(n, { t: 'vlan', dev: 'switch2', port: 1, v: 1 }), { dev: 'pc1', port: 'lan' }).ends.size).toBe(0);
  });
  it('leases are unique and stop at the end of the pool', () => {
    let n = office(); const A = addresses(n), all = ['pc1', 'pc2', 'pc3', 'laptop1'].map((d) => addrOf(n, A, d)!.ip); expect(new Set(all).size).toBe(4);
    n = run(n, { t: 'lan', dev: 'router1', which: 'lan1', lan: { ip: '192.168.1.1', dhcp: true, from: 100, to: 101 } });
    const B = addresses(n); expect(['pc1', 'pc2', 'pc3', 'laptop1'].filter((d) => addrOf(n, B, d)!.ip).length).toBe(2);
  });
  it('a server that has no gateway cannot answer another network', () => {
    let n = MISSIONS.find((m) => m.id === 'guests')!.start(); n = reach(n, MISSIONS.find((m) => m.id === 'guests')!.steps.slice(0, 4));
    n = run(n, { t: 'net', dev: 'printer1', net: { dhcp: false, ip: '192.168.1.20', mask: 24, gw: '', dns: '' } });
    expect(code(n, 'pc3', 'printer1')).toBe('noReturn');
  });
  it('the path of a ping is connected hop to hop', () => {
    const n = office(), r = ping(n, 'laptop1', 'example.com'); expect(r.ok).toBe(true);
    expect(r.path[0].from.dev).toBe('laptop1'); expect(r.path.at(-1)!.to.dev).toBe('isp1'); expect(r.back[0].from.dev).toBe('isp1'); expect(r.back.at(-1)!.to.dev).toBe('laptop1');
    r.path.slice(1).forEach((h, i) => expect(h.from.dev).toBe(r.path[i].to.dev));
  });
  it('a working cable is preferred to Wi-Fi', () => { const n = run(office(), { t: 'link', a: { dev: 'laptop1', port: 'lan' }, b: { dev: 'switch1', port: 'p3' } }); expect(ping(n, 'laptop1', 'example.com').path[0].from.port).toBe('lan'); });
  it('a computer plugged straight into the ONT gets a public address and cannot see private ones', () => {
    const n = run(emptyNet(), { t: 'place', kind: 'ont', spot: 'ont' }, { t: 'place', kind: 'pc', spot: 'D1' }, { t: 'link', a: { dev: 'isp1', port: 'fiber' }, b: { dev: 'ont1', port: 'fiber' } }, { t: 'link', a: { dev: 'ont1', port: 'lan' }, b: { dev: 'pc1', port: 'lan' } });
    expect(ping(n, 'pc1', 'example.com').ok).toBe(true); expect(ping(n, 'pc1', '192.168.1.5').code).toBe('noRoute');
  });
});

describe('impossible changes leave the network untouched', () => {
  const n = office();
  const bad: [Action, string][] = [
    [{ t: 'place', kind: 'pc', spot: 'R1' }, 'spotKind'], [{ t: 'place', kind: 'pc', spot: 'D1' }, 'spotBusy'], [{ t: 'place', kind: 'ont', spot: 'ont' }, 'spotBusy'],
    [{ t: 'link', a: { dev: 'pc1', port: 'lan' }, b: { dev: 'switch1', port: 'p8' } }, 'portBusy'], [{ t: 'link', a: { dev: 'isp1', port: 'fiber' }, b: { dev: 'switch1', port: 'p8' } }, 'portType'], [{ t: 'link', a: { dev: 'router1', port: 'lan2' }, b: { dev: 'router1', port: 'lan1' } }, 'sameDev'], [{ t: 'link', a: { dev: 'switch1', port: 'p8' }, b: { dev: 'switch1', port: 'p8' } }, 'samePort'],
    [{ t: 'net', dev: 'pc1', net: { dhcp: false, ip: '192.168.1.255', mask: 24, gw: '', dns: '' } }, 'badIp'], [{ t: 'net', dev: 'pc1', net: { dhcp: false, ip: '192.168.1.5', mask: 24, gw: '10.0.0.1', dns: '' } }, 'gwOutside'], [{ t: 'net', dev: 'pc1', net: { dhcp: false, ip: '192.168.1.5', mask: 24, gw: '192.168.1.5', dns: '' } }, 'gwSelf'],
    [{ t: 'lan', dev: 'router1', which: 'lan1', lan: { ip: '192.168.2.9', dhcp: true, from: 100, to: 199 } }, 'lanOverlap'], [{ t: 'lan', dev: 'router1', which: 'lan1', lan: { ip: '192.168.1.150', dhcp: true, from: 100, to: 199 } }, 'badPool'],
    [{ t: 'remove', dev: 'isp1' }, 'notHere'], [{ t: 'wifi', dev: 'ap1', ssid: 'x', key: 'short' }, 'shortKey'], [{ t: 'unlink', id: 'zz' }, 'gone'],
  ];
  for (const [a, c] of bad) it(`${a.t} ${c}`, () => { const r = apply(n, a); expect(r.ok).toBe(false); expect(r.code).toBe(c); expect(r.net).toBe(n); });
  it('new devices start without settings that would hide a lesson', () => { expect(make('router', 'r', 'R1').lan1!.dhcp).toBe(false); expect(make('ap', 'a', 'W1').ssid).toBe(''); });
});

describe('exams', () => {
  for (const b of BRIEFS) it(b.id, () => {
    const done = reach(emptyNet(), b.solution);
    b.needs.forEach((g) => expect(met(done, g), g.g).toBe(true));
    const run = { mistakes: 0, hints: 0, seconds: b.par };
    expect(examScore(done, b, run).total).toBe(100); expect(examScore(emptyNet(), b, { ...run, seconds: 1 }).total).toBe(0);
    expect(examScore(done, b, { ...run, mistakes: 3, seconds: b.par * 3 }).total).toBeLessThan(80);
    expect(examScore(done, b, { ...run, hints: 1 }).total).toBe(98); expect(examScore(done, b, { ...run, hints: 1 })).toEqual(examScore(done, b, { ...run, mistakes: 1 }));
  });
  it('stars never leave the scale and a clean run beats a messy one', () => {
    const clean = stars({ mistakes: 0, hints: 0, seconds: 60, par: 120 }), messy = stars({ mistakes: 30, hints: 9, seconds: 9999, par: 120 });
    for (const s of [clean, messy]) expect([1, 2, 3]).toContain(s); expect(clean).toBeGreaterThanOrEqual(messy);
  });
});
