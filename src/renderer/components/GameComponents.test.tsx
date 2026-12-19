import { describe, expect, it } from 'vitest';
import { formatSidebarDate } from './GameComponents';

function withTimezone<T>(timezone: string, fn: () => T): T {
  const original = process.env.TZ;
  process.env.TZ = timezone;
  try {
    return fn();
  } finally {
    if (original === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = original;
    }
  }
}

describe('formatSidebarDate', () => {
  it('formats UTC timestamps as their UTC date regardless of local timezone', () => {
    withTimezone('America/Los_Angeles', () => {
      expect(formatSidebarDate('2024-01-15T02:00:00.000Z')).toBe('2024-01-15');
    });
    withTimezone('Asia/Tokyo', () => {
      expect(formatSidebarDate('2024-01-15T23:00:00.000Z')).toBe('2024-01-15');
    });
  });

  it('pads single-digit months and days', () => {
    expect(formatSidebarDate('2024-03-05T12:00:00.000Z')).toBe('2024-03-05');
  });

  it('handles date-only strings', () => {
    withTimezone('America/Los_Angeles', () => {
      expect(formatSidebarDate('1999-05-04')).toBe('1999-05-04');
    });
  });

  it('returns the original string for invalid dates', () => {
    expect(formatSidebarDate('not a date')).toBe('not a date');
  });
});
