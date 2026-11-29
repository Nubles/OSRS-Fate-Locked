// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { retryMapImage } from './mapImageSize';

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

it('retries a failed map download once and leaves a newly selected image alone', () => {
  vi.useFakeTimers();
  const image = document.createElement('img');
  document.body.append(image);
  image.src = 'https://example.org/map.webp';
  retryMapImage(image);
  vi.advanceTimersByTime(750);
  expect(image.src).toBe('https://example.org/map.webp?map-retry=1');
  retryMapImage(image);
  expect(vi.getTimerCount()).toBe(0);

  image.src = 'https://example.org/preview.webp';
  retryMapImage(image);
  image.src = 'https://example.org/detail.webp';
  vi.advanceTimersByTime(750);
  expect(image.src).toBe('https://example.org/detail.webp');
});
