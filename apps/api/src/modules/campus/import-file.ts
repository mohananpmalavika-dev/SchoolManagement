import { inflateRawSync } from 'node:zlib';

import { directoryImportColumns } from '@krypton/types';
import { BadRequestException } from '@nestjs/common';
import { Workbook } from 'exceljs';

export const csvCell = (value: unknown) => '"' + String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
export function csvRows(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"') { if (text[index + 1] === '"') { cell += '"'; index++; } else { quoted = false; closed = true; } }
      else cell += char;
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(cell); cell = ''; closed = false;
      if (char !== ',') { if (char === '\r' && text[index + 1] === '\n') index++; rows.push(row); row = []; }
    } else if (char === '"' && !cell && !closed) quoted = true;
    else { if (closed || char === '"') throw new BadRequestException('Malformed CSV quoting'); cell += char; }
    if (cell.length > 2000 || row.length > 30 || rows.length > 501) throw new BadRequestException('Use at most 500 data rows, 30 columns and 2000 characters per cell');
  }
  if (quoted) throw new BadRequestException('CSV contains an unclosed quoted field');
  if (cell || row.length || closed) { row.push(cell); rows.push(row); }
  return rows;
}

// Bound actual inflated bytes before allowing the workbook parser to open the ZIP.
function checkWorkbookZip(buffer: Buffer) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0 || buffer.readUInt16LE(end + 4) || buffer.readUInt16LE(end + 6)) throw new Error('Invalid ZIP');
  const count = buffer.readUInt16LE(end + 10), centralSize = buffer.readUInt32LE(end + 12);
  let offset = buffer.readUInt32LE(end + 16), total = 0;
  if (!count || count > 256 || offset + centralSize > end) throw new Error('Workbook archive is too large');
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid archive directory');
    const flags = buffer.readUInt16LE(offset + 8), method = buffer.readUInt16LE(offset + 10), compressed = buffer.readUInt32LE(offset + 20), declared = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28), extra = buffer.readUInt16LE(offset + 30), comment = buffer.readUInt16LE(offset + 32), local = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    if (flags & 1 || ![0, 8].includes(method) || declared > 16 * 1024 * 1024 || local + 30 > buffer.length || /vbaProject|externalLinks/i.test(name)) throw new Error('Unsupported workbook content');
    if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error('Invalid archive entry');
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    if (start + compressed > buffer.length) throw new Error('Truncated workbook');
    const data = method === 8 ? inflateRawSync(buffer.subarray(start, start + compressed), { maxOutputLength: 16 * 1024 * 1024 - total }) : buffer.subarray(start, start + compressed);
    total += data.length;
    if (data.length !== declared || total > 16 * 1024 * 1024 || /\.xml$/i.test(name) && /<!DOCTYPE|<!ENTITY/i.test(data.toString('utf8'))) throw new Error('Workbook content limit exceeded');
    offset += 46 + nameLength + extra + comment;
  }
}

export async function readImportFile(kind: string, file: { originalname: string; buffer: Buffer }) {
  if (!Object.hasOwn(directoryImportColumns, kind)) throw new BadRequestException('Choose students, guardians or staff');
  if (!file?.buffer?.length || file.buffer.length > 5 * 1024 * 1024) throw new BadRequestException('Upload a CSV or XLSX file up to 5 MB');
  let rows: string[][];
  if (/\.csv$/i.test(file.originalname)) {
    if (file.buffer.includes(0) || !Buffer.from(file.buffer.toString('utf8'), 'utf8').equals(file.buffer)) throw new BadRequestException('Upload UTF-8 CSV text');
    rows = csvRows(file.buffer.toString('utf8'));
  } else if (/\.xlsx$/i.test(file.originalname)) {
    try {
      checkWorkbookZip(file.buffer);
      const workbook = new Workbook(); await workbook.xlsx.load(file.buffer as any);
      if (workbook.worksheets.length !== 1) throw new Error('Use exactly one worksheet');
      const sheet = workbook.worksheets[0];
      if (sheet.rowCount > 501 || sheet.columnCount > 30) throw new Error('Use at most 500 data rows and 30 columns');
      rows = [];
      for (let r = 1; r <= sheet.rowCount; r++) {
        const row: string[] = [];
        for (let c = 1; c <= sheet.columnCount; c++) {
          const value = sheet.getRow(r).getCell(c).value;
          if (value instanceof Date) row.push(value.toISOString().slice(0, 10));
          else if (value === null || value === undefined) row.push('');
          else if (['string', 'number', 'boolean'].includes(typeof value)) row.push(String(value));
          else throw new Error('Replace formulas, hyperlinks and rich cells with plain values');
        }
        rows.push(row);
      }
    } catch (error: any) { throw new BadRequestException('Cannot read XLSX: ' + String(error.message).slice(0, 160)); }
  } else throw new BadRequestException('Use .csv or .xlsx; save older Excel files as XLSX first');
  if (!rows.length || rows.length > 501 || rows[0].length > 30) throw new BadRequestException('Use a header and at most 500 data rows');
  const headers = rows[0].map(value => value.trim());
  while (headers.at(-1) === '') headers.pop();
  const allowed = directoryImportColumns[kind as keyof typeof directoryImportColumns] as readonly string[];
  if (!headers.length || headers.some(value => !allowed.includes(value)) || new Set(headers).size !== headers.length) throw new BadRequestException('Use unique column headers from the downloaded template');
  const data = rows.slice(1).map((row, index) => {
    if (row.slice(headers.length).some(value => value.trim())) throw new BadRequestException('Data without a column header on row ' + (index + 2));
    return { row: index + 2, values: Object.fromEntries(headers.map((header, col) => [header, (row[col] || '').trim()])) };
  }).filter(row => Object.values(row.values).some(Boolean));
  if (!data.length || data.some(row => Object.values(row.values).some(value => value.length > 2000 || /^[=@]|^[+-][A-Za-z(]/.test(value)))) throw new BadRequestException('Use nonempty data rows with plain cell values of at most 2000 characters');
  return data;
}
