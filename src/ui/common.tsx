import { useEffect, useRef, type ReactNode } from 'react';
import { useGame } from '../store/game';
import { dicts } from '../i18n';

export const useT = () => dicts[useGame((s) => s.lang)];
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const PATHS = {
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', sound: 'M4 9v6h4l5 4V5L8 9H4M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12', mute: 'M4 9v6h4l5 4V5L8 9H4M17 9l5 6M22 9l-5 6', check: 'M5 12.5l4.500 4.500L19 7.500', arrow: 'M5 12h14M13 6l6 6-6 6', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', grid: 'M4 4h16v16H4zM4 9.500h16M4 15h16M9.500 4v16M15 4v16', down: 'M6 9l6 6 6-6', info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 11v5.500M12 7.600v.01', warn: 'M12 4l9.500 16h-19zM12 10v4.500M12 17.300v.01',
  // Devices
  isp: 'M5 5h14v14H5zM9 10h6v4H9z', ont: 'M4 8h16v9H4zM8 13h.01M12 13h.01M16 13h.01M12 8V4', router: 'M3 12h18v7H3zM7 15.500h.01M11 15.500h.01M7 12V6M17 12V6', switch: 'M2.500 8h19v8h-19zM6 11v2M9.300 11v2M12.600 11v2M16 11v2', ap: 'M12 18h.01M8.500 14.500a5 5 0 0 1 7 0M5.500 11.200a9.500 9.500 0 0 1 13 0M2.800 8a13.500 13.500 0 0 1 18.400 0', pc: 'M3 4h13v10H3zM7 18h5M9.500 14v4M18.500 6h3v12h-3z', laptop: 'M5 5h14v10H5zM2.500 19h19l-2.500-4H5z', printer: 'M7 9V4h10v5M4 9h16v8H4zM8 14h8v6H8z', server: 'M4 4h16v7H4zM4 13h16v7H4zM8 7.500h.01M8 16.500h.01',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ n, className = 'size-5' }: { n: IconName; className?: string }) => <svg viewBox="0 0 24 24" className={`shrink-0 ${className} ${n === 'back' || n === 'arrow' ? 'rtl:-scale-x-100' : ''}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[n]} /></svg>;
export function Stars({ n, big = false }: { n: number; big?: boolean }) {
  const T = useT();
  return <span role="img" aria-label={T.ui.stars.replace('{n}', String(n))} className="inline-flex gap-0.5">{[1, 2, 3].map((i) => <svg key={i} viewBox="0 0 24 24" className={big ? 'size-10' : 'size-4.5'} fill={i <= n ? '#f0b400' : '#e0e6e6'} stroke={i <= n ? '#b88700' : '#bcc8ca'} strokeWidth={1.2} aria-hidden><path d="M12 3l2.700 5.800 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.8z" /></svg>)}</span>;
}
export const LangSwitch = () => { const { lang, set } = useGame(); return <button className="btn" lang={lang === 'en' ? 'ar' : 'en'} onClick={() => set({ lang: lang === 'en' ? 'ar' : 'en' })}>{lang === 'en' ? 'العربية' : 'English'}</button>; };
export const SoundSwitch = () => { const { sound, set } = useGame(), T = useT(); return <button className="icon-btn" aria-label={sound ? T.ui.mute : T.ui.sound} aria-pressed={sound} onClick={() => set({ sound: !sound })}><Icon n={sound ? 'sound' : 'mute'} /></button>; };

/** Focus for a panel that replaced the button that opened it. Leaves the focus alone if it is still somewhere. */
export function useLanding<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => { if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true }); }, []);
  return ref;
}

/** Dialog that takes focus, keeps it inside, closes on Escape and gives focus back. */
export function Modal({ title, onClose, children, wide = false }: { title: string; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  const T = useT(), ref = useRef<HTMLDivElement>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null; ref.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && close.current) { e.stopPropagation(); close.current(); }
      if (e.key !== 'Tab') return;
      const f = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,a[href]')], a = document.activeElement;
      if (!f.length) { e.preventDefault(); return; }
      if (e.shiftKey ? a === f[0] || a === ref.current : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    };
    window.addEventListener('keydown', k, true);
    return () => { window.removeEventListener('keydown', k, true); before?.focus?.(); };
  }, []);
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-deep/50 p-3">
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`rise max-h-[calc(100dvh-1.5rem)] w-full overflow-y-auto rounded-2xl bg-card p-5 shadow-2xl outline-none sm:p-6 ${wide ? 'max-w-3xl' : 'max-w-md'}`}>
      <div className="mb-3 flex items-start justify-between gap-4"><h2 className="text-2xl">{title}</h2>{onClose && <button className="icon-btn -me-2 -mt-1" onClick={onClose} aria-label={T.ui.close}><Icon n="close" /></button>}</div>
      {children}
    </div>
  </div>;
}
