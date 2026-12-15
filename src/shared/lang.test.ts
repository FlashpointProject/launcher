import { describe, expect, it } from 'vitest';
import { getDefaultLocalization } from './lang';

describe('getDefaultLocalization', () => {
  it('provides a default download status format', () => {
    expect(getDefaultLocalization().app.downloadStatus).toBe('DL: {0}/s, {1}/{2}');
  });
});
