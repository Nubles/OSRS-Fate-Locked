// Discord gets one short release per Pages deployment. The tracker renders the
// complete CHANGELOG_RELEASES independently. The newest included entry's id
// is also the existing bot's channel-history key if a delivery is retried.
export const REPOSITORY = 'Nubles/OSRS-Fate-Locked';

const FIRST_ANNOUNCED_DATE = '2026-10-09';
const TRACKER_URL = 'https://nubles.github.io/OSRS-Fate-Locked/';
const MAX_HIGHLIGHTS = 5;
const SECTION_PRIORITY = ['added', 'balance', 'changed', 'fixed'];

export const whatsNewEvent = (releases, sentAt = new Date().toISOString(), announcedIds = new Set()) => {
  const event = { type: 'whats_new', repository: REPOSITORY, sentAt, releases: [] };
  const updates = releases.filter(entry => entry.date >= FIRST_ANNOUNCED_DATE && !announcedIds.has(entry.id));
  if (updates.length === 0) return event;

  const entries = updates.map(entry => SECTION_PRIORITY.flatMap(section => entry.sections[section] ?? [])
    .map(note => {
      const text = typeof note === 'string' ? note : note.text;
      // Older entries can be long. Use the author's title rather than cut a
      // requirement or exception off mid-sentence. Full links stay in the app.
      return text.length <= 240 ? text : entry.title;
    }));
  // Give each entry a turn before taking a second highlight from one entry.
  const highlights = new Set();
  const longest = Math.max(...entries.map(notes => notes.length));
  for (let index = 0; index < longest && highlights.size < MAX_HIGHLIGHTS; index++) {
    for (const notes of entries) {
      if (notes[index]) highlights.add(notes[index]);
      if (highlights.size === MAX_HIGHLIGHTS) break;
    }
  }

  const { id, title, date } = updates[0];
  const count = entries.reduce((total, notes) => total + notes.length, 0);
  const fullNotes = {
    text: count > highlights.size
      ? `Read all ${count} notes in the tracker.`
      : 'Read the full notes in the tracker.',
    link: { label: 'Open What’s New', href: `${TRACKER_URL}#whats-new-${id}` },
  };
  event.releases.push({
    id, date,
    title: updates.length === 1 ? title : 'Fate Locked tracker update',
    sections: { changed: [...highlights, fullNotes] },
  });
  return event;
};
