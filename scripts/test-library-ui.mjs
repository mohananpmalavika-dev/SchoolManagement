import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const base=process.env.UI_BASE_URL||'http://localhost:3194';
const output=new URL('../qa/library-ui/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true});
const errors=[],checks=[];
const book={id:'book-1',title:'Saved library book',author:'Author',quantity:1,available:1,copies:[{id:'copy-1',bookId:'book-1',accessionNumber:'ACC-001',barcode:'LIB-001',status:'AVAILABLE'}]};
const policy={dailyFine:125,graceDays:1,fineCap:500,loanDays:14,renewalDays:14,maxRenewals:1,holdDays:3};
const payment={id:'payment-1',receiptNumber:'LF-SAVED-001',amount:125,paymentMethod:'CASH',createdAt:'2026-12-02T10:00:00Z'};
const loan={id:'loan-1',book,copy:book.copies[0],borrowerName:'Saved Student',status:'RETURNED',dueDate:'2026-12-01',finePaid:125,assessedFine:125,balance:0,renewalCount:1,finePayments:[payment]};
const reservation={id:'reservation-1',book,student:{firstName:'Saved',lastName:'Student'},status:'CANCELLED',copy:null};
async function session(role){
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 await context.route('**/api/**',route=>{
  const path=new URL(route.request().url()).pathname.replace(/^\/api\/v1/,'');
  const ok=data=>route.fulfill({json:{success:true,data}});
  if(path==='/auth/me')return ok({id:'fixture-user',tenantId:'fixture-school',role,firstName:'Saved',lastName:'Student',email:'fixture@example.test'});
  if(path==='/preschool/navigation')return ok({programme:'STANDARD'});
  if(path==='/workspace/books')return ok([book]);
  if(path==='/library/overview')return ok({schoolName:'Fixture School',books:[book],loans:[loan],reservations:[reservation],students:[],policy});
  if(path==='/push/config')return ok({enabled:false,publicKey:null});
  return ok([]);
 });
 const page=await context.newPage();page.setDefaultTimeout(30000);page.setDefaultNavigationTimeout(90000);
 page.on('pageerror',error=>errors.push(error.message));return {context,page};
}
try{
 const student=await session('STUDENT');
 try{
  await student.page.goto(base+'/student/library');
  await student.page.getByRole('row').filter({hasText:'Saved library book'}).waitFor();
  for(const width of [320,390,768,1440]){
   await student.page.setViewportSize({width,height:900});
   for(const tab of ['My library loans','Reserve books','My reservations']){
    await student.page.getByRole('button',{name:tab,exact:true}).click();
    const bounds=await student.page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:Array.from(document.querySelectorAll('main *')).filter(node=>{const r=node.getBoundingClientRect();return r.width&&r.right>innerWidth+1&&getComputedStyle(node).position!=='fixed';}).slice(0,6).map(node=>({tag:node.tagName,className:node.className,right:node.getBoundingClientRect().right}))}));
    assert(bounds.scroll<=bounds.width,JSON.stringify({tab,width,...bounds}));
   }
  }
  await student.page.setViewportSize({width:390,height:844});
  await student.page.waitForFunction(()=>{const navigation=document.querySelector('[aria-label="Main navigation"]');return !navigation||navigation.getBoundingClientRect().right<=1;});
  await student.page.screenshot({path:fileURLToPath(new URL('student-mobile.png',output)),fullPage:true});
  await student.page.getByRole('button',{name:'My library loans',exact:true}).click();
  const receiptPromise=student.context.waitForEvent('page');
  await student.page.getByRole('button',{name:'Receipt ₹1.25',exact:true}).click();
  const receipt=await receiptPromise;await receipt.waitForLoadState('load');
  await receipt.getByText('Received: ₹1.25',{exact:true}).waitFor();
  await receipt.getByText('Fixture School',{exact:true}).waitFor();await receipt.close();
  checks.push('Own loans/reservations remain within the viewport at 320/390/768/1440 pixels; saved receipts retain paise and finish loading.');
 }finally{await student.context.close();}
 const librarian=await session('LIBRARIAN');
 try{
  await librarian.page.goto(base+'/school/library');
  await librarian.page.getByRole('button',{name:'Copies & barcodes',exact:true}).click();
  const popupPromise=librarian.context.waitForEvent('page');
  await librarian.page.getByRole('button',{name:'Print barcode',exact:true}).click();
  const label=await popupPromise;await label.waitForLoadState('load');
  assert(await label.locator('svg rect').count()>10);await label.getByText('Accession: ACC-001',{exact:true}).waitFor();await label.close();
  checks.push('Librarian opens a completed printable Code 128 label for the saved copy.');
 }finally{await librarian.context.close();}
 assert.deepEqual(errors,[]);await writeFile(new URL('results.json',output),JSON.stringify({checks,errors},null,2));
 console.log(JSON.stringify({passed:checks.length,checks},null,2));
}finally{await browser.close();}
