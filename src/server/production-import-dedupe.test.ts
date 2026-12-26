// Bun provides this test module at runtime; the app's TypeScript config does not include Bun types.
// @ts-ignore -- resolved by the Bun test runner
import { describe, expect, test } from 'bun:test';
import {
  fingerprintProductionImportRow,
  parseProductionImportPayload,
  splitProductionImportNames,
  consumeMatchingFingerprint,
} from './production-import-dedupe.ts';

describe('production import duplicate fingerprint', () => {
  const base = ['2026-04-23', 1, 2, 30, 'محمد حازم، رضا حافظ', 'محمد عصام'] as const;

  test('treats whitespace and Arabic punctuation variants as the same row', () => {
    const first = fingerprintProductionImportRow(...base);
    const second = fingerprintProductionImportRow(
      '2026-04-23', 1, 2, 30, 'رضا حافظ , محمد حازم', 'محمد عصام',
    );
    expect(first).toBe(second);
  });

  test('treats pipe-separated, CRLF, and array participant lists consistently', () => {
    const first = fingerprintProductionImportRow(...base);
    const second = fingerprintProductionImportRow(
      '2026-04-23', 1, 2, 30, 'رضا حافظ | محمد حازم\r\n', ['محمد عصام'],
    );
    expect(first).toBe(second);
    expect(splitProductionImportNames('محمد حازم ||| رضا حافظ')).toEqual([
      'محمد حازم', 'رضا حافظ',
    ]);
  });

  test('does not treat a changed quantity as an already imported row', () => {
    expect(fingerprintProductionImportRow(...base)).not.toBe(
      fingerprintProductionImportRow('2026-04-23', 1, 2, 31, 'محمد حازم، رضا حافظ', 'محمد عصام'),
    );
  });

  test('does not treat changed participants as an already imported row', () => {
    expect(fingerprintProductionImportRow(...base)).not.toBe(
      fingerprintProductionImportRow('2026-04-23', 1, 2, 30, 'محمد حازم', 'محمد عصام'),
    );
  });

  test('reads both current and legacy nested source payload shapes', () => {
    expect(parseProductionImportPayload('{"quantity":30,"weaverNames":"أحمد"}')).toEqual({
      quantity: 30, weaverNames: 'أحمد',
    });
    expect(parseProductionImportPayload({
      batchId: 5,
      rawPayload: '{"quantity":31,"assistantNames":"محمود"}',
    })).toEqual({ quantity: 31, assistantNames: 'محمود' });
  });

  test('returns an empty object for malformed payloads', () => {
    expect(parseProductionImportPayload('{broken')).toEqual({});
    expect(parseProductionImportPayload({ rawPayload: '{broken' })).toEqual({});
  });
});


test('consumes only the number of identical rows already imported', () => {
  const counts = new Map<string, number>([['same-row', 2]]);
  expect(consumeMatchingFingerprint(counts, 'same-row')).toBe(true);
  expect(consumeMatchingFingerprint(counts, 'same-row')).toBe(true);
  expect(consumeMatchingFingerprint(counts, 'same-row')).toBe(false);
  expect(consumeMatchingFingerprint(counts, 'different-row')).toBe(false);
});
