import { describe, expect, it } from 'vitest';
import en from '../src/i18n/locales/en.json';
import gu from '../src/i18n/locales/gu.json';
import hi from '../src/i18n/locales/hi.json';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return flattenKeys(value as Record<string, unknown>, nextKey);
    }
    return [nextKey];
  });
}

describe('i18n translation parity', () => {
  it('keeps identical translation keys across en, gu, and hi', () => {
    const enKeys = new Set(flattenKeys(en as Record<string, unknown>));
    const guKeys = new Set(flattenKeys(gu as Record<string, unknown>));
    const hiKeys = new Set(flattenKeys(hi as Record<string, unknown>));
    const allKeys = [...new Set([...enKeys, ...guKeys, ...hiKeys])];

    expect(allKeys.filter((k) => !enKeys.has(k))).toEqual([]);
    expect(allKeys.filter((k) => !guKeys.has(k))).toEqual([]);
    expect(allKeys.filter((k) => !hiKeys.has(k))).toEqual([]);
    expect(allKeys.length).toBeGreaterThan(500);
  });
});
