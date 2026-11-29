// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { WikiIcon } from './WikiIcon';
import { Key, Swords } from './OsrsIcon';

afterEach(cleanup);

describe('Wiki artwork', () => {
  it('retains named controls and retries a changed file after an image fails', () => {
    const { rerender } = render(<button aria-label="Open gear"><WikiIcon file="Body_slot.png" alt="" size={20} /></button>);
    fireEvent.error(document.querySelector('img')!);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open gear' })).toBeTruthy();
    rerender(<button aria-label="Open gear"><WikiIcon file="Shield_slot.png" alt="" size={20} /></button>);
    expect(document.querySelector('img')?.getAttribute('src')).toBe('https://oldschool.runescape.wiki/images/Shield_slot.png');
  });

  it('uses real artwork while preserving sizes, styles and decorative accessibility', () => {
    render(<><Key size={18} className="shrink-0" style={{ opacity: 0.5 }} /><Swords size={32} aria-label="Combat" /></>);
    const key = document.querySelector('img')!;
    expect(key.src).toBe('https://oldschool.runescape.wiki/images/Brass_key.png');
    expect(key.getAttribute('width')).toBe('18');
    expect(key.getAttribute('aria-hidden')).toBe('true');
    expect(key.style.opacity).toBe('0.5');
    expect(screen.getByRole('img', { name: 'Combat' }).getAttribute('width')).toBe('32');
  });

  it('loads lazily and decodes off the main thread unless asked to load now', () => {
    render(<><WikiIcon file="Quest_point_icon.png" alt="" /><WikiIcon file="Stats_icon.png" alt="" loading="eager" /></>);
    const [lazy, eager] = Array.from(document.querySelectorAll('img'));
    expect(lazy.getAttribute('loading')).toBe('lazy');
    expect(lazy.getAttribute('decoding')).toBe('async');
    expect(eager.getAttribute('loading')).toBe('eager');
  });

  it('keeps the accessible name when both the original artwork and its fallback fail', () => {
    render(<WikiIcon file="Crystal_key.png" alt="Fate Locked" Fallback={Key} />);
    fireEvent.error(screen.getByRole('img', { name: 'Fate Locked' }));
    const fallback = screen.getByRole('img', { name: 'Fate Locked' });
    expect(fallback.getAttribute('src')).toContain('Brass_key.png');
    fireEvent.error(fallback);
    expect(screen.getByRole('img', { name: 'Fate Locked' }).tagName).toBe('SPAN');
  });

  it('preserves accessible descriptions on unavailable named artwork', () => {
    render(<WikiIcon file="Missing.png" alt="Required equipment" />);
    fireEvent.error(screen.getByRole('img', { name: 'Required equipment' }));
    expect(screen.getByRole('img', { name: 'Required equipment' }).tagName).toBe('SPAN');
  });
});
