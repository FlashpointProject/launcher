import { GameMetadataSource } from 'flashpoint-launcher';
import { describe, expect, it } from 'vitest';
import { isAutomaticMetadataUpdateDue } from './metadataUpdates';

const source: GameMetadataSource = {
  id: 'test',
  name: 'Test',
  baseUrl: '',
  games: {
    actualUpdateTime: '2025-01-31T12:00:00.000Z',
    latestUpdateTime: '',
    latestDeleteTime: '',
  },
  tags: {
    actualUpdateTime: '',
    latestUpdateTime: '',
    latestDeleteTime: '',
  },
};

describe('isAutomaticMetadataUpdateDue', () => {
  const now = new Date('2025-02-28T12:00:00.000Z');

  it('does not update when automatic metadata updates are disabled', () => {
    expect(isAutomaticMetadataUpdateDue('never', [source], now)).toBe(false);
  });

  it('updates every launch when configured', () => {
    expect(isAutomaticMetadataUpdateDue('everyLaunch', [source], now)).toBe(true);
  });

  it('checks daily and weekly intervals', () => {
    expect(isAutomaticMetadataUpdateDue('daily', [source], now)).toBe(true);
    expect(isAutomaticMetadataUpdateDue('weekly', [source], now)).toBe(true);
    expect(isAutomaticMetadataUpdateDue('weekly', [source], new Date('2025-02-06T11:59:59.999Z'))).toBe(false);
  });

  it('uses calendar months and clamps month-end dates', () => {
    expect(isAutomaticMetadataUpdateDue('monthly', [source], now)).toBe(true);
    expect(isAutomaticMetadataUpdateDue('monthly', [source], new Date('2025-02-28T11:59:59.999Z'))).toBe(false);
  });

  it('does not schedule updates with no metadata sources', () => {
    expect(isAutomaticMetadataUpdateDue('everyLaunch', [], now)).toBe(false);
  });
});
