export const GAME_SERVER_API_URL = 'http://localhost:22501/fpProxy/api';

// This is really just a bridge to the game server honestly
export type GameServerClient = {
  get(url: string): Promise<{ data: unknown }>;
  post(url: string, data: { filePath: string }): Promise<unknown>;
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item: unknown) => typeof item === 'string');
}

export async function unmountAllGameServerZips(client: GameServerClient): Promise<number> {
  const { data } = await client.get(`${GAME_SERVER_API_URL}/listmountzip`);
  if (typeof data !== 'object' || data === null || !('mountedZips' in data)) {
    throw new Error('The game server returned an invalid list of mounted ZIPs.');
  }

  const mountedZips = data.mountedZips;
  if (mountedZips == null) {
    return 0;
  }
  if (!isStringArray(mountedZips)) {
    throw new Error('The game server returned an invalid list of mounted ZIPs.');
  }

  let unmountedCount = 0;
  const failures: string[] = [];
  for (const filePath of mountedZips) {
    try {
      await client.post(`${GAME_SERVER_API_URL}/unmountzip`, { filePath });
      unmountedCount++;
    } catch (error) {
      failures.push(`${filePath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures.length > 0) {
    throw new Error(`Unmounted ${unmountedCount} of ${mountedZips.length} ZIPs. Failed to unmount: ${failures.join('; ')}`);
  }
  return unmountedCount;
}
