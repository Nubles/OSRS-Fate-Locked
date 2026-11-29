/**
 * Classifies the real shops found in the chunk dataset ("Lumbridge General
 * Store", "Aaron's Archery Appendages", …) into the Merchants table's
 * categories ('General Stores', 'Archery Shops', …) so the Merchants section
 * can show which concrete shops a category unlock actually grants — and
 * where they are.
 *
 * Exact overrides cover shops whose names are misleading or too vague to
 * classify safely. Ordered keyword rules then handle the ordinary cases
 * (specific before generic, e.g. pickaxe→Mining before axe→Axe).
 */
const SHOP_CATEGORY_OVERRIDES: Record<string, string> = {
  'mage arena shop': 'Magic Shops', // Resource catalogue alias for Lundail's arena-side rune shop.
  "martin thwait's lost and found": 'Claw Shops',
  "quartermaster's stores": 'Halberd Shops',
  // Armour shops whose names do not reveal their actual speciality. A shop
  // with mixed stock goes to the category more than half of its stock
  // belongs to; where no category has that, to the game's own type for the
  // shop, its minimap icon or else the wiki's speciality for it (owner call
  // U2). The few items such a shop alone sells are marked in ONLY_SHOP_SOURCE.
  'armour shop (jatizso)': 'Platebody Shops', // a full mithril set; Platebody shop icon
  "blair's armour": 'Chainbody Shops', // three each of chainbodies, platelegs, plateskirts and med helms; Chainbody shop icon
  "myths' guild armoury": 'Platebody Shops', // a dragon metal shard and a shield half; Platebody shop icon
  'quality armour shop': 'Chainbody Shops', // four chainbodies and three med helms
  "reldak's leather armour": 'Archery Shops', // frog-leather, ranged armour as at Aaron's
  "scavvo's rune store": 'Chainbody Shops', // no icon; the wiki calls it a chainmail shop
  "seddu's adventurer's store": 'Platelegs Shops', // Platelegs shop icon
  "sir tiffy cashien (recruitment drive)": 'Platebody Shops',
  "sir tiffy cashien (the slug menace)": 'Platebody Shops',
  "valaine's shop of champions": 'Platebody Shops',

  // Specific equipment shops hidden behind generic or misleading names.
  'armoury': 'Sword Shops', // 2h swords, axes and archery gear, none of them half; Sword shop icon
  "ava's odds and ends": 'Archery Shops',
  "brian's battleaxe bazaar": 'Axe Shops',
  "fairy fixit's fairy enchantment": 'Magic Shops',
  "filamina's wares": 'Staff Shops',
  "gaius' two handed shop": 'Sword Shops',
  'lumbridge blacksmith': 'Sword Shops',
  'gulluck and sons': 'Weapon Shops',
  "happy heroes' h'emporium": 'Weapon Shops',
  "imia's supplies": 'Hunter Shops',
  "iorwerth's arms": 'Weapon Shops',
  'irksol (shop)': 'Gem Shops',
  "iwan's maces": 'Mace Shops',
  'jukat (shop)': 'Sword Shops',
  'magic guild store (runes and staves)': 'Magic Shops',
  "miltog's lamps": 'Candle Shops',
  "neitiznot supplies": 'Crafting Shops',
  "perry's chop-chop shop": 'Axe Shops',
  "skulgrimen's battle gear": 'Helmet Shops',
  "spike's spikes": 'Mace Shops',
  "thirus urkar's fine dynamite store": 'Mining Shops',
  "thyria's wares": 'Magic Shops',
  'warrior guild armoury': 'Weapon Shops',
  "~ uglug's stuffsies ~": 'Archery Shops',

  // Shops whose names said one thing and whose stock another (accuracy audit,
  // S1 to S10): the rune shops sold Law, Nature, Blood and Soul runes under
  // Food Shops and General Stores, and the obsidian and vampyre weapons were
  // General Stores stock.
  'the runic emporium': 'Magic Shops',
  "regath's wares": 'Magic Shops',
  "efaritay's supplies": 'Weapon Shops',
  "ivan's supplies": 'Weapon Shops',
  "old man ral's supplies": 'Weapon Shops', // Ivan's stock, once Ivan leaves (The Blood Moon Rises)
  "tzhaar-hur-tel's equipment store": 'Weapon Shops',
  "tzhaar-hur-zal's equipment store": 'Weapon Shops',
  // The only shop with yew bows sells nothing but bows and arrows.
  "sian's ranged weaponry": 'Archery Shops',

  // Ore-only sellers use the dedicated Ore Merchants unlock; tool and
  // dynamite sellers remain Mining Shops.
  'deepfin point ore exchange': 'Ore Merchants',
  'ore seller': 'Ore Merchants',
  'ore store': 'Ore Merchants',
  'port roberts ore stall': 'Ore Merchants',

  // Food, fishing, and service shops with non-descriptive proper names.
  "construction supplies": 'Sawmill Operators',
  "henderson's catch of the day": 'Fishing Shops',
  "keepa kettilon's store": 'Food Shops',
  "keldagrim's best bread": 'Food Shops',
  "kenelme's wares": 'Food Shops',
  "lovecraft's tackle": 'Fishing Shops',
  'shop of distaste': 'Vegetable Shops',
  'the shrimp and parrot': 'Food Shops',
  "yarnio's baked goods": 'Food Shops',

  // These are pubs despite words such as Ore, Arrow, Sanctum, Arms, Pickaxe or Axe.
  'beach cocktails': 'Bars & Inns',
  'falador party room': 'Bars & Inns',
  'garlic cocktail supply': 'Bars & Inns',
  "king's axe inn": 'Bars & Inns',
  "myreque's rest": 'Bars & Inns',
  'the lost pickaxe': 'Bars & Inns',
  'stick your ore inn': 'Bars & Inns',
  "sunlight's sanctum": 'Bars & Inns',
  'the crypt': 'Bars & Inns',
  'the deeper lode': 'Bars & Inns',
  "the esoterican arms": 'Bars & Inns',
  'the flaming arrow': 'Bars & Inns',
  "the haymaker's arms": 'Bars & Inns',
  // Pubs whose names have no pub word: the Hunter Guild's cavern and Port Phasmatys' inn.
  'the burrow': 'Bars & Inns',
  'the green ghost': 'Bars & Inns',

  // Currency/reward exchanges and ordinary clothing shops must not be
  // inferred from words such as Hunter, Stuff, Wares, or Cape.
  'bounty hunter store': 'Reward Shops',
  'forestry shop': 'Reward Shops',
  "honest jimmy's house of stuff": 'Reward Shops',
  'mysterious hallowed goods': 'Reward Shops',
  "prospector percy's nugget shop": 'Reward Shops',
  // The Guardians of the Rift reward shop, and the only shop with the ring of the elements.
  'temple supplies': 'Reward Shops',
  "worm tongue's wares": 'Reward Shops',
  // Shops that take an activity's own currency are Reward Shops whatever they sell, and
  // also need the activity's unlock where the app has one (owner call U1;
  // data/sources/shop-overrides.json): mermaid's tears, unidentified minerals, Volcanic
  // Mine points, trading sticks and molch pearls.
  "mairin's market": 'Reward Shops',
  'mining guild mineral exchange': 'Reward Shops',
  "petrified pete's ore shop": 'Reward Shops',
  "gabooty's tai bwo wannai cooperative": 'Reward Shops',
  "gabooty's tai bwo wannai drinky store": 'Reward Shops',
  "alry the angler's angling accessories": 'Reward Shops',
  // Stardust, barronite shards and spirit flakes.
  "dusuri's star shop": 'Reward Shops',
  // Marks of grace from the rooftop courses (wiki rev 15310506), the only shop with graceful.
  // No unlock covers the courses, so Reward Shops alone opens it (owner call, 2 October 2026).
  "grace's graceful clothing": 'Reward Shops',
  "ramarno's shard exchange": 'Reward Shops',
  "flakes 'n' flotsam": 'Reward Shops',
  'beach kit': 'Clothes Shops',
  "darren's wilderness cape shop": 'Clothes Shops',
  "edmond's wilderness cape shop": 'Clothes Shops',
  "edward's wilderness cape shop": 'Clothes Shops',
  "ian's wilderness cape shop": 'Clothes Shops',
  "larry's wilderness cape shop": 'Clothes Shops',
  'mythical cape store': 'Clothes Shops',
  "neil's wilderness cape shop": 'Clothes Shops',
  "richard's wilderness cape shop": 'Clothes Shops',
  "sam's wilderness cape shop": 'Clothes Shops',
  "simon's wilderness cape shop": 'Clothes Shops',
  "trader sven's black-market goods": 'Clothes Shops',
  "where wyrmscraig's wear wares were": 'Clothes Shops',
  // Elven clothing and a crystal crown in Prifddinas; Clothes shop icon (wiki rev 15294630).
  "lliann's wares": 'Clothes Shops',
  "william's wilderness cape shop": 'Clothes Shops',
  "yrsa's accoutrements": 'Clothes Shops',

  // Escape crystals for coins at the Theatre of Blood's entrance: no specialist sells them.
  'mysterious stranger (shop)': 'General Stores',

  // The Culinaromancer's Chest has stock snapshots for each RFD stage.
  "culinaromancer's chest": 'Cooking Shops',
  "culinaromancer's chest#food": 'Food Shops',
};

