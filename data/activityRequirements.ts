// Access requirements (skill levels + quests) for Activities & Utility content.
//
// Surfaced on activity cards next to the region tag so a player can see, at a
// glance, what gates an activity: the quest(s) and skill level(s) actually
// required to access/fight it. Recommended (not required) levels are NOT listed
// here — only hard gates. Newer (2024-2026) bosses were verified against the
// OSRS Wiki; classic content from well-established requirements.
//
// Hard gates use structured fields; notes are descriptive only.

import { ACTIVITY_ACCESS_AREAS, ACTIVITY_AREA_QUESTS } from './activityAccess';
import { ACTIVITY_CHUNKS, GATED_ENTRANCE_CHUNKS } from './activityChunks';
import type { QuestProgressRequirement } from './questProgress';

export interface ActivityReq {
  /** Hard skill-level gates, e.g. { Slayer: 91 }. */
  skills?: Record<string, number>;
  /** Required quests (canonical OSRS names; match QUEST_DATA where possible). */
  quests?: string[];
  /** Named areas that must be reachable in the selected game mode. */
  requiredAreas?: string[];
  /** Chunked mode only: the entrance chunks ("cx,cy"), one of which must be owned. Replaces requiredAreas there. */
  requiredChunks?: string[];
  /** The place's name when a way in carries its own requirement (Chunked gated ways, Vanilla ACTIVITY_AREA_QUESTS). */
  entrance?: string;
  /** Minimum real OSRS combat level. */
  combatLevel?: number;
  /** Minimum real OSRS total level. */
  totalLevel?: number;
  questPoints?: number;
  warriorsGuildEntry?: boolean;
  /** Explicitly incomplete access metadata must not imply readiness. */
  unverified?: boolean;
  /** External progress a player must explicitly confirm after machine gates pass. */
  manualRequirements?: string[];
  questProgress?: QuestProgressRequirement[];
  /** One complete route is sufficient, including manual external checks. */
  oneOf?: Array<{ skills?: Record<string, number>; diaries?: string[]; manualRequirements?: string[] }>;
  /** Any gate that isn't a skill/quest. */
  note?: string;
}

const GOD_WARS_ENTRY = ['Unlocked God Wars Dungeon access through Troll Stronghold progress (defeated Dad), or the Easy Combat Achievement hilt teleport; entry also requires 60 Strength or Agility and a rope for first entry'];
// One fee covers Callisto's Den, Hunter's End, the Skeletal Tomb, Vet'ion's Rest, the Silk Chasm and the Web Chasm.
const WILDERNESS_LAIR_FEE = "Entry costs 50,000 coins, taken from the bank if not carried; one fee covers all six Wilderness boss lairs.";
const GOD_WARS_CHAMBER = 'Meet this faction’s kill-count requirement for your Combat Achievement tier, or use an ecumenical key';

