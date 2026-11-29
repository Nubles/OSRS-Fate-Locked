import { describe, expect, it } from 'vitest';
import { CHANGELOG_RELEASES } from '../data/changelog';
import { whatsNewEvent } from './whats-new-event.mjs';

const date = '2026-11-29';
const sentAt = '2026-11-29T12:00:00.000Z';
const release = (id: string) => ({ id, title: id, date, sections: { fixed: [id + ' fix'] } });

describe("What's New summary for Discord", () => {
  it('posts one digest for the ten entries that originally produced ten messages', () => {
    const start = CHANGELOG_RELEASES.findIndex(entry => entry.id === '2026-11-29-tracker-review');
    const end = CHANGELOG_RELEASES.findIndex(entry => entry.id === '2026-11-23-shared-progress-link');
    const batch = CHANGELOG_RELEASES.slice(start, end + 1);
    const original = JSON.stringify(batch);
    expect(batch).toHaveLength(10);
    const event = whatsNewEvent(batch, sentAt);
    expect(event).toMatchObject({ type: 'whats_new', repository: 'Nubles/OSRS-Fate-Locked', sentAt });
    expect(event.releases).toHaveLength(1);
    const summary = event.releases[0];
    expect(summary).toMatchObject({ id: batch[0].id, date: batch[0].date, title: 'Fate Locked tracker update' });
    expect(summary.sections.changed).toHaveLength(6);
    expect(summary.sections.changed.at(-1)).toMatchObject({
      text: expect.stringContaining('49 notes'),
      link: { href: 'https://nubles.github.io/OSRS-Fate-Locked/#whats-new-' + batch[0].id },
    });
    expect(JSON.stringify(batch)).toBe(original);
  });

  it('takes a highlight from each entry before a second from the same entry', () => {
    const first = { ...release('first'), sections: { fixed: ['first fix'], added: ['new activity'], balance: ['key cost'] } };
    const second = { ...release('second'), sections: { changed: ['settings moved'], added: ['new route'] } };
    const { changed } = whatsNewEvent([first, second], sentAt).releases[0].sections;
    expect(changed.slice(0, -1)).toEqual(['new activity', 'new route', 'key cost', 'settings moved', 'first fix']);
  });

  it('counts notes beyond the old ten-entry limit and uses a stable retry key', () => {
    const updates = Array.from({ length: 14 }, (_, index) => release('entry-' + index));
    const previous = new Set(['entry-0', 'entry-2']);
    const summary = whatsNewEvent(updates, sentAt, previous).releases[0];
    expect(summary.id).toBe('entry-1');
    expect(summary.sections.changed.at(-1).text).toContain('12 notes');
    expect(whatsNewEvent(updates, '2026-12-01T00:00:00Z', previous).releases).toEqual([summary]);
  });

  it('ignores edits to previously announced IDs and entries before announcements began', () => {
    const previous = { ...release('previous'), title: 'Clarified wording' };
    const old = { ...release('old'), date: '2026-10-08' };
    expect(whatsNewEvent([previous, old], sentAt, new Set(['previous'])).releases).toEqual([]);
    expect(whatsNewEvent([], sentAt).releases).toEqual([]);
  });

  it('keeps a single entry’s title, folds duplicate text and keeps long linked notes in the app', () => {
    const note = { text: 'a'.repeat(600), link: { label: 'Details', href: 'https://example.com/' + 'b'.repeat(450) } };
    const entry = { ...release('one'), title: 'A new route', sections: { added: [note, note], fixed: ['Access corrected'] } };
    const [summary] = whatsNewEvent([entry], sentAt).releases;
    expect(summary.title).toBe(entry.title);
    expect(summary.sections.changed.slice(0, -1)).toEqual([entry.title, 'Access corrected']);
    expect(JSON.stringify(summary).length).toBeLessThan(1500);
    expect(entry.sections.added[0].link).toEqual(note.link);
  });
});
