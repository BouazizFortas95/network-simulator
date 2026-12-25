import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en';
import ar from '../src/i18n/ar';
import { goalText } from '../src/i18n';
import { BRIEFS, FAULTS, MISSIONS } from '../src/engine/content';

const flat = (o: object, at = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[`${at}${k}`, v] as [string, string]] : flat(v, `${at}${k}.`)));
const E = new Map(flat(en)), A = new Map(flat(ar));
describe('translations', () => {
  it('have the same keys and the same placeholders', () => {
    expect([...A.keys()].sort()).toEqual([...E.keys()].sort());
    for (const [k, v] of E) expect((A.get(k)!.match(/\{\w+\}/g) ?? []).sort(), k).toEqual((v.match(/\{\w+\}/g) ?? []).sort());
  });
  it('cover every mission step, fault and exam', () => {
    for (const D of [en, ar]) {
      for (const m of MISSIONS) expect(D.mission[m.id].why.length, m.id).toBe(m.steps.length);
      for (const f of FAULTS) expect(D.fault[f.id].hints.length, f.id).toBe(2);
      for (const b of BRIEFS) expect(D.exam[b.id]).toBeTruthy();
    }
  });
  it('leave no placeholder unfilled in goals', () => { for (const l of ['en', 'ar'] as const) for (const g of [...MISSIONS.flatMap((m) => m.steps), ...BRIEFS.flatMap((b) => b.needs)]) expect(goalText(l, g)).not.toMatch(/[{}]|undefined/); });
  it('explain every error and test result the engine can produce', async () => {
    const { readFileSync } = await import('node:fs');
    const net = readFileSync('src/engine/net.ts', 'utf8') + readFileSync('src/store/game.ts', 'utf8'), png = readFileSync('src/engine/ping.ts', 'utf8');
    const errs = [...net.matchAll(/fail\(net, '(\w+)'|return \['(\w+)'|refuse\('(\w+)'/g)].map((m) => m[1] ?? m[2] ?? m[3]), pings = [...png.matchAll(/(?:stop\([^']*?|no\(|\? |: )'(\w+)'/g)].map((m) => m[1]).filter((x) => !['wan', 'lan', 'fiber', 'isp1', 'lan1', 'ok', 'laptop', 'static', 'dhcp', 'none', 'router'].includes(x));
    expect(errs.length).toBeGreaterThan(12); expect(pings.length).toBeGreaterThan(12);
    for (const c of errs) expect(en.err[c], c).toBeTruthy(); for (const c of pings) expect(en.ping[c], c).toBeTruthy();
  });
});