export const ACTIVITY_REQUIREMENTS: Record<string, ActivityReq> = {
  // ===== Bosses & Raids =====================================================
  'Tombs of Amascut': { quests: ['Beneath Cursed Sands'] },
  // Released 20 October 2026; the Wiki lists While Guthix Sleeps as its only requirement.
  'The Fractured Archive': { quests: ['While Guthix Sleeps'] },
  'The Gauntlet': { quests: ['Song of the Elves'] },
  'Nex': {
    skills: { Strength: 70, Agility: 70, Ranged: 70, Hitpoints: 70 },
    // The Frozen Door miniquest asks for Desert Treasure I.
    quests: ['Desert Treasure I'],
    manualRequirements: [...GOD_WARS_ENTRY, 'Completed The Frozen Door miniquest with a frozen key from all four generals', 'Meet the Ancient Prison kill-count requirement for your Combat Achievement tier, or use an ecumenical key'],
  },
  'General Graardor': { skills: { Strength: 70 }, manualRequirements: [...GOD_WARS_ENTRY, 'Bring a hammer (or a dragon warhammer or elder maul) to enter the Bandos stronghold', GOD_WARS_CHAMBER] },
  'Commander Zilyana': { skills: { Agility: 70 }, manualRequirements: [...GOD_WARS_ENTRY, 'Bring two ropes on your first visit to the Saradomin encampment', GOD_WARS_CHAMBER] },
  "Kree'arra": { skills: { Ranged: 70 }, manualRequirements: [...GOD_WARS_ENTRY, 'Wield a crossbow with a mith grapple to reach the Armadyl encampment', GOD_WARS_CHAMBER] },
  "K'ril Tsutsaroth": { skills: { Hitpoints: 70 }, manualRequirements: [...GOD_WARS_ENTRY, GOD_WARS_CHAMBER] },
  'Abyssal Sire': {
    skills: { Slayer: 85 },
    manualRequirements: ['Abyssal demon Slayer task or Abyssal Sire boss task.'],
    oneOf: [
      { manualRequirements: ['Reached the Abyssal Nexus through fairy ring DIP'] },
      { manualRequirements: ['Reached the Abyss through the Mage of Zamorak in the Wilderness'] },
    ],
  },
  'Alchemical Hydra': { skills: { Slayer: 95 }, manualRequirements: ['Hydra Slayer task or Alchemical Hydra boss task; Karuulm Slayer Dungeon.'] },
  'Cerberus': { skills: { Slayer: 91 }, manualRequirements: ['Hellhound Slayer task or Cerberus boss task.'] },
  'Grotesque Guardians': { skills: { Slayer: 75 }, quests: ['Priest in Peril'], manualRequirements: ['Permanently unlocked the Slayer Tower roof using a brittle key', 'An active gargoyle or Grotesque Guardians boss Slayer task'] },
  'Kraken': { skills: { Slayer: 87 }, manualRequirements: ['Cave kraken Slayer task or Kraken boss task.'] },
  'Thermonuclear Smoke Devil': { skills: { Slayer: 93 }, manualRequirements: ['Smoke devil Slayer task or Thermonuclear smoke devil boss task.'] },
  'Araxxor': { skills: { Slayer: 92 }, quests: ['Priest in Peril'], manualRequirements: ['Araxyte/spider Slayer task or boss task.'] },
  'Skotizo': { manualRequirements: ['Summoned with a Dark totem in the Catacombs of Kourend.'] },
  'Vorkath': { quests: ['Dragon Slayer II'] },
  // The boss has no skill gate of its own; these levels belong to Perilous Moons (owner call, 7 October 2026).
  'Moons of Peril': { quests: ['Perilous Moons'], note: 'Repeatable boss access after completing Perilous Moons.' },
  'Duke Sucellus': { quests: ['Desert Treasure II'] },
  'The Leviathan': { quests: ['Desert Treasure II'] },
  'The Whisperer': { quests: ['Desert Treasure II'] },
  'Vardorvis': { quests: ['Desert Treasure II'] },
  'Barrows Brothers': { quests: ['Priest in Peril'], questProgress: [{ quest: 'His Faithful Servants', label: 'Started His Faithful Servants, which lets you dig into the crypts' }] },
  // Morytania needs Priest in Peril, as for Barrows and Araxxor.
  'Theatre of Blood': { quests: ['Priest in Peril'] },
  'The Nightmare': { quests: ['Priest in Peril'] },
  'Deranged Archaeologist': { quests: ['Bone Voyage'] },
  'Giant Mole': { manualRequirements: ['Dig into a mole hill with a spade, carrying a light source unless the Fire of Eternal Light is lit'] },
  'Kalphite Queen': { manualRequirements: ['Bring two ropes for the Kalphite Lair (the Hard Desert Diary keeps them tied once placed)'] },
  'Sarachnis': { manualRequirements: ['Bring a slash weapon or a knife to cut the webs, or wear Aranea boots'] },
  'Dagannoth Kings': { manualRequirements: ['Bring another player, or a pet rock and a rune thrownaxe, or use the 85 Agility shortcut on Waterbirth Island'] },
  'Hespori': { skills: { Farming: 65 } },
  // Coral nursery (patch): the nurseries open after Troubled Tortugans.
  'Coral Nursery': { quests: ['Troubled Tortugans'], manualRequirements: ['Dive with a diving apparatus and fishbowl helmet, or a Medallion of the deep.'] },
  'Phantom Muspah': { quests: ['Secrets of the North'] },
  'Zulrah': { quests: ['Regicide'] },
  'Wintertodt': { skills: { Firemaking: 50 } },
  'Tempoross': { skills: { Fishing: 35 } },
  'Zalcano': { skills: { Mining: 70, Smithing: 70 }, quests: ['Song of the Elves'] },
  'Tormented Demons': { quests: ['While Guthix Sleeps'] },
  'Amoxliatl': { quests: ['The Heart of Darkness'] },
  'Yama': { quests: ['A Kingdom Divided'] },
  'Doom of Mokhaiotl': { quests: ['The Final Dawn'] },
  'Gemstone Crab': { quests: ['Children of the Sun'] },
  'Shellbane Gryphon': { skills: { Slayer: 51 }, quests: ['Troubled Tortugans'], manualRequirements: ['Gryphon Slayer task or Shellbane gryphon boss task.'] },
  'The Mad Angel': { quests: ['Fallen From Grace'], requiredAreas: ['Wyrmscraig'] },
  'Mimic': { manualRequirements: ['Opted in at the strange casket in Watson’s house', 'Obtained a Mimic from an elite or master reward casket'] },

  "Calvar'ion": { oneOf: [{ diaries: ['Wilderness Hard'] }, { manualRequirements: ["Have an active Vet'ion boss Slayer task (a skeleton task does not qualify)"] }], note: WILDERNESS_LAIR_FEE },
  'Artio': { oneOf: [{ diaries: ['Wilderness Hard'] }, { manualRequirements: ['Have an active Callisto boss Slayer task (a bear task does not qualify)'] }], note: WILDERNESS_LAIR_FEE },
  'Spindel': { oneOf: [{ diaries: ['Wilderness Hard'] }, { manualRequirements: ['Have an active Venenatis boss Slayer task (a spider task does not qualify)'] }], note: WILDERNESS_LAIR_FEE },
  // The big three's lairs ask for the Medium diary instead of the Hard one.
  'Callisto': { oneOf: [{ diaries: ['Wilderness Medium'] }, { manualRequirements: ['Have an active Callisto boss Slayer task (a bear task does not qualify)'] }], note: WILDERNESS_LAIR_FEE },
  'Venenatis': { oneOf: [{ diaries: ['Wilderness Medium'] }, { manualRequirements: ['Have an active Venenatis boss Slayer task (a spider task does not qualify)'] }], note: WILDERNESS_LAIR_FEE },
  "Vet'ion": { oneOf: [{ diaries: ['Wilderness Medium'] }, { manualRequirements: ["Have an active Vet'ion boss Slayer task (a skeleton task does not qualify)"] }], note: WILDERNESS_LAIR_FEE },
  // B-4: the Maggot King can only be killed after The Blood Moon Rises.
  'Maggot King': { quests: ['The Blood Moon Rises'] },
  'Obor': { manualRequirements: ['Permanently unlocked Obor’s lair using a giant key (first access only)'] },
  'Bryophyta': { manualRequirements: ['Permanently unlocked Bryophyta’s lair using a mossy key (first access only)'] },

  // ===== Guilds =============================================================
  "Champions' Guild": { questPoints: 32, requiredAreas: ['Varrock'], note: 'South of Varrock.' },
  "Cooks' Guild": { skills: { Cooking: 32 }, note: "Wear a chef's hat or golden chef's hat, Cooking cape or hood, Max cape or hood, or Varrock armour 3 or 4 to enter." },
  'Crafting Guild': { skills: { Crafting: 40 }, note: 'Wear a brown or golden apron, Crafting cape or Max cape to enter by the door.' },
  'Mining Guild': { skills: { Mining: 60 } },
  'Prayer Guild': { skills: { Prayer: 31 }, note: 'Edgeville Monastery chapel.' },
  'Farming Guild': { skills: { Farming: 45 }, requiredAreas: ['Farming Guild'], note: 'Tiered access: 45 / 65 / 85 Farming.' },
  'Fishing Guild': { skills: { Fishing: 68 } },
  "Heroes' Guild": { quests: ["Heroes' Quest"] },
  'Hunter Guild': { skills: { Hunter: 46 }, quests: ['Children of the Sun'], note: 'Guild services require 46 Hunter; the exterior bank chest is unrestricted.' },
  "Legends' Guild": { quests: ["Legends' Quest"] },
  "Myths' Guild": { quests: ['Dragon Slayer II'] },
  'Ranging Guild': { skills: { Ranged: 40 } },
  // The Guilds row is the hideout (free; its wall safes need 50 Thieving). The Minigames
  // table reads MINIGAME_REQUIREMENT_OVERRIDES for the maze.
  "Rogues' Den": { note: 'Free entry; the wall safes need 50 Thieving, the maze 50 Thieving and 50 Agility.' },
  "Servants' Guild": { skills: { Construction: 20 }, note: 'Hire household servants (Construction).' },
  "Warriors' Guild": {
    warriorsGuildEntry: true,
    requiredAreas: ["Warriors' Guild"],
    note: '99 Attack or Strength, or 130 combined.',
  },
  "Wizards' Guild": { skills: { Magic: 66 } },
  'Woodcutting Guild': { skills: { Woodcutting: 60 } },

  // ===== Arcana (spellbooks & prayers) ======================================
  'Ancient Magicks': { quests: ['Desert Treasure I'] },
  'Lunar Spellbook': { quests: ['Lunar Diplomacy'] },
  'Arceuus Spellbook': { note: 'Talk to Tyss at the Dark Altar north of Arceuus, or use a dark altar in your house.' },
  'Piety': { skills: { Prayer: 70, Defence: 70 }, quests: ["King's Ransom"], manualRequirements: ['Knight Waves training grounds.'] },
  'Rigour': { skills: { Prayer: 74, Defence: 70 }, manualRequirements: ['Unlocked Rigour using a dexterous prayer scroll'] },
  'Augury': { skills: { Prayer: 77, Defence: 70 }, manualRequirements: ['Unlocked Augury using an arcane prayer scroll'] },
  'Preserve': { skills: { Prayer: 55 }, manualRequirements: ['Unlocked Preserve using a torn prayer scroll'] },
  'Bones to Peaches': { skills: { Magic: 60 }, manualRequirements: ['Unlocked Bones to Peaches from the Mage Training Arena reward shop'], note: '60 Magic is required to cast the spell.' },
  'Dwarf Cannon': { quests: ['Dwarf Cannon'] },
  'Chivalry': { skills: { Prayer: 60, Defence: 65 }, quests: ["King's Ransom"], manualRequirements: ['Knight Waves training grounds.'] },
  'God Spells': { skills: { Magic: 60 }, manualRequirements: ['Mage Arena: Saradomin Strike / Claws of Guthix / Flames of Zamorak.'] },
  'Mage Arena II': { skills: { Magic: 75 }, manualRequirements: ['Imbued god capes & stronger god spells.'] },

  // ===== Minigames (hard gates only; many minigames have no requirement) =====
  'Pest Control': {
    requiredAreas: ["Void Knights' Outpost"],
    combatLevel: 40,
    note: 'Novice boat.',
  },
  'Barbarian Assault': { requiredAreas: ['Barbarian Outpost'] },
  'Bounty Hunter': {
    combatLevel: 32,
    manualRequirements: ['At least 12 hours of account play time'],
  },
  'Castle Wars': { requiredAreas: ['Castle Wars'] },
  'Soul Wars': {
    combatLevel: 40,
    totalLevel: 500,
    manualRequirements: ['Completed the Soul Wars tutorial once'],
  },
  'Mage Arena': { skills: { Magic: 60 }, manualRequirements: ['Completed the Mage Arena I miniquest'] },
  'Archery Competition': { skills: { Ranged: 40 }, note: 'Held inside the Ranging Guild; 200 coins per round.' },
  'Guardians of the Rift': { skills: { Runecraft: 27 }, quests: ['Temple of the Eye'] },
  'Tithe Farm': { skills: { Farming: 34 } },
  'Hallowed Sepulchre': { skills: { Agility: 52 }, quests: ['Sins of the Father'] },
  "Giants' Foundry": {
    skills: { Smithing: 15 }, quests: ['Sleeping Giants'],
    note: "You can do the tutorial during Sleeping Giants. You need the Giants' Foundry unlock to play after the quest.",
  },
  'Mastering Mixology': { skills: { Herblore: 60 }, quests: ['Children of the Sun'] },
  'Volcanic Mine': { skills: { Mining: 50 }, quests: ['Bone Voyage'], note: 'Petrified Pete takes 30 numulite each entry, or 3,000 once for good.' },
  'Pyramid Plunder': { skills: { Thieving: 21 }, questProgress: [{ quest: "Icthlarin's Little Helper", label: "Gained access to Sophanem by starting Icthlarin's Little Helper" }] },
  'Trouble Brewing': { skills: { Cooking: 40 }, quests: ['Cabin Fever'] },
  'Tai Bwo Wannai Cleanup': { quests: ['Jungle Potion'] },
  "Shades of Mort'ton": { quests: ["Shades of Mort'ton"] },
  'Temple Trekking': { quests: ['In Aid of the Myreque'] },
  // 17 Hunter is needed by either way in; Lost City only opens the Zanaris portal.
  'Impetuous Impulses': { skills: { Hunter: 17 }, note: 'Enter by a crop circle, or the Zanaris portal after Lost City.' },
  'Vale Totems': { skills: { Fletching: 20 }, quests: ['Children of the Sun', 'Vale Totems'], note: 'Vale Totems miniquest (Auburn Valley) first.' },
  'Barracuda Trials': { skills: { Sailing: 30 }, note: 'Trials at 30 / 55 / 72 Sailing; the 72 trial needs Regicide.' },
  // Anyone can take the challenges; claiming the rewards needs 750 total level.
  // The Easy Wilderness Diary requirement was removed on 14 October 2026
  // (Update:More Gathering Efficiencies).
  "Pete Kayer's Challenges": {
    totalLevel: 750,
    note: 'Pete Kayer at Ferox Enclave. 750 total level is needed to claim rewards.',
  },
  // Blast Furnace: Keldagrim needs The Giant Dwarf started.
  'Blast Furnace': { questProgress: [{ quest: 'The Giant Dwarf', label: 'Started The Giant Dwarf to reach Keldagrim' }], note: '60 Smithing to use free; under 60, pay a fee.' },
  'Nightmare Zone': {
    manualRequirements: ['Completed at least five quests with bosses eligible for Nightmare Zone'],
    requiredAreas: ['Yanille'],
    note: 'Requires several quests completed for the dream bosses.',
  },
  "Sorceress's Garden": { skills: { Thieving: 1 }, quests: ['Prince Ali Rescue'], note: 'Gardens gated by Thieving level (Winter 1, Spring 25, Autumn 45, Summer 65).' },
  'Stealing Artefacts': { skills: { Thieving: 49 }, manualRequirements: ['Have a lockpick or hair clip'], note: 'Piscarilius access (Kourend & Kebos).' },
  'Mess': { skills: { Cooking: 20 }, note: "Hosidius kitchen — a cook's duties in Great Kourend." },

  // ===== Player-Owned House (Construction room-build levels) ================
  // Only the standard room-build levels and Superior Garden features, which are
  // well-established. Individual furniture upgrade tiers are deliberately omitted.
  'Kitchen': { skills: { Construction: 5 } },
  'Menagerie': { skills: { Construction: 37 } },
  'Costume Room': { skills: { Construction: 42 } },
  'Chapel Altar': { skills: { Construction: 45 }, note: 'Chapel room; better altars need higher Construction.' },
  'Portal Chamber': { skills: { Construction: 50 } },
  'Throne Room': { skills: { Construction: 60 } },
  'Dungeon': { skills: { Construction: 70 } },
  'Portal Nexus': { skills: { Construction: 72 } },
  'Mounted Coins': { skills: { Construction: 80 }, note: 'Achievement gallery display.' },
  'Mounted Glory': { skills: { Construction: 47 } },
  'Spirit Tree (POH)': { skills: { Construction: 75, Farming: 83 }, quests: ['Tree Gnome Village'], note: 'Superior Garden: build at 75 Construction and 83 Farming; Tree Gnome Village unlocks travel.' },
  'Wilderness Obelisk': { skills: { Construction: 80 }, note: 'Superior Garden.' },
  'Fairy Ring (POH)': { skills: { Construction: 85 }, quests: ['Fairytale II - Cure a Queen'], note: 'Building requires the fairy enchantment sold after full Fairytale II completion.' },

  // ===== Mobility (quest-gated transport networks) ==========================
  'Spirit Trees': { quests: ['Tree Gnome Village'] },
  'Fairy Rings': { manualRequirements: ['Reached fairy ring access during Fairytale II - Cure a Queen (full completion is not required)'] },
  'Gnome Gliders': { quests: ['The Grand Tree'] },
  'Balloon Transport': { quests: ['Enlightened Journey'] },
  // One unlock for both networks (owner call U4). Lovakengj Minecart Network (oldid 15322190):
  // no quest. Keldagrim minecart system (oldid 15323246): The Giant Dwarf started, which
  // Keldagrim's own entry asks for; the White Wolf Mountain line needs it and Fishing Contest done.
  'Mine Carts': { note: "Lovakengj's carts need no quest. Keldagrim's carts need The Giant Dwarf started, and their White Wolf Mountain line needs it and Fishing Contest done." },
  'Magic Carpets': { note: 'Basic routes require only a fare. Quest restrictions vary by destination.' },
  'Quetzal Network': { questProgress: [{ quest: "Twilight's Promise", label: "Received Renu during Twilight's Promise to unlock the quetzal network" }] },
  'Mycelium Transport': { quests: ['Bone Voyage'] },
  'Eagle Transport': { quests: ["Eagles' Peak"] },
  'Ectophial': { quests: ['Ghosts Ahoy'] },
  'Enchanted Lyre': { quests: ['The Fremennik Trials'] },
  'Digsite Pendant': { quests: ['The Dig Site'], manualRequirements: ['Learned the digsite pendant enchantment at Varrock Museum'], note: 'Base Digsite teleport. Fossil Island additionally needs Bone Voyage and the destination machine unlock. Pendants cannot be recharged and crumble after five uses.' },
  'Camulet': { note: "Enakhra's Lament quest reward (desert teleport)." },
  'Kharedst\'s Memoirs': { note: "Bought from Veos; each teleport page comes from a Great Kourend quest (Depths of Despair, Queen of Thieves, Tale of the Righteous, The Forsaken Tower, The Ascent of Arceuus)." },
  'Ring of the Elements': { skills: { Runecraft: 27 }, quests: ['Temple of the Eye'], note: 'Guardians of the Rift reward (Runecraft altar teleports).' },
  'Colossal Pouch': { skills: { Runecraft: 25, Crafting: 56 }, quests: ['Temple of the Eye'], note: 'Guardians of the Rift. It holds more essence as Runecraft rises, up to 40 at 85.' },
  'Gricoller\'s Can': { skills: { Farming: 34 }, note: 'Tithe Farm reward.' },
  // Fortis Colosseum: as with all of Varlamore, Children of the Sun.
  'Dizana\'s Quiver': { quests: ['Children of the Sun'], note: 'Fortis Colosseum reward (ammo storage).' },
  'Forestry Kit': { note: 'Forestry Shop (anima-infused bark).' },
  "Drakan's Medallion": { quests: ['A Taste of Hope'] },
  'Royal Seed Pod': { quests: ['Monkey Madness II'] },
  "Pharaoh's Sceptre": { note: 'Pyramid Plunder reward (Sophanem).' },
  // Teleport crystal, oldid 15261004 (accuracy audit M4); the travel options ask for each quest.
  'Crystal Teleport Seed': { note: "Eluned enchants a teleport crystal once Mourning's End Part I is started; its Prifddinas teleport needs Song of the Elves." },

  // ---- Bosses with an access gate (most others have no hard requirement) -----
  'Inferno': { manualRequirements: ['Sacrificed a fire cape to TzHaar-Ket-Keh (one time; the cape is used up)'] },
  "TzHaar-Ket-Rak's Challenges": { manualRequirements: ['Show a fire cape to enter inner Mor Ul Rek'], note: 'Challenges 3 to 6 also need the Inferno completed.' },
  // No Nightmare kill is needed since 13 August 2022; the game only warns.
  "Phosani's Nightmare": { quests: ['Priest in Peril'] },
  // All of Varlamore needs Children of the Sun, as for the Gemstone Crab.
  'Fortis Colosseum': { quests: ['Children of the Sun'], note: 'Varlamore — high-level combat (Sol Heredit).' },
  'The Hueycoatl': { quests: ['Children of the Sun'], note: 'Varlamore.' },
  'The Royal Titans': { note: 'Asgarnian Ice Dungeon.' },
  'TzHaar Fight Cave': { note: 'Mor Ul Rek — high-level combat.' },

  // ---- Minigames with a gate -------------------------------------------------
  'Fishing Trawler': {
    requiredAreas: ['Port Khazard'],
    note: 'No Fishing level is needed to join; 15 Fishing is required for fish rewards and the minigame teleport.',
  },
  'Gnome Ball': { requiredAreas: ['Tree Gnome Stronghold'] },
  'Gnome Restaurant': { skills: { Cooking: 29 }, requiredAreas: ['Tree Gnome Stronghold'], manualRequirements: ["Finished Aluft Gianne snr.'s cooking tutorial"] },
  'TzHaar Fight Pit': {
    requiredAreas: ['Mor Ul Rek (TzHaar City)'],
  },
  'Burthorpe Games Room': { requiredAreas: ['Burthorpe'] },
  // Mage Training Arena: 7 Magic to take part (one spell); 33 for all four rooms.
  'Mage Training Arena': { skills: { Magic: 7 }, requiredAreas: ['Mage Training Arena'] },
  // Wiki: Mahogany Homes (oldid 15392909): Amy gives only the first contract; after it Marlo, Ellie and Angelo give them too.
  'Mahogany Homes': { skills: { Construction: 1 }, note: 'Construction (contracts tiered 1 / 20 / 50 / 70).', manualRequirements: ['Take your first contract from Amy in Falador (Marlo, Ellie and Angelo give contracts only after that)'] },
  'Forestry': { skills: { Woodcutting: 1 }, note: 'Woodcutting (Forestry events).' },
  'Tears of Guthix': { quests: ['Tears of Guthix'] },
  'Brimhaven Agility Arena': { skills: { Agility: 1 }, note: 'Agility (Brimhaven).' },

  // ---- Farming patches (access/level-gated; basic patches need nothing) ------
  // Each place asks for its own way in, and each patch carries it (owner call U6;
  // Special patches/Patches, oldid 15319393): no quest is asked of the unlock itself.
  // Teak tree: teak, the lowest hardwood, needs 35 Farming.
  'Hardwood Tree': { skills: { Farming: 35 }, note: "Fossil Island's three patches need Bone Voyage, the Locus Oasis patch The Ribbiting Tale of a Lily Pad Labour Dispute, and the Anglers' Retreat patch 51 Sailing." },
  // Giant seaweed: harvested at 23 Farming.
  'Seaweed': { skills: { Farming: 23 }, quests: ['Bone Voyage'], note: 'Underwater, Fossil Island.' },
  'Spirit Tree': { skills: { Farming: 83 }, note: 'Grow a spirit tree.' },
  'Celastrus': { skills: { Farming: 85 }, note: 'Farming Guild (high tier).' },
  'Redwood': { skills: { Farming: 90 }, note: 'Farming Guild (high tier).' },
  'Crystal Tree': { skills: { Farming: 74 }, quests: ['Song of the Elves'], note: 'Prifddinas.' },
  'Hespori Patch': { skills: { Farming: 65 } },
  'Anima': { skills: { Farming: 76 }, note: 'Farming Guild intermediate section; planting requires 76 Farming.' },
  'Vinery': { skills: { Farming: 36 }, requiredAreas: ['Hosidius'], note: 'Grape patches.' },

  // ---- Mobility (gated teleport items) ---------------------------------------
  'Canoes': { skills: { Woodcutting: 12 }, note: 'Woodcutting (stations at 12 / 27 / 42 / 57).' },
  'Slayer Ring': { manualRequirements: ['Own a purchased Slayer ring, or craft one with 75 Crafting and Ring bling unlocked'], note: 'Crafting requires 75 Crafting; purchased rings have no Crafting requirement.' },
  "Xeric's Talisman": { note: 'Dropped by lizardmen and found in stone chests in Great Kourend.' },

  // ---- Player-owned house facilities (Construction) --------------------------
  'Restoration Pools': { skills: { Construction: 65 } },
  'Jewellery Box': { skills: { Construction: 81 }, note: 'Basic box (ornate at 91).' },
  'Lectern': { skills: { Construction: 40 }, note: 'Study.' },
  'Workshop Tools': { skills: { Construction: 15 }, note: 'Workshop.' },
  'Combat Dummy': { skills: { Construction: 48 } },
  // Mythical cape (mounted): 47 Construction and Dragon Slayer II completed.
  'Mounted Mythical Cape': { skills: { Construction: 47 }, quests: ['Dragon Slayer II'] },
  "Mounted Xeric's Talisman": { skills: { Construction: 72 }, note: 'Amulet space in the portal nexus room.' },
  'Mounted Digsite Pendant': { skills: { Construction: 82 }, note: 'Amulet space in the portal nexus room.' },
  'Spellbook Altars': { skills: { Construction: 80 }, note: 'Achievement gallery altar space (occult altar at 90).' },
  'Armour Case': { skills: { Construction: 46 }, note: 'Costume room (Construction).' },
  'Magic Wardrobe': { skills: { Construction: 42 }, note: 'Costume room (Construction).' },
  'Cape Rack': { skills: { Construction: 54 }, note: 'Costume room (Construction).' },
  'Treasure Chest (Clues)': { skills: { Construction: 48 }, note: 'Costume room (Construction).' },
  'Toy Box': { skills: { Construction: 50 }, note: 'Costume room (Construction).' },
  'Armour Repair Stand': { skills: { Construction: 55 }, note: 'Repairs Barrows armour.' },
  'Telescope': { skills: { Construction: 44 }, note: 'Study.' },
  'Aquarium': { unverified: true, note: 'Legacy entry: an OSRS housing facility has not been verified.' },
  'Bedroom (Servant)': { skills: { Construction: 20 } },
  "Servant's Moneybag": { skills: { Construction: 58 } },
  'Achievement Cape Hanger': { skills: { Construction: 80 }, note: 'Cape hanger in the achievement gallery; display an owned eligible cape.' },
  'Dining Table': { skills: { Construction: 10 }, note: 'Dining room.' },
  'Boss Lair': { skills: { Construction: 87 }, note: 'Boss lair display in the achievement gallery. Displaying a boss requires its jar and a kill.' },
  'Garden Theme': { skills: { Construction: 1 } },

  // ---- Storage (quest/level gated, or notable source) ------------------------
  'Flamtaer Bag': { quests: ["Shades of Mort'ton"] },
  'Seed Vault': { skills: { Farming: 45 }, requiredAreas: ['Farming Guild'], note: 'Seed storage inside the Farming Guild.' },
  'Fossil Storage': { quests: ['Bone Voyage'], note: 'Fossil Island museum.' },
  'Plank Sack': { note: 'Mahogany Homes reward.' },
  // Wiki, November 2026. Huntsman's kit: Hunters' Rumours loot sacks (46 Hunter,
  // the Hunter Guild in Varlamore). Small meat pouch: 35 Crafting from fox fur
  // (pyre foxes, 57 Hunter, Varlamore; the fur shops stock none). Essence pouch:
  // the Abyss (Enter the Abyss), the Abyssal Area (fairy ring ALR) or Guardians of
  // the Rift (behind Temple of the Eye, so Enter the Abyss). Seed box: Tithe Farm
  // (34 Farming). Herb sack: buying needs 58 Herblore from either shop. Gem bag,
  // coal bag: golden nuggets come only from pay-dirt, which needs 30 Mining.
  // Fish barrel, tackle box: Tempoross (35 Fishing).
  "Huntsman's Kit": { skills: { Hunter: 46 }, quests: ['Children of the Sun'], note: "Hunters' Rumours reward (Hunter Guild, Varlamore)." },
  'Meat Pouch': { skills: { Crafting: 35, Hunter: 57 }, quests: ['Children of the Sun'], note: 'Crafted at 35 Crafting from 4 fox fur (pyre foxes, 57 Hunter, Avium Savannah).' },
  'Essence Pouches': {
    oneOf: [
      { manualRequirements: ['Completed Enter the Abyss (Mage of Zamorak): a free small pouch and Abyss drops'] },
      { manualRequirements: ['Reached the Abyssal Area by fairy ring code ALR for pouch drops'] },
    ],
    note: 'Larger pouches need higher Runecraft.',
  },
  'Seed Box': { skills: { Farming: 34 }, note: 'Tithe Farm reward.' },
  'Herb Sack': { skills: { Herblore: 58 }, note: 'Bought with 750 Slayer reward points or 250 Tithe Farm points; buying needs 58 Herblore (not boostable).' },
  'Gem Bag': { skills: { Mining: 30 }, note: 'Motherlode Mine reward.' },
  'Coal Bag': { skills: { Mining: 30 }, note: 'Motherlode Mine / Prospector reward.' },
  'Fish Barrel': { skills: { Fishing: 35 }, note: 'Tempoross reward.' },
  'Tackle Box': { skills: { Fishing: 35 }, note: 'Tempoross reward pool.' },
  'Log Basket': { note: 'Forestry Shop reward.' },
  // STASH units: build levels 12 / 27 / 42 / 55 / 77 / 88 (boostable).
  'Beginner STASH': { skills: { Construction: 12 }, note: 'Clue STASH unit (Construction).' },
  'Easy STASH': { skills: { Construction: 27 }, note: 'Clue STASH unit (Construction).' },
  'Medium STASH': { skills: { Construction: 42 }, note: 'Clue STASH unit (Construction).' },
  'Hard STASH': { skills: { Construction: 55 }, note: 'Clue STASH unit (Construction).' },
  'Elite STASH': { skills: { Construction: 77 }, note: 'Clue STASH unit (Construction).' },
  'Master STASH': { skills: { Construction: 88 }, note: 'Clue STASH unit (Construction).' },
};

