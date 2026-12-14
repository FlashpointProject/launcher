import { beforeEach, describe, expect, it } from 'vitest';
import { setPageTitle } from './PageTitle';

describe('setPageTitle', () => {
  beforeEach(() => {
    document.title = '';
  });

  it('sets the browse title for browse library routes', () => {
    setPageTitle('/browse/*/arcade');
    expect(document.title).toBe('FPL - Browse');
  });

  it('uses the view name for browse routes when provided', () => {
    setPageTitle('/browse/*/arcade', 'Games');
    expect(document.title).toBe('FPL - Games');
  });

  it('sets the title for regular pages', () => {
    setPageTitle('/config');
    expect(document.title).toBe('FPL - Config');
  });

  it('falls back to the home title for unknown pages', () => {
    setPageTitle('/unknown');
    expect(document.title).toBe('Flashpoint Launcher');
  });
});
