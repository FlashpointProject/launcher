import { AppPreferencesData, GameMetadataSource } from 'flashpoint-launcher';

export function isAutomaticMetadataUpdateDue(
  frequency: AppPreferencesData['automaticMetadataUpdates'],
  sources: GameMetadataSource[],
  now: Date = new Date(),
): boolean {
  if (frequency === 'never' || sources.length === 0) {
    return false;
  }
  if (frequency === 'everyLaunch') {
    return true;
  }

  return sources.some(source => {
    const lastUpdate = new Date(source.games.actualUpdateTime);
    if (Number.isNaN(lastUpdate.getTime())) {
      return true;
    }

    const nextUpdate = new Date(lastUpdate);
    switch (frequency) {
      case 'daily':
        nextUpdate.setDate(nextUpdate.getDate() + 1);
        break;
      case 'weekly':
        nextUpdate.setDate(nextUpdate.getDate() + 7);
        break;
      case 'monthly': {
        const day = nextUpdate.getDate();
        nextUpdate.setDate(1);
        nextUpdate.setMonth(nextUpdate.getMonth() + 1);
        const lastDayOfMonth = new Date(nextUpdate.getFullYear(), nextUpdate.getMonth() + 1, 0).getDate();
        nextUpdate.setDate(Math.min(day, lastDayOfMonth));
        break;
      }
    }
    return now >= nextUpdate;
  });
}
