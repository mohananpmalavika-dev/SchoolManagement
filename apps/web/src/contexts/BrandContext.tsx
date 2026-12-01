'use client';

import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { brands, brandPreferenceKey, isBrandId, type BrandId } from '@/lib/brands';

const BrandContext = createContext({ brandId: 'krypton' as BrandId, brand: brands.krypton as (typeof brands)[BrandId], setBrand: (_id: BrandId) => {} });

export function BrandProvider({ children }: { children: ReactNode }) {
  const [brandId, setBrandId] = useState<BrandId>('krypton');
  useEffect(() => {
    try { const saved = localStorage.getItem(brandPreferenceKey); if (isBrandId(saved)) setBrandId(saved); } catch { /* A private browser can still switch brands for this session. */ }
    const sync = (event: StorageEvent) => {
      if (event.key === brandPreferenceKey || event.key === null) setBrandId(isBrandId(event.newValue) ? event.newValue : 'krypton');
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const setBrand = (id: BrandId) => {
    setBrandId(id);
    try { localStorage.setItem(brandPreferenceKey, id); } catch { /* Keep the in-memory preference. */ }
  };
  const brand = brands[brandId];
  const style = { '--brand-accent': brand.color, '--brand-rgb': brand.rgb, '--brand-highlight': brand.highlight } as CSSProperties;
  return <BrandContext.Provider value={{ brandId, brand, setBrand }}><div className="brand-experience" data-brand={brandId} style={style}>{children}</div></BrandContext.Provider>;
}

export function useBrand() { return useContext(BrandContext); }
