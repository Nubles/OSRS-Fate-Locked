// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createFreshState } from '../context/GameContext';
import { resourcePlanningKey } from '../utils/resourcePlanningStorage';
import { SupplyChainCalculator } from './SupplyChainCalculator';

vi.mock('../context/GameContext', async original => ({ ...await original<typeof import('../context/GameContext')>(), useGame: () => game }));
vi.mock('../services/WikiService', () => ({ wikiService: { fetchImage: async () => null } }));
vi.mock('../hooks/useChunkContent', () => ({ useChunkContent: () => ({ ready: false }) }));
vi.mock('./EntityLocations', () => ({ EntityLocations: () => null }));
vi.mock('./SectionGuide', () => ({ SectionGuide: () => null }));
const game = { ...createFreshState(), runId: 'resource-check', togglePin: vi.fn(), pinnedGoals: [] as string[] };
beforeEach(() => {
  localStorage.clear();
  game.gameModeId = 'chunked';
  game.unlocks = createFreshState().unlocks;
  game.unlocks.chunks = ['47,51']; game.unlocks.farming = ['Herb'];
  game.unlocks.skills = { Farming: 1 }; game.unlocks.levels = { Farming: 9 };
});
afterEach(cleanup);

it('shows the key cost without an extra zero and updates it at the next chest opening', () => {
  localStorage.setItem(resourcePlanningKey('inventory', game.runId), JSON.stringify({ 'Sinister Key': 1 }));
  render(<SupplyChainCalculator onClose={() => {}} initialQuery="Grimy Ranarr Weed" />);
  const target = screen.getByRole('spinbutton', { name: 'Target quantity' });
  const key = screen.getByText('Sinister Key').closest('button')!;
  expect(key.textContent).toBe('Sinister Keyx1');
  expect(screen.getByText('Requirements for 1 item (1 action)')).toBeTruthy();
  fireEvent.change(target, { target: { value: '3' } });
  expect(screen.getByText('Requirements for 3 items (1 action)')).toBeTruthy();
  expect(screen.queryByText('Ingredient: Sinister Key')).toBeNull();
  fireEvent.change(target, { target: { value: '4' } });
  expect(screen.getByText('Requirements for 4 items (2 actions)')).toBeTruthy();
  expect(key.textContent).toBe('Sinister Keyx2');
  expect(screen.getAllByText('Ingredient: Sinister Key').length).toBeGreaterThan(0);
});

it('limits a confirmed planting alternative to the open planning session', () => {
  localStorage.setItem(resourcePlanningKey('inventory', game.runId), JSON.stringify({ Spade: 1, 'Guam Seed': 1 }));
  const open = () => render(<SupplyChainCalculator onClose={() => {}} initialQuery="Grimy Guam Leaf" />);
  const view = open();
  expect(screen.queryByText('Can plant')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: /Barbarian Farming/ }));
  expect(screen.getByText('Can plant')).toBeTruthy();
  view.unmount();
  open();
  expect(screen.queryByText('Can plant')).toBeNull();
});

it('records a seed through its item page and distinguishes a possible planting from an uncertain batch', () => {
  localStorage.setItem(resourcePlanningKey('inventory', game.runId), JSON.stringify({ Spade: 1, 'Seed Dibber': 1 }));
  render(<SupplyChainCalculator onClose={() => {}} initialQuery="Guam Seed" />);
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Already owned Guam Seed' }), { target: { value: '1' } });
  fireEvent.change(screen.getByPlaceholderText(/Search for item/), { target: { value: 'Grimy Guam Leaf' } });
  expect(screen.getByText('Can plant')).toBeTruthy();
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Target quantity' }), { target: { value: '100' } });
  expect(screen.getByText('Harvest uncertain')).toBeTruthy();
  expect(screen.getByText('Inputs per planting (harvest varies)')).toBeTruthy();
  expect(screen.getAllByText(/One planting is possible/).length).toBeGreaterThan(0);
  expect(screen.queryByText('Requirements for 100 items (100 actions)')).toBeNull();
});
