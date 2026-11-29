# Equipment catalogue and RuneLite permissions

The app ships a fixed snapshot of the OSRS Wiki DPS calculator's equipment
data. `data/equipmentCatalogue.ts` records the upstream Git blob, capture date,
raw SHA-256 fingerprint, expected item count, and normalization version. The
public asset filename includes the upstream blob so a browser cannot silently
reuse another release's asset. The source test checks its complete byte hash.

Source: [WeirdGloop equipment data](https://github.com/weirdgloop/osrs-dps-calc/blob/main/cdn/json/equipment.json).
Item facts and images originate from the [Old School RuneScape Wiki](https://oldschool.runescape.wiki/).

The 29 November 2026 review matched all 5,100 IDs to [the source revision](https://github.com/weirdgloop/osrs-dps-calc/blob/69eb3b45194c34c35a7f6aa976baea4f9b925ac4/cdn/json/equipment.json).
It adds 40 IDs and changes 131 retained records, including the shortsword names.
The 376 IDs removed upstream were shipment crates with no combat bonuses. They
were unavailable in the combat picker. Existing equipment retains its numeric
identity, including the renamed shortswords.

All item IDs remain available to local loadouts and damage tools. Only items
with a reviewed tier appear in either RuneLite permission map.
`utils/equipmentReviewTiers.ts` (`reviewedTier`) decides it: the named and
material rules in `utils/gearTiers.ts` first, then the Fate placements
(`PLACED`) and Wiki wield levels (`WIELD_LEVELS`) in `data/equipmentReview.ts`.
Every catalogue item with bonuses has a reviewed tier
(`data/equipmentReview.test.ts` fails when a catalogue update brings one that
does not); only zero-bonus items keep a clearly labelled local estimate. Their
omitted IDs mean unknown/no equipment warning in both legacy and v4 plugin
consumers; an estimate is never exported as a definitive lock.

The additive `rules.equipmentCatalogue` metadata reports source identity and
local/reviewed/estimated ID counts. Older plugins can ignore this metadata
because the permission maps already exclude estimates.

Caches must match the shipped source and normalization version. Existing
unfingerprinted caches can preserve the offline gear display while the asset
is unavailable, but export no equipment permissions. A successful load or
page reload restores reviewed permissions from the shipped asset. Profile
saves and equipped IDs are never rewritten during this migration.

To update the source, capture the complete upstream JSON, record its Git blob
and SHA-256, and add the asset under the corresponding fingerprinted name.
Update the metadata and full-catalogue test import together. Review family
and permission changes before release; do not restore a mutable `main` fetch.
Increment the normalization version if cache units or fields change.

The Vanilla relay size regression uses the actual catalogue and chunk data,
checks the complete JSON request envelope with at least 16 KiB spare, and
passes it through the Worker handler using local mock storage.
