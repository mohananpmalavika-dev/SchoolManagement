import JsBarcode from 'jsbarcode';
export function printLibrary(title: string, lines: string[], barcode?: string) {
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('Allow a new tab to print this record.');
  popup.opener = null;
  popup.document.open();
  popup.document.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  popup.document.title = title;
  const heading = popup.document.createElement('h1'); heading.textContent = title; popup.document.body.append(heading);
  for (const text of lines) { const p = popup.document.createElement('p'); p.textContent = text; popup.document.body.append(p); }
  if (barcode) { const svg = popup.document.createElementNS('http://www.w3.org/2000/svg', 'svg'); popup.document.body.append(svg); JsBarcode(svg, barcode, { format: 'CODE128', height: 60, fontSize: 14, width: 2, margin: 16 }); }
  const button = popup.document.createElement('button'); button.textContent = 'Print'; button.onclick = () => popup.print(); popup.document.body.append(button);
  const style = popup.document.createElement('style'); style.textContent = 'body{font:16px Arial;padding:24px;color:#111}svg{max-width:100%;height:auto}@media print{button{display:none}}'; popup.document.head.append(style);
  popup.document.close();
}
