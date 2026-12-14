import { describe, expect, it } from 'vitest';
import { SpeedTracker } from './SpeedTracker';

describe('SpeedTracker', () => {
  it('reports bytes per second over the sample window', () => {
    const tracker = new SpeedTracker(2000);
    tracker.add(1000, 0);
    tracker.add(1000, 1000);
    expect(tracker.getRate(1000)).toBeCloseTo(1000);
  });

  it('drops stale samples and resets to zero', () => {
    const tracker = new SpeedTracker(2000);
    tracker.add(1000, 0);
    tracker.add(1000, 1000);
    expect(tracker.getRate(4000)).toBe(0);
  });

  it('clears all samples on reset', () => {
    const tracker = new SpeedTracker(2000);
    tracker.add(1000, 0);
    tracker.add(1000, 1000);
    tracker.reset();
    expect(tracker.getRate(1000)).toBe(0);
  });
});
