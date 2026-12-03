import { campusDefinitions } from '@krypton/types';
import { Workbook } from 'exceljs';

import { campusFields } from './campus.service';
import { csvCell, csvRows, readImportFile } from './import-file';

describe('Bounded directory file parsing and campus validation', () => {
  const csv = (text: string, kind = 'guardians') => readImportFile(kind, { originalname: 'import.csv', buffer: Buffer.from(text) });
  it('preserves quoted commas, CRLF, embedded newlines and escaped quotes', () => {
    expect(csvRows('\uFEFFname,notes\r\n"Thomas, Anna","line 1\nline ""2"""\r\n')).toEqual([['name', 'notes'], ['Thomas, Anna', 'line 1\nline "2"']]);
  });
  it.each(['a,b\n"unfinished', 'a,b\n"closed"tail,value', 'a,b\na"bad,value'])('rejects malformed CSV quoting: %s', text => expect(() => csvRows(text)).toThrow());
  it('rejects extra data columns, unknown headers, duplicate headers and formula-like cell values', async () => {
    for (const text of ['phone\n9876500011,unheaded', 'unknown\na', 'phone,phone\n1,2', 'firstName\n=HYPERLINK("url")', 'firstName\n@SUM(A1)']) await expect(csv(text)).rejects.toThrow();
  });
  it('allows ordinary international phones while escaping exported spreadsheet formula prefixes', async () => {
    expect((await csv('firstName,lastName,phone\nAnna,Thomas,+919876500011'))[0].values.phone).toBe('+919876500011');
    expect(csvCell('=SUM(A1)')).toBe('"\'=SUM(A1)"'); expect(csvCell('+919876500011')).toBe('"\'+919876500011"');
  });
  it('rejects oversized files, too many rows, invalid directory types and legacy workbook formats', async () => {
    await expect(readImportFile('guardians', { originalname: 'large.csv', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) })).rejects.toThrow('5 MB');
    await expect(csv('firstName\n' + Array(501).fill('Anna').join('\n'))).rejects.toThrow('500');
    await expect(csv('firstName\nAnna', '__proto__')).rejects.toThrow();
    await expect(readImportFile('guardians', { originalname: 'import.xls', buffer: Buffer.from('data') })).rejects.toThrow('.csv or .xlsx');
  });
  it('reads plain XLSX dates and rejects formulas, multiple sheets and truncated ZIP files', async () => {
    const book = new Workbook(), sheet = book.addWorksheet('Students'); sheet.addRow(['firstName', 'dateOfBirth']); sheet.addRow(['Nora', new Date('2018-01-01T00:00:00Z')]);
    const file = async () => ({ originalname: 'import.xlsx', buffer: Buffer.from(await book.xlsx.writeBuffer()) });
    expect((await readImportFile('students', await file()))[0].values.dateOfBirth).toBe('2018-01-01');
    sheet.getCell('A2').value = { formula: '1+1', result: 2 }; await expect(readImportFile('students', await file())).rejects.toThrow('plain values');
    sheet.getCell('A2').value = 'Nora'; book.addWorksheet('Other'); await expect(readImportFile('students', await file())).rejects.toThrow('one worksheet');
    await expect(readImportFile('students', { originalname: 'bad.xlsx', buffer: Buffer.from('PK broken') })).rejects.toThrow('Cannot read XLSX');
  });
  it('rejects unsafe numeric coercion, unknown fields, rollover dates and times without an offset', () => {
    const fields = campusDefinitions['meal-consumption'].fields;
    const data = { studentId: 'student', enrolmentId: 'meal', servedOn: '2026-12-02', attendance: 'PRESENT', servings: 1 };
    expect(campusFields(fields, data)).toEqual(data);
    for (const patch of [{ servings: '1' }, { servings: 1.5 }, { servings: -1 }, { servedOn: '2026-02-30' }, { billId: 'forged' }]) expect(() => campusFields(fields, { ...data, ...patch })).toThrow();
    expect(() => campusFields([{ key: 'time', label: 'Time', type: 'datetime-local' }], { time: '2026-12-02T10:00' })).toThrow('timezone');
  });
});
