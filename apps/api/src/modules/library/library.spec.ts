import { loanFine, schoolDay } from './library.service';

describe('Library school calendar and overdue fine policy', () => {
  const loan = { status: 'BORROWED', fine: 0, dueDate: new Date('2026-12-01'), dailyFine: 250, graceDays: 1, fineCap: 1000 };
  it('uses the Indian school date at the UTC day boundary', () => {
    expect(schoolDay(new Date('2026-12-01T18:29:59Z'))).toBe('2026-12-01');
    expect(schoolDay(new Date('2026-12-01T18:30:00Z'))).toBe('2026-12-02');
  });
  it('does not charge before/on due date or during grace days', () => {
    for (const date of ['2026-11-30','2026-12-01','2026-12-02']) expect(loanFine(loan,new Date(date+'T06:00:00Z'))).toBe(0);
  });
  it('charges whole overdue school days in minor units and caps the result', () => {
    expect(loanFine(loan,new Date('2026-12-03T06:00:00Z'))).toBe(250);
    expect(loanFine(loan,new Date('2026-12-20T06:00:00Z'))).toBe(1000);
    expect(loanFine({...loan,fineCap:0},new Date('2026-12-20T06:00:00Z'))).toBe(4500);
  });
  it('preserves finalized and existing imported fines', () => {
    expect(loanFine({...loan,status:'RETURNED',fine:750},new Date('2027-01-01'))).toBe(750);
    expect(loanFine({...loan,fine:600},new Date('2026-12-03'))).toBe(600);
  });
  it('does not invent charges when the school has not configured a rate', () => {
    expect(loanFine({...loan,dailyFine:0},new Date('2027-01-01'))).toBe(0);
  });
});
