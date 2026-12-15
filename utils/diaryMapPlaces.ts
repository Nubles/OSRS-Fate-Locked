import type { DiaryLocationRequirement, DiaryTask } from '../data/diaryTasks';

/** Map links for a choice are ways to satisfy one requirement. Keep them
 * separate from places the player needs regardless of the route. */
export function diaryMapGroups(task: DiaryTask) {
  const seen = new Set<string>();
  const first = (key: string) => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const group = (heading: string | undefined, regions: string[], locations: DiaryLocationRequirement[]) => ({
    heading,
    optional: heading !== undefined,
    regions: regions.filter(first),
    locations: locations.filter(location =>
      first(location.label + '|' + location.chunkOptions.map(({ cx, cy }) => `${cx},${cy}`).join(' '))),
  });
  const ways = task.oneOf ?? [];
  return [
    group(undefined, task.regions ?? [], task.locations ?? []),
    group('Area options', task.anyOfRegions ?? [], []),
    group(task.oneOfLabel ? `${task.oneOfLabel} sources` : 'Route options',
      ways.flatMap(way => way.regions ?? []), ways.flatMap(way => way.locations ?? [])),
  ].filter(entry => entry.regions.length || entry.locations.length);
}
