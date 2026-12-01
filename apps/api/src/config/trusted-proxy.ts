import { isIP } from 'node:net';

export function trustedProxies(value: unknown): false | string[] {
  if (value === undefined || value === '') return false;
  if (typeof value !== 'string') throw new Error('TRUST_PROXY must list explicit proxy addresses or networks');
  const proxies = value.split(',').map(entry => entry.trim());
  for (const entry of proxies) {
    if (['loopback', 'linklocal', 'uniquelocal'].includes(entry)) continue;
    const [address, prefix, extra] = entry.split('/');
    const family = isIP(address);
    if (!family || extra !== undefined || (prefix !== undefined &&
      (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (family === 4 ? 32 : 128))))
      throw new Error('TRUST_PROXY must list explicit proxy addresses or networks; unrestricted trust and hop counts are forbidden');
  }
  return proxies;
}

export function configureTrustedProxy(adapter: { set(name: string, value: unknown): unknown }, value: unknown) {
  adapter.set('trust proxy', trustedProxies(value));
}
