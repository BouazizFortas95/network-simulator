export type Kind = 'isp' | 'ont' | 'router' | 'switch' | 'ap' | 'pc' | 'laptop' | 'printer' | 'server';
/** Address settings of a computer, printer or server. */
export interface Ip4 { dhcp: boolean; ip: string; mask: number; gw: string; dns: string }
/** One local network of the router. Its mask is always /24, so the pool is given by last numbers. */
export interface Lan { ip: string; dhcp: boolean; from: number; to: number }
export interface Device {
  id: string; kind: Kind; spot: string; on: boolean;
  net?: Ip4;
  lan1?: Lan; lan2?: Lan; isolate?: boolean;
  /** VLAN of each switch port. 0 is a trunk that carries every VLAN with a tag. */
  vlans?: number[]; stp?: boolean;
  ssid?: string; key?: string;
}
export interface End { dev: string; port: string }
export interface Link { id: string; a: End; b: End; bad?: boolean }
export interface Net { devs: Device[]; links: Link[]; n: number }

export type Params = Record<string, string | number>;
export type Action =
  | { t: 'place'; kind: Kind; spot: string }
  | { t: 'remove'; dev: string }
  | { t: 'link'; a: End; b: End }
  | { t: 'unlink'; id: string }
  | { t: 'power'; dev: string }
  | { t: 'net'; dev: string; net: Ip4 }
  | { t: 'lan'; dev: string; which: 'lan1' | 'lan2'; lan: Lan }
  | { t: 'vlan'; dev: string; port: number; v: number }
  | { t: 'flag'; dev: string; key: 'isolate' | 'stp'; v: boolean }
  | { t: 'wifi'; dev: string; ssid: string; key: string };
export interface Outcome { ok: boolean; net: Net; code: string; p: Params }

/** One crossing of a cable or a radio link by a packet. */
export interface Hop { link: string; from: End; to: End }
export interface PingResult { ok: boolean; code: string; p: Params; path: Hop[]; back: Hop[]; ip: string; stop: string }