/**
 * Gates that apply only when a name the Guilds table shares is rolled as a
 * minigame. Rogues' Den, oldid 15379507: the maze needs 50 Thieving and 50
 * Agility (not boostable), while the hideout itself is free.
 */
export const MINIGAME_REQUIREMENT_OVERRIDES: Record<string, ActivityReq> = {
  "Rogues' Den": { skills: { Thieving: 50, Agility: 50 } },
};

/**
 * Resolve readiness from the curated non-geographic gates plus the canonical
 * boss/minigame access map. Keeping the area source in one place prevents an
 * Omni-unlocked activity from appearing ready while its location is blocked.
 */
export const getActivityReq = (item: string): ActivityReq | undefined => {
  const requirement = ACTIVITY_REQUIREMENTS[item];
  const requiredAreas = ACTIVITY_ACCESS_AREAS[item];
  const own = (table: object) => Object.prototype.hasOwnProperty.call(table, item);
  const requiredChunks = own(ACTIVITY_CHUNKS) ? ACTIVITY_CHUNKS[item] : undefined;
  if (!requirement && !requiredAreas) return undefined;
  return {
    ...requirement,
    ...(requiredAreas ? { requiredAreas: [...requiredAreas] } : {}),
    ...(requiredChunks ? { requiredChunks: [...requiredChunks] } : {}),
    ...(own(GATED_ENTRANCE_CHUNKS) || own(ACTIVITY_AREA_QUESTS) ? { entrance: item } : {}),
  };
};
