// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import type React from 'react';

const game = vi.hoisted(() => ({
  unlocks: { collectionLog: {} as Record<number, number> },
  collectionLogIdentity: { version: 1, quarantinedIds: [] as number[] },
  logCollectionItem: vi.fn(),
}));
const confirmThen = vi.hoisted(() => vi.fn((_question: string, act: () => void) => act()));
vi.mock('../context/GameContext', () => ({ useGame: () => game }));
vi.mock('../utils/spendConfirm', () => ({ confirmThen }));

import { useCollectionLogModel } from './CollectionLog';
import { COLLECTION_LOG_DATA } from '../data/collectionLogData';
import { sharedSlotIds } from '../data/collectionLogSlots';

const CHAOS_ELEMENTAL = 109002;
const KING_BLACK_DRAGON = 128003;
const click = { clientX: 0, clientY: 0 } as React.MouseEvent;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Collection Log clicks on an item that several pages list', () => {
  it.each([0, 1])('offers one roll for a new drop with %i already logged on another page', count => {
    game.unlocks = { collectionLog: { [CHAOS_ELEMENTAL]: count } };
    const { result } = renderHook(() => useCollectionLogModel(''));
    expect(result.current.unlocks.collectionLog[KING_BLACK_DRAGON] ?? 0).toBe(count);
    result.current.handleItemClick(click, KING_BLACK_DRAGON, 'Dragon pickaxe');
    expect(confirmThen).toHaveBeenCalledWith('Log Dragon pickaxe and roll for a Key?', expect.any(Function));
    expect(game.logCollectionItem).toHaveBeenCalledTimes(1);
    expect(game.logCollectionItem).toHaveBeenCalledWith(KING_BLACK_DRAGON, 'Dragon pickaxe', click.clientX, click.clientY);
  });

  it('counts an item once in the log total, as the game does', () => {
    // Dragon pickaxe is on six pages and is one of the log's items.
    game.unlocks = { collectionLog: { [CHAOS_ELEMENTAL]: 2 } };
    const { result } = renderHook(() => useCollectionLogModel(''));
    const entries = Object.values(COLLECTION_LOG_DATA).flatMap(tab => Object.values(tab.pages).flatMap(page => page.items));
    const items = new Set(entries.map(item => sharedSlotIds(item.id)[0]));
    expect(items.size).toBeLessThan(entries.length);
    expect(result.current.globalStats).toEqual({ obtained: 1, total: items.size });
  });
});