const RULES: [RegExp, string][] = [
  // ── Reward / minigame shops (check first; "… Cape Shop"/"… Store" would
  //    otherwise fall through to generic rules) ─────────────────────────────
  [/reward|ticket exchange|cape (shop|store)|arena (store|rewards)|last shopper|research exchange|\bleagues\b|pvp arena|\bsanctum\b|sir tiffy|dom onion|soul wars|party room/i, 'Reward Shops'],
  // ── Specific weapon / armour / tool types ──────────────────────────────
  [/^(?:Durrik's Goods|Gunslik's Assorted Items)$/i, 'General Stores'],
  [/general store/i, 'General Stores'],
  [/pickaxe/i, 'Mining Shops'],
  [/crossbow/i, 'Crossbow Shops'],
  [/scimitar/i, 'Scimitar Shops'],
  [/halberd/i, 'Halberd Shops'],
  [/warhammer|war hammer/i, 'Warhammer Shops'],
  [/\bclaws?\b/i, 'Claw Shops'],
  [/plateskirt|super skirt|\bskirt\b/i, 'Plateskirt Shops'],
  [/platelegs|armoured legs/i, 'Platelegs Shops'],
  [/platebody|plate ?mail|\barmoury?\b|armoured|oziach/i, 'Platebody Shops'],
  [/chainbody|chainmail|chain mail/i, 'Chainbody Shops'],
  [/helmet|\bhelm\b|brain bucket/i, 'Helmet Shops'],
  [/shield/i, 'Shield Shops'],
  [/\bmace\b/i, 'Mace Shops'],
  [/staff|staves/i, 'Staff Shops'],
  [/sword|\bblades?\b/i, 'Sword Shops'],
  [/archery|\bbows?\b|javelin|\bspears?\b|throwing|ranging|\barrow\b/i, 'Archery Shops'],
  [/magic|rune (shop|store)|runes/i, 'Magic Shops'],
  [/\baxes?\b/i, 'Axe Shops'],
  // ── Generic weapons (after the specific weapon types above) ─────────────
  [/weapon|battle (gear|bazaar|axe)|two.?handed|weaponry|battleaxe|chop-chop|accoutrements|shop of champions|\bspikes?\b|cannonball|multicannon|cannon parts|dynamite|blacksmith|smith'?s shop/i, 'Weapon Shops'],
  // ── Provisions & trades ─────────────────────────────────────────────────
  [/fish|angler/i, 'Fishing Shops'],
  [/vegetable|\bveg\b/i, 'Vegetable Shops'],
  [/spice/i, 'Spice Shops'],
  [/wine/i, 'Wine Traders'],
  [/kebab/i, 'Kebab Sellers'],
  [/silk/i, 'Silk Shops'],
  [/silver/i, 'Silver Shops'],
  [/gold exchange|jewel/i, 'Jewellery Shops'],
  [/amulet/i, 'Amulet Shops'],
  [/\bgems?\b/i, 'Gem Shops'],
  [/herb|apothecary|potion/i, 'Herblore Shops'],
  [/\bdyes?\b/i, 'Dye Shops'],
  [/candle|lantern/i, 'Candle Shops'],
  [/\bfurs?\b|fur trader/i, 'Fur Traders'],
  [/hunter|hunting/i, 'Hunter Shops'],
  [/garden cent(re|er)|farm|seed/i, 'Farming Shops'],
  [/slayer/i, 'Slayer Equipment'],
  [/stonemason|stonecutter|stone (mason|cutter)/i, 'Stonemasons'],
  [/sawmill|lumber/i, 'Sawmill Operators'],
  [/builders merchant|estate agent|razmire/i, 'Real Estate Agents'],
  [/tanner|tannery|leather/i, 'Tanners'],
  [/taxiderm|stuffed (head|animal)/i, 'Taxidermists'],
  [/decant/i, 'Decanters'],
  [/lost property|lost and found/i, 'Lost Property'],
  [/pet shop|\bpets\b/i, 'Pet Shops'],
  [/mining|\bores?\b|\blode\b/i, 'Mining Shops'],
  [/\brope\b|craft/i, 'Crafting Shops'],
  [/clothes|clothing|fashion|tailor|seamstress|haberdash|cloth store|\bstyles\b/i, 'Clothes Shops'],
  [/cook/i, 'Cooking Shops'],
  [/meat|\bpie\b|pizza|bake stall|\bchocs?\b|catch of the day|restaurant|food|grocer|bakery|baker|emporium|karambwan|tea sho/i, 'Food Shops'],
  // ── Pubs / taverns (themed names that lack a bar keyword) ───────────────
  [/\b(inn|pub|tavern|bar)\b|brewery|alehouse|\brum\b|drinky|sheared ram|rolling tide|shrimp and parrot|toad and chicken|cloak and stagger|hair of the dog|rat ?& ?bat|old nite|windbreaker|forester'?s arms|big heist lodge|dead man'?s chest|golden field|atlazora|legless faun|harpoon joe|distaste|flaming arrow/i, 'Bars & Inns'],
  // ── General stores (broad catch-all; runs last so specifics win) ────────
  [/general|supplies|wares\b|adventur|eclectic|sundries|odds and ends|\bstuff\b|trading post|\btrader\b|discount|black.?market|bargains|duty free|exotic|wandering merchant|the merchant|village shop|quartermaster|bartering|produce|\bstores?\b|stuffsies|construction|forestry|shipyard|jungle store|handmade|of useful items|lighthouse|shantay|cooperative|gabooty|little shop|and sons|\bmunty\b|horace/i, 'General Stores'],
];

export const classifyShop = (shopName: string): string | null => {
  const normalizedName = shopName.trim().toLowerCase();
  const normalizedVariant = normalizedName.replace(/\.$/, '');
  const normalizedBase = normalizedName.replace(/#.*$/, '').replace(/\.$/, '');
  const override = SHOP_CATEGORY_OVERRIDES[normalizedVariant]
    ?? SHOP_CATEGORY_OVERRIDES[normalizedBase];
  if (override) return override;
  for (const [re, category] of RULES) {
    if (re.test(shopName)) return category;
  }
  return null;
};

/**
 * Items a mixed-stock armour shop is the only shop to sell, though they are
 * not of its category's kind: they are bought with the shop's category, and
 * the shop directory says so (owner call U2). Keyed by lowercase shop name.
 */
export const ONLY_SHOP_SOURCE: Readonly<Record<string, readonly string[]>> = {
  "scavvo's rune store": ['Rune shortsword'],
  "seddu's adventurer's store": ['Black med helm'],
};

/** The items only this shop sells, as ONLY_SHOP_SOURCE marks them. */
export const onlyShopSource = (shopName: string): readonly string[] =>
  ONLY_SHOP_SOURCE[shopName.trim().toLowerCase().replace(/#.*$/, '').replace(/\.$/, '')] ?? [];
