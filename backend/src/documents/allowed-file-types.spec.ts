import { BadRequestException } from '@nestjs/common';
import {
  assertAllowedDocumentFile,
  clientFileBaseName,
  sanitizeStorageName,
} from './allowed-file-types';

describe('upload filename helpers', () => {
  it.each([
    ['../../evil.pdf', 'evil.pdf'],
    ['..\\..\\evil.pdf', 'evil.pdf'],
    ['/etc/passwd.pdf', 'passwd.pdf'],
    ['C:\\Users\\x\\brief.docx', 'brief.docx'],
    ['plain.pdf', 'plain.pdf'],
    ['', 'file'],
    ['folder/', 'file'],
  ])('clientFileBaseName(%j) -> %j', (input, expected) => {
    expect(clientFileBaseName(input)).toBe(expected);
  });

  it('sanitizeStorageName keeps only safe characters and no path separators', () => {
    const out = sanitizeStorageName('../my file (final)$.pdf');
    expect(out).toBe('my_file__final__.pdf');
    expect(out).toMatch(/^[a-zA-Z0-9._-]+$/);
  });

  it('accepts allowed extensions and returns the extension', () => {
    expect(assertAllowedDocumentFile('Brief.PDF', 'application/pdf')).toBe('pdf');
    expect(assertAllowedDocumentFile('photo.jpg')).toBe('jpg');
  });

  it.each(['script.exe', 'noext', 'archive.zip', 'page.html'])('rejects %s', (name) => {
    expect(() => assertAllowedDocumentFile(name)).toThrow(BadRequestException);
  });

  it('rejects a MIME type that does not match the extension', () => {
    expect(() => assertAllowedDocumentFile('brief.pdf', 'text/html')).toThrow(BadRequestException);
  });
});
