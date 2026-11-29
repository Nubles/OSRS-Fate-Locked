/**
 * Release-pinned OSRS Wiki DPS-calculator equipment snapshot. Updating this
 * catalogue is a reviewed source-data change, never a browser-time main fetch.
 * Source: https://github.com/weirdgloop/osrs-dps-calc/blob/main/cdn/json/equipment.json
 * Item facts and images originate from https://oldschool.runescape.wiki/.
 */
export const EQUIPMENT_CATALOGUE = {
  asset: 'equipment-catalogue.455eaf8564c99dc955d536143828453f60d74694.json',
  sourceBlob: '455eaf8564c99dc955d536143828453f60d74694',
  sha256: '15396054b2e3cb4c964e0ae8f6d76cc9ccc63cf3844c1f5ebac7dbf361a41359',
  capturedAt: '2026-11-29',
  itemCount: 5100,
  // Change when the normalized cache shape/units change, even with the same source.
  normalizationVersion: 1,
} as const;

export const EQUIPMENT_CACHE_SOURCE = `${EQUIPMENT_CATALOGUE.sha256}:${EQUIPMENT_CATALOGUE.normalizationVersion}`;

/** Additive v4 metadata; older plugins safely ignore it and use reviewed maps. */
export interface EquipmentPermissionCoverage {
  source: string | null;
  status: 'pinned' | 'legacy-cache' | 'unavailable';
  localItemCount: number;
  reviewedItemCount: number;
  estimatedItemCount: number;
}
