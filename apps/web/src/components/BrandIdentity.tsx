'use client';

import { useRef, type CSSProperties } from 'react';
import { Check, ChevronDown, Palette, X } from 'lucide-react';
import { useBrand } from '@/contexts/BrandContext';
import { brands, brandIds, type BrandId } from '@/lib/brands';

export function BrandMark({ className = '', identity }: { className?: string; identity?: BrandId }) {
  const { brandId } = useBrand();
  const glyphs: Record<BrandId, string> = {
    krypton: 'M11.5 10v12M21 10l-8 6 8 6',
    aster: 'm10 22 6-12 6 12M12 18h8',
    verdant: 'm10 10 6 12 6-12',
    sol: 'M21 11c-4-4-11-1-9 3 1 2 6 1 8 4 3 5-5 8-9 4',
  };
  return <span className={'brand-mark ' + className} aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M16 3 27 9.5v13L16 29 5 22.5v-13L16 3Z" stroke="currentColor" strokeWidth="1.6"/><path d={glyphs[identity || brandId]} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>;
}

export function BrandName() { const { brand } = useBrand(); return <>{brand.name}</>; }

export function BrandSwitcher() {
  const { brandId, brand, setBrand } = useBrand();
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="brand-switcher" aria-label="Choose brand appearance" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}><Palette size={16}/><span>{brand.name}</span><ChevronDown size={13}/></button>
    <dialog ref={dialog} className="brand-dialog" aria-label="Brand appearance" onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="brand-dialog-heading"><span className="brand-dialog-symbol"><Palette size={22}/></span><button type="button" className="icon-button" aria-label="Close brand appearance" onClick={() => dialog.current?.close()}><X size={20}/></button></div>
      <span className="eyebrow">ONE PLATFORM. YOUR EXPRESSION.</span><h2>Make it feel like you.</h2><p>Choose a visual identity for this browser. Your school, records, and access stay the same.</p>
      <div className="brand-options">{brandIds.map(id => {
        const item = brands[id];
        return <button type="button" key={id} className="brand-option" style={{ '--option-accent': item.color, '--option-rgb': item.rgb, '--option-highlight': item.highlight } as CSSProperties} aria-pressed={brandId === id} onClick={() => { setBrand(id); dialog.current?.close(); }}>
          <span className="brand-option-preview"><span className="brand-option-orbit"/><BrandMark identity={id}/><span className="brand-option-selected">{brandId === id && <Check size={16}/>}</span></span>
          <span className="brand-option-name">{item.name}<span className="brand-color-chip"/></span><small>{item.description}</small>
        </button>;
      })}</div>
      <div className="brand-dialog-footer">Brand preferences are saved on this device.</div>
    </dialog>
    <span className="sr-only" role="status">{brand.name} appearance selected</span>
  </>;
}
