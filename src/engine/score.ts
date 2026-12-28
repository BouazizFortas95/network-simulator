import type { Net } from './types';
import { met } from './goals';
import type { Brief } from './content';

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Rating of a finished mission or repair, from 1 to 3. */
export interface Run { mistakes: number; hints: number; seconds: number; par: number }
// TODO(human): decide what a three-star run means. The body below works; replace it with your own rule.
export function stars({ mistakes, hints, seconds, par }: Run): 1 | 2 | 3 {
  if (hints === 0 && mistakes <= 1 && seconds <= par * 2) return 3;
  return hints <= 2 && mistakes <= 4 ? 2 : 1;
}

export type RowKey = 'needs' | 'care' | 'time';
export interface Score { rows: { k: RowKey; got: number; max: number }[]; total: number; grade: string; met: boolean[] }
/** Exam result. A hint costs as much as a mistake. Care and speed only count for the share of the work that was really delivered. */
export function examScore(net: Net, brief: Brief, { mistakes, hints, seconds }: Omit<Run, 'par'>): Score {
  const ok = brief.needs.map((g) => met(net, g));
  // "No loops" is true in an empty room, so it only counts once something else works.
  const real = brief.needs.map((g, i) => ok[i] && (g.g !== 'noLoop' || ok.some((x, j) => x && brief.needs[j].g !== 'noLoop')));
  const share = real.filter(Boolean).length / real.length;
  const rows = [
    { k: 'needs' as const, max: 70, got: Math.round(70 * share) },
    { k: 'care' as const, max: 15, got: Math.round(15 * share * clamp(1 - (mistakes + hints) * 0.15)) },
    { k: 'time' as const, max: 15, got: Math.round(15 * share * clamp(2 - seconds / brief.par)) },
  ];
  const total = rows.reduce((n, r) => n + r.got, 0);
  return { rows, total, met: real, grade: total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 70 ? 'C' : total >= 60 ? 'D' : 'F' };
}
