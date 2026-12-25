/** IPv4 arithmetic. Addresses are kept as text and turned into 32-bit numbers only here. */
export const toNum = (ip: string): number | null => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim());
  if (!m) return null;
  const b = m.slice(1).map(Number);
  return b.some((x) => x > 255) ? null : ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
};
export const toIp = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
export const maskNum = (bits: number) => (bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0);
export const maskIp = (bits: number) => toIp(maskNum(bits));
export const network = (ip: string, bits: number) => { const n = toNum(ip); return n === null ? null : toIp((n & maskNum(bits)) >>> 0); };
export const broadcast = (ip: string, bits: number) => { const n = toNum(ip); return n === null ? null : toIp((n | ~maskNum(bits)) >>> 0); };
export const sameNet = (a: string, b: string, bits: number) => { const x = network(a, bits); return x !== null && x === network(b, bits); };
/** True when the address can belong to one device: not the network itself and not its broadcast. */
export const isHost = (ip: string, bits: number) => {
  const n = toNum(ip);
  if (n === null || n >>> 24 === 0 || n >>> 24 === 127 || n >>> 24 >= 224) return false;
  return ip !== network(ip, bits) && ip !== broadcast(ip, bits);
};
export const withLast = (ip: string, last: number) => ip.split('.').slice(0, 3).concat(String(last)).join('.');
