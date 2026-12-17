import { describe, expect, it } from 'vitest';
import { GAME_SERVER_API_URL, unmountAllGameServerZips, type GameServerClient } from './gameServer';

describe('unmountAllGameServerZips', () => {
  it('unmounts listed ZIPs sequentially', async () => {
    const calls: string[] = [];
    const client: GameServerClient = {
      get: async (url) => {
        calls.push(url);
        return { data: { mountedZips: ['one.zip', 'two.zip'] } };
      },
      post: async (url, { filePath }) => {
        calls.push(`${url}:${filePath}`);
      }
    };

    await expect(unmountAllGameServerZips(client)).resolves.toBe(2);
    expect(calls).toEqual([
      `${GAME_SERVER_API_URL}/listmountzip`,
      `${GAME_SERVER_API_URL}/unmountzip:one.zip`,
      `${GAME_SERVER_API_URL}/unmountzip:two.zip`
    ]);
  });

  it('handles the empty mounted ZIP list', async () => {
    const post = () => {
      throw new Error('Should not unmount anything');
    };
    const client: GameServerClient = {
      get: async () => ({ data: { mountedZips: null } }),
      post
    };

    await expect(unmountAllGameServerZips(client)).resolves.toBe(0);
  });

  it('continues unmounting and reports partial failures', async () => {
    const unmountAttempts: string[] = [];
    const client: GameServerClient = {
      get: async () => ({ data: { mountedZips: ['one.zip', 'two.zip'] } }),
      post: async (_url, { filePath }) => {
        unmountAttempts.push(filePath);
        if (filePath === 'one.zip') {
          throw new Error('server error');
        }
      }
    };

    await expect(unmountAllGameServerZips(client))
    .rejects.toThrow('Unmounted 1 of 2 ZIPs. Failed to unmount: one.zip: server error');
    expect(unmountAttempts).toEqual(['one.zip', 'two.zip']);
  });
});
