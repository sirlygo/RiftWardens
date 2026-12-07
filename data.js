// Rift Wardens: Hollow Deep — content tables (from Blueprint v1.4)
'use strict';

const RACES = {
  human:{name:'Human',trait:'+1 to Search and Disarm rolls',draw:'none',hook:'Descended from the seven families.'},
  dwarf:{name:'Dwarf',trait:'+1 defense against monster attacks',draw:'-1 movement',hook:'Ancestors built the Heartforge.'},
  elf:{name:'Elf',trait:'Reveal 2 extra tiles each floor; +1 to Search',draw:'-1 maximum health',hook:'Remembers the Rift from legend.'},
  orc:{name:'Orc',trait:'+1 maximum health; +1 damage while injured',draw:'-1 to Search and Disarm',hook:'Clan destroyed by the Rift.'},
  halfling:{name:'Halfling',trait:'Re-roll the first natural 1 each floor',draw:'-1 to boss attack rolls',hook:'Smugglers who know safe paths.'},
  tiefling:{name:'Tiefling',trait:'+2 attack while the torch is out',draw:'Healing received halved (minimum 1)',hook:'Bloodline tied to the Rift.'},
  goblin:{name:'Goblin',trait:'Find +2 gold when opening chests',draw:'Monsters target you first',hook:'Scavengers who profit from the Deep.'},
  dragonborn:{name:'Dragonborn',trait:'Fire Breath once per floor; ignore Foundry fire hazards',draw:'Torch burns 1 extra every 3rd round',hook:'Hears their sleeping dragon-god below.'}
};

const CLASSES = {
  warrior:{name:'Warrior',role:'Tank / Damage',perk:'+1 defense; Shove grants 1 shield this round',move:3,starter:'shove',t1:['taunt','shieldwall','cleave'],t2:['ironskin','rally','whirlwind'],subs:['guardian','berserker'],g:'sword'},
  ranger:{name:'Ranger',role:'Damage / Support',perk:'Fight revealed enemies within 2 tiles; read Hidden intents',move:4,starter:'keeneye',t1:['pindown','volley','scout'],t2:['headshot','trapmaster','huntersmark'],subs:['pathfinder','sharpshooter'],g:'bow'},
  mage:{name:'Mage',role:'Damage / Support',perk:'Damaging spells deal +1 damage',move:3,starter:'spark',t1:['fireball','frostnova','arcbolt'],t2:['meteor','timewarp','manasurge'],subs:['pyromancer','chronomancer'],g:'star'},
  rogue:{name:'Rogue',role:'Damage',perk:'+1 damage to unhurt foes; pick Locked Doors without a Key',move:3,starter:'lockpick',t1:['backstab','smokebomb','pickpocket'],t2:['assassinate','poisonblade','shadowstep'],subs:['assassin','trickster'],g:'dagger'},
  cleric:{name:'Cleric',role:'Healer / Support',perk:'Healing you give restores +1 health',move:3,starter:'mend',t1:['purify','bless','sanctground'],t2:['revive','sanctuary','divinewrath'],subs:['lightbringer','inquisitor'],g:'sun'}
};

// tgt: enemy (on your tile) | range (enemy within r) | tile (a tile within r) | ally (hero within r) | self | none
const SKILLS = {
  shove:{name:'Shove',lim:'room',tgt:'enemy',desc:'Push a monster off your tile, remove its Guard, and gain 1 shield this round.'},
  taunt:{name:'Taunt',lim:'room',tgt:'self',desc:'Monsters on your tile target you; +1 defense this round.'},
  shieldwall:{name:'Shield Wall',lim:'room',tgt:'enemy',desc:'Block the next 2 damage to you. The target is Staggered.',combo:'applies Staggered'},
  cleave:{name:'Cleave',lim:'room',tgt:'none',desc:'Attack every monster on your tile.',combo:'triggers Chilled: x2 damage'},
  ironskin:{name:'Iron Skin',lim:'passive',tgt:'none',desc:'Passive: ignore the first damage each round.'},
  rally:{name:'Rally',lim:'floor',tgt:'none',desc:'Every hero heals 2 and shakes off Silence.'},
  whirlwind:{name:'Whirlwind',lim:'floor',tgt:'none',desc:'Attack all monsters on your tile and adjacent tiles at -1.'},
  keeneye:{name:'Keen Eye',lim:'room',tgt:'none',desc:'Reveal up to 2 face-down tiles within 2 (traps stay armed).'},
  pindown:{name:'Pin Down',lim:'room',tgt:'range',r:2,desc:'Target cannot move or flee next round.',combo:'applies Marked'},
  volley:{name:'Volley',lim:'room',tgt:'tile',r:3,desc:'Attack every monster on one tile within 3.',combo:'triggers Burning: spreads, +1 each'},
  scout:{name:'Scout',lim:'floor',tgt:'none',desc:'Reveal every tile within 2 of you.'},
  headshot:{name:'Headshot',lim:'room',tgt:'range',r:3,desc:'Attack at +2 from up to 3 tiles.',combo:'triggers Staggered: auto-hit'},
  trapmaster:{name:'Trap Master',lim:'passive',tgt:'none',desc:'Passive: party disarms traps on entry automatically.'},
  huntersmark:{name:"Hunter's Mark",lim:'floor',tgt:'range',r:3,desc:'Target takes +1 from all sources until it dies.',combo:'applies Marked'},
  spark:{name:'Spark',lim:'room',tgt:'range',r:2,desc:'Ranged attack at -1 and +1 damage from up to 2 tiles.'},
  fireball:{name:'Fireball',lim:'room',tgt:'tile',r:2,el:'Fire',desc:'3 damage to every monster on a tile within 2.',combo:'applies Burning'},
  frostnova:{name:'Frost Nova',lim:'room',tgt:'none',el:'Frost',desc:'All monsters on your tile lose their next action.',combo:'applies Chilled'},
  arcbolt:{name:'Arc Bolt',lim:'room',tgt:'none',desc:'2 damage to up to 3 monsters within 2.',combo:'triggers Burning: spreads'},
  meteor:{name:'Meteor',lim:'floor',tgt:'tile',r:3,el:'Fire',desc:'5 damage to a tile, 2 to adjacent tiles.',combo:'applies Burning'},
  timewarp:{name:'Time Warp',lim:'floor',tgt:'ally',r:9,desc:'One other hero gets a fresh action now.'},
  manasurge:{name:'Mana Surge',lim:'floor',tgt:'none',desc:'Refresh all your per-room skills.'},
  lockpick:{name:'Lockpick',lim:'passive',tgt:'none',desc:'Passive: open Locked Doors on 3+ with no Key.'},
  backstab:{name:'Backstab',lim:'room',tgt:'enemy',desc:'Attack at +2 (+3 if an ally shares your tile).',combo:'triggers Chilled: x2 damage'},
  smokebomb:{name:'Smoke Bomb',lim:'room',tgt:'none',desc:'Heroes on your tile ignore the next monster attack.'},
  pickpocket:{name:'Pickpocket',lim:'room',tgt:'enemy',desc:'Steal 1-2 gold (or a potion) from a monster.'},
  assassinate:{name:'Assassinate',lim:'floor',tgt:'enemy',desc:'Kill a non-boss with 3 or less health.',combo:'triggers Staggered: works on 5 or less'},
  poisonblade:{name:'Poison Blade',lim:'passive',tgt:'none',desc:'Passive: your hits deal +1 damage.'},
  shadowstep:{name:'Shadow Step',lim:'room',tgt:'range',r:5,el:'Shadow',desc:'Step to a monster within 5 and attack at +1.',combo:'applies Shadowed'},
  mend:{name:'Mend',lim:'room',tgt:'ally',r:1,desc:'Heal 2 to a hero on or next to your tile.'},
  purify:{name:'Purify',lim:'room',tgt:'ally',r:1,el:'Holy',desc:'Remove one Curse or Wound from a nearby hero.',combo:'triggers Hallowed: heal party 1, 2 dmg'},
  bless:{name:'Bless',lim:'room',tgt:'ally',r:1,desc:'Hero gets +1 to all rolls this round; their next hit applies Hallowed.'},
  sanctground:{name:'Sanctified Ground',lim:'room',tgt:'none',desc:'Heroes on your tile take 1 less damage this round.'},
  revive:{name:'Revive',lim:'floor',tgt:'downed',r:2,desc:'Revive a downed hero within 2 at 3 health.'},
  sanctuary:{name:'Sanctuary',lim:'floor',tgt:'none',desc:'No Mishaps can be drawn by the party this round.'},
  divinewrath:{name:'Divine Wrath',lim:'floor',tgt:'none',el:'Holy',desc:'3 Holy damage to Shadow monsters on your tile (1 to others).',combo:'triggers Hallowed'},
  // subclass signatures
  unbreakable:{name:'Unbreakable',lim:'floor',tgt:'self',desc:'You cannot drop below 1 health this round.'},
  bloodrage:{name:'Bloodrage',lim:'room',tgt:'enemy',desc:'Take 1 damage; attack rolling 2 dice, keep the best.'},
  trailblaze:{name:'Trailblaze',lim:'floor',tgt:'none',desc:'Every hero gets +1 movement this round (and next turn).'},
  deadeye:{name:'Deadeye',lim:'floor',tgt:'range',r:3,desc:'Automatic hit from up to 3 tiles.'},
  inferno:{name:'Inferno',lim:'floor',tgt:'tile',r:2,el:'Fire',desc:'4 damage to every monster on a tile and set it Burning.',combo:'applies Burning'},
  rewind:{name:'Rewind',lim:'floor',tgt:'ally',r:9,desc:'Remove the most recent Mishap from any hero.'},
  vanish:{name:'Vanish',lim:'floor',tgt:'enemy',desc:'Slip past: on 4+ a non-boss is removed and drops its loot.'},
  sleight:{name:'Sleight of Hand',lim:'floor',tgt:'none',desc:'Lift a Rare item from the shadows.'},
  radiantburst:{name:'Radiant Burst',lim:'floor',tgt:'none',el:'Holy',desc:'Every hero heals 3 and cures 1 Wound.'},
  smitewicked:{name:'Smite the Wicked',lim:'floor',tgt:'range',r:2,el:'Holy',desc:'Burn away one of your Mishaps as 3 damage.'}
};

const SUBS = {
  guardian:{name:'Guardian',cls:'warrior',role:'Tank',passive:'Heroes sharing your tile take 1 less damage.',sig:'unbreakable',cap:'lastbastion'},
  berserker:{name:'Berserker',cls:'warrior',role:'Damage',passive:'+1 attack while below half health.',sig:'bloodrage',cap:'worldbreaker'},
  pathfinder:{name:'Pathfinder',cls:'ranger',role:'Support',passive:'Immune to traps; sees Hidden intents.',sig:'trailblaze',cap:'gambit'},
  sharpshooter:{name:'Sharpshooter',cls:'ranger',role:'Damage',passive:'Ignore monster Guard.',sig:'deadeye',cap:'killshot'},
  pyromancer:{name:'Pyromancer',cls:'mage',role:'Damage',passive:'Fire skills and Fire gear deal +1.',sig:'inferno',cap:'meteorstorm'},
  chronomancer:{name:'Chronomancer',cls:'mage',role:'Support',passive:'Once per floor, a natural 1 is re-rolled.',sig:'rewind',cap:'timestop'},
  assassin:{name:'Assassin',cls:'rogue',role:'Damage',passive:'Double damage vs monsters at full health.',sig:'vanish',cap:'deathmark'},
  trickster:{name:'Trickster',cls:'rogue',role:'Support',passive:'+1 gold per kill.',sig:'sleight',cap:'grandheist'},
  lightbringer:{name:'Lightbringer',cls:'cleric',role:'Healer',passive:'Your healing +1.',sig:'radiantburst',cap:'resurrection'},
  inquisitor:{name:'Inquisitor',cls:'cleric',role:'Damage',passive:'+2 damage vs Shadow.',sig:'smitewicked',cap:'judgmentday'}
};

const CAPS = {
  lastbastion:{name:'Last Bastion',desc:'2 rounds: all damage to the party is redirected to you, halved.'},
  worldbreaker:{name:'Worldbreaker',desc:'Make 3 attacks; each hit deals 1 to you.'},
  gambit:{name:"Hunter's Gambit",desc:'Party +2 damage for 2 rounds.'},
  killshot:{name:'Killshot',desc:'Automatic hit for triple damage; breaks armor plates instantly.'},
  meteorstorm:{name:'Meteor Storm',desc:'4 damage to every enemy in reach.'},
  timestop:{name:'Time Stop',desc:'Every hero takes another turn right now.'},
  deathmark:{name:'Death Mark',desc:'6 damage to one enemy (10 if it is at full health).'},
  grandheist:{name:'Grand Heist',desc:"Steal the boss's next attack and 6 gold."},
  resurrection:{name:'Resurrection',desc:'Revive all heroes at half health and cure all Wounds.'},
  judgmentday:{name:'Judgment Day',desc:'Each uncured Mishap in the party deals 2 damage to one enemy.'}
};

const TAGS = {
  Chilled:{c:'#7fd3ff',i:'❄'}, Burning:{c:'#ff7a2f',i:'♨'}, Marked:{c:'#ffd23f',i:'◎'},
  Staggered:{c:'#c9a0ff',i:'✶'}, Hallowed:{c:'#fff3b0',i:'✚'}, Shadowed:{c:'#9a6bff',i:'☾'}
};

// intents: a1/a2/a3 attack, g guard, c call, k curse, r roam, f charge, h hidden
const INTENT_INFO = {
  a:'Attack: deals this much to a hero on its tile (or nearest in range).',
  g:'Guard: +2 to its number until it acts again.',
  c:'Call: summons a weak monster to its tile.',
  k:'Curse: a hero on its tile draws a Mishap.',
  r:'Roam: moves 2 toward the nearest hero.',
  f:'Charge: its next attack deals double.',
  h:'Hidden: only Rangers and Pathfinders can read it.'
};

const BIOMES = {
  catacombs:{name:'Catacombs',tags:['Holy','Shadow'],pal:{bg:'#17130f',tile:'#3a3128',rev:'#5b4c3c',acc:'#ffb04a',ink:'#efe3cf'},
    hazard:['Falling stones','A loose ceiling gives way'],
    mons:[
      {id:'rat',name:'Grave Rat',n:2,hp:1,a:1,it:['a1','c'],g:'rat'},
      {id:'skel',name:'Skeleton',n:3,hp:2,a:1,it:['a1','g'],g:'skull'},
      {id:'archer',name:'Bone Archer',n:4,hp:2,a:2,it:['a2','r'],r:2,g:'skull'},
      {id:'hound',name:'Bone Hound',n:3,hp:2,a:1,it:['a1','r'],g:'beast'},
      {id:'wraith',name:'Wraith',n:5,hp:3,a:1,it:['k','h'],tag:'Shadow',weak:'Holy',g:'ghost'}],
    elite:{id:'cknight',name:'Crypt Knight',n:5,hp:5,a:2,it:['g','f','a2'],g:'knight',elite:1},
    events:['tomb','lantern','choir']},
  mire:{name:'Drowned Mire',tags:['Frost','Shadow'],pal:{bg:'#0d1614',tile:'#22332c',rev:'#35503f',acc:'#9be36b',ink:'#dfeedd'},
    hazard:['Deep water','You flounder in black water'],
    mons:[
      {id:'leech',name:'Mire Leech',n:2,hp:1,a:1,it:['a1'],fx:'leech',g:'slime'},
      {id:'lurker',name:'Bog Lurker',n:4,hp:3,a:2,it:['h','a2'],g:'beast'},
      {id:'wisp',name:'Plague Wisp',n:3,hp:1,a:0,it:['k','r'],weak:'Frost',g:'wisp'},
      {id:'dwarden',name:'Drowned Warden',n:4,hp:3,a:2,it:['a2','g'],g:'knight'},
      {id:'toad',name:'Spore Toad',n:3,hp:2,a:1,it:['a1','c'],fx:'explode',g:'slime'}],
    elite:{id:'troll',name:'Mire Troll',n:5,hp:6,a:2,it:['a2','g','f'],fx:'regen',g:'golem',elite:1},
    events:['dshrine','ferry','leechpit']},
  foundry:{name:'Iron Foundry',tags:['Fire'],pal:{bg:'#141214',tile:'#33292a',rev:'#4d3a33',acc:'#ff6a2a',ink:'#f2e2d6'},
    hazard:['Lava vent','A vent spits molten slag'],
    mons:[
      {id:'imp',name:'Cinder Imp',n:2,hp:1,a:1,it:['a1','r'],g:'imp'},
      {id:'cguard',name:'Clockwork Guard',n:4,hp:3,a:2,it:['g','a2'],weak:'Frost',g:'golem'},
      {id:'slag',name:'Slag Golem',n:4,hp:4,a:2,it:['f','a2'],fx:'immBurn',g:'golem'},
      {id:'spider',name:'Forge Spider',n:3,hp:2,a:1,it:['a1','r'],g:'beast'},
      {id:'smith',name:'Ember Smith',n:5,hp:3,a:1,it:['c','a1'],g:'knight'}],
    elite:{id:'fwarden',name:'Furnace Warden',n:6,hp:6,a:3,it:['g','f','a3'],g:'golem',elite:1},
    events:['anvil','core','orphan']},
  frost:{name:'Frostcaves',tags:['Frost'],pal:{bg:'#0d1219',tile:'#26323f',rev:'#3c5165',acc:'#8fd8ff',ink:'#e6f2fb'},
    hazard:['Thin ice','The ice cracks under you'],
    mons:[
      {id:'bat',name:'Ice Bat',n:2,hp:1,a:1,it:['r','a1'],g:'bat'},
      {id:'wolf',name:'Frost Wolf',n:3,hp:2,a:1,it:['a1','r'],fx:'pack',g:'beast'},
      {id:'shaman',name:'Rime Shaman',n:4,hp:2,a:1,it:['a1','c'],g:'imp'},
      {id:'yeti',name:'Yeti',n:5,hp:5,a:3,it:['f','g','a2'],g:'golem'},
      {id:'revenant',name:'Frozen Revenant',n:4,hp:3,a:2,it:['a2'],weak:'Fire',g:'skull'}],
    elite:{id:'hulk',name:'Glacial Hulk',n:6,hp:7,a:3,it:['g','a3','f'],weak:'Fire',g:'golem',elite:1},
    events:['spring','icechest','avalanche']},
  crypt:{name:'Crypt of Echoes',tags:['Shadow','Holy'],pal:{bg:'#120f1a',tile:'#2c2540',rev:'#42385e',acc:'#c9a6ff',ink:'#ece4fb'},
    hazard:['Echo tile','Your own footsteps strike back'],
    mons:[
      {id:'echo',name:'Echo',n:3,hp:1,a:1,it:['a1','h'],g:'ghost'},
      {id:'mknight',name:'Mirror Knight',n:4,hp:3,a:2,it:['a2','g'],g:'knight'},
      {id:'whisper',name:'Whisperer',n:4,hp:2,a:0,it:['k','h'],tag:'Shadow',weak:'Holy',g:'eye'},
      {id:'child',name:'Hollow Child',n:3,hp:2,a:1,it:['r','a1'],g:'ghost'},
      {id:'tlwarden',name:'Time-Lost Warden',n:5,hp:4,a:2,it:['a2','g'],fx:'twiceEven',g:'knight'}],
    elite:{id:'reflect',name:'The Reflection',n:5,hp:6,a:2,it:['a2','f','g'],tag:'Shadow',g:'ghost',elite:1},
    events:['hall','mirror','toy']}
};
const GOBLIN_DEF = {id:'tgoblin',name:'Treasure Goblin',n:4,hp:3,a:0,it:['r'],g:'goblin'};

const ITEMS = [
  {id:'rusty',name:'Rusty Sword',s:'W',r:'C',atk:1},
  {id:'emberbow',name:'Ember Shortbow',s:'W',r:'C',tag:'Fire',atk:1},
  {id:'gravemace',name:'Grave-Iron Mace',s:'W',r:'C',tag:'Holy',atk:1},
  {id:'frostdag',name:'Frostbitten Dagger',s:'W',r:'C',tag:'Frost',atk:1},
  {id:'shadowand',name:'Shadowglass Wand',s:'W',r:'C',tag:'Shadow',atk:1},
  {id:'mareksaber',name:"Marek's Saber",s:'W',r:'R',tag:'Shadow',atk:1,perk:'+1 XP per kill'},
  {id:'mirestaff',name:'Mireweed Staff',s:'W',r:'R',tag:'Frost',atk:1,perk:'+1 damage'},
  {id:'forgeham',name:'Forge Hammer',s:'W',r:'R',tag:'Fire',atk:1,perk:'Staggered triggers +1'},
  {id:'sunsteel',name:'Sunsteel Blade',s:'W',r:'R',tag:'Holy',atk:1,perk:'Heal 1 on killing a Shadow foe'},
  {id:'wyrmspear',name:'Wyrmtooth Spear',s:'W',r:'E',tag:'Fire',atk:2,perk:'+1 damage'},
  {id:'glacier',name:'Glacier Edge',s:'W',r:'E',tag:'Frost',atk:2,perk:'Every hit applies Chilled'},
  {id:'hfbrand',name:'Heartforge Brand',s:'W',r:'E',tag:'Holy',atk:2,perk:'Hallowed triggers heal 2'},
  {id:'clapper',name:'Sunken Clapper',s:'W',r:'E',atk:3,cursed:1,perk:'Cursed: draws an extra monster each floor'},
  {id:'whisperblade',name:'Whisperblade',s:'W',r:'E',tag:'Shadow',atk:3,cursed:1,perk:'Cursed: see Hidden intents; Whispers at Camp'},
  {id:'padded',name:'Padded Vest',s:'A',r:'C',def:1},
  {id:'bonemail',name:'Bone Mail',s:'A',r:'C',tag:'Shadow',def:1},
  {id:'bogcoat',name:'Bog-Leather Coat',s:'A',r:'C',tag:'Frost',def:1},
  {id:'tabard',name:"Warden's Tabard",s:'A',r:'R',tag:'Holy',def:1,perk:'First Mishap each floor ignored'},
  {id:'cinderplate',name:'Cinderplate',s:'A',r:'R',tag:'Fire',def:1,perk:'Immune to hazards'},
  {id:'yetihide',name:'Yeti Hide',s:'A',r:'R',tag:'Frost',def:1,perk:'+1 health'},
  {id:'colplate',name:'Colossus Plate',s:'A',r:'E',tag:'Fire',def:2},
  {id:'mantle',name:'Mantle of Echoes',s:'A',r:'E',tag:'Shadow',def:2},
  {id:'crownmail',name:'Crown-Bound Mail',s:'A',r:'E',tag:'Holy',def:3,cursed:1,perk:'Cursed: cannot be healed above 4'},
  {id:'rabbit',name:'Lucky Rabbit Bone',s:'T',r:'C',perk:'+1 to Search and Disarm'},
  {id:'torchcharm',name:'Torch Charm',s:'T',r:'C',tag:'Fire',perk:'Torch +1 at each floor start'},
  {id:'beads',name:'Prayer Beads',s:'T',r:'C',tag:'Holy',perk:'+1 to Disarm'},
  {id:'rimelocket',name:'Rime Locket',s:'T',r:'R',tag:'Frost',atk:1},
  {id:'plaguemask',name:'Plague Mask',s:'T',r:'R',perk:'Immune to hazards'},
  {id:'ribbon',name:"Lyra's Ribbon",s:'T',r:'E',tag:'Holy',atk:2,perk:'Counts as 1 Ember Fragment at the Rift Gate'},
  {id:'riftEye',name:'Eye of the Rift',s:'T',r:'E',tag:'Shadow',atk:3,cursed:1,perk:'Cursed: Mark of the Rift, always'}
];

const CONSUMABLES = {
  heal:{name:'Heal Potion',desc:'Heal 2.'},
  luck:{name:'Lucky Draught',desc:'+2 to your rolls this round.'},
  oil:{name:'Torch Oil',desc:'Torch +2.'},
  key:{name:'Key',desc:'Opens a Locked Door.'},
  smoke:{name:'Smoke Vial',desc:'Monsters on your tile lose their next action.'},
  bomb:{name:'Bomb',desc:'2 damage to every monster on your tile.'},
  antidote:{name:'Antidote',desc:'Cure 1 Wound.'}
};

const MISHAPS = {
  brokenarm:{name:'Broken Arm',k:'wound',n:2,desc:'-1 attack',scar:'irongrip'},
  bleeding:{name:'Bleeding',k:'wound',n:2,desc:'-1 health at the end of each floor',scar:'bloodfrenzy'},
  concussion:{name:'Concussion',k:'wound',n:1,desc:'No class skills',scar:'stare'},
  crushedleg:{name:'Crushed Leg',k:'wound',n:2,desc:'-1 movement',scar:'pegleg'},
  sprained:{name:'Sprained Wrist',k:'wound',n:1,desc:'-1 to Disarm and Search',scar:'nimble'},
  ribs:{name:'Cracked Ribs',k:'wound',n:1,desc:'-1 max health',scar:'hardened'},
  blackeye:{name:'Black Eye',k:'wound',n:1,desc:'-1 range on skills',scar:'squint'},
  cursedgear:{name:'Cursed Gear',k:'curse',n:1,desc:'Your weapon is locked',scar:'bonded'},
  hex:{name:'Hex of Weakness',k:'curse',n:1,desc:'Your newest skill is sealed',scar:'hexproof'},
  markrift:{name:'Mark of the Rift',k:'curse',n:1,desc:'Monsters target you first',scar:'rifttouched'},
  coldhands:{name:'Cold Hands',k:'curse',n:1,desc:'No consumables',scar:'steady'},
  riftburn:{name:'Rift Burn',k:'curse',n:1,desc:'Skills cost 1 health',scar:'battery'},
  unlucky:{name:'Unlucky',k:'curse',n:1,desc:'Natural 2s also count as 1s',scar:'fool'},
  hollowvoice:{name:'Hollow Voice',k:'curse',n:1,desc:'Allies cannot heal or bless you',scar:'lonewolf'},
  goldrot:{name:'Gold Rot',k:'curse',n:1,desc:'Party loses 1 gold at each Camp',scar:'midas'},
  snuffed:{name:'Torch Snuffed',k:'party',n:1,desc:'Torch -2'},
  lost:{name:'Lost Supplies',k:'party',n:1,desc:'Each hero drops a consumable'},
  alarm:{name:'Alarm Bells',k:'party',n:1,desc:'A monster arrives on your tile'},
  cavein:{name:'Cave-In',k:'party',n:1,desc:'1 damage and torch -1'},
  wrongturn:{name:'Wrong Turn',k:'party',n:1,desc:'Two face-down tiles shuffle'},
  stampede:{name:'Stampede',k:'party',n:1,desc:'All revealed monsters move 2 toward you'},
  whispers:{name:'Whispers',k:'event',desc:'-1 to rolls while the torch is below 4',scar:'riftsight'},
  haunted:{name:'Haunted',k:'event',desc:'Torch -1 at each floor start',scar:'ghostfriend'},
  fever:{name:'Fever',k:'event',desc:'-1 health at the end of each floor'}
};
const SCARS = {
  irongrip:{name:'Iron Grip',desc:'+1 attack; Trinket slot unusable'},
  bloodfrenzy:{name:'Blood Frenzy',desc:'+1 damage below half health; -1 max health'},
  stare:{name:'Thousand-Yard Stare',desc:'Immune to Curses'},
  pegleg:{name:'Peg Leg',desc:'Immune to traps and hazards; -1 move'},
  nimble:{name:'Nimble Fingers',desc:'+1 Search and Disarm'},
  hardened:{name:'Hardened',desc:'+1 defense; -1 healing received'},
  squint:{name:'Squint',desc:'+1 range on skills'},
  bonded:{name:'Bonded Blade',desc:'Locked weapon gets +1 attack'},
  hexproof:{name:'Hexproof',desc:'Skills fully restored and immune to Hex'},
  rifttouched:{name:'Rift-Touched',desc:'+2 damage vs Shadow; monsters target you first'},
  steady:{name:'Steady Hands',desc:'Natural 1s no longer draw Mishaps'},
  battery:{name:'Rift Battery',desc:'Skills deal +1 damage but cost 1 health'},
  fool:{name:"Fate's Fool",desc:'Natural 6 doubles XP from that kill'},
  lonewolf:{name:'Lone Wolf',desc:'+1 attack when alone on a tile'},
  midas:{name:'Midas Touch',desc:'Gold found x2; shop prices x2'},
  riftsight:{name:'Rift Sight',desc:'See Hidden intents; Doom +1 at each Camp'},
  ghostfriend:{name:'Ghost Friend',desc:'A spirit blocks 1 hit per floor; torch -1 per floor'}
};

const RELICS = {
  // starting
  lantern:{name:'Ember Lantern',start:1,desc:'Torch burns 25% slower; start each floor -1 flame'},
  coin:{name:'Lucky Coin',start:1,desc:'Re-roll one natural 1 per floor'},
  glassheart:{name:'Glass Heart',start:1,desc:'+2 health; hits taken at full health deal double'},
  gdice:{name:"Gambler's Dice",start:1,desc:'Roll 2d6 keep the lower; 6 on both = crit (+2 dmg)'},
  tome:{name:'Bloody Tome',start:1,desc:'+1 XP per Mishap; start with 1 Mishap'},
  crown:{name:'Cursed Crown',start:1,desc:'Start with a cursed Epic item'},
  compass:{name:'Fragment Compass',start:1,desc:'Fragment tiles are visible; chests give 1 less gold'},
  magnet:{name:'Gold Magnet',start:1,desc:'+50% gold; monsters steal 1 gold when they hit you'},
  dscale:{name:'Dragon Scale',start:1,desc:'+1 defense; torch -1 extra on boss rounds'},
  // mid-run
  bargain:{name:"Devil's Bargain",rar:'X',desc:'+2 attack; a natural 1 draws two Mishaps'},
  chalice:{name:'Blood Chalice',rar:'C',desc:'Heal 1 per kill; other healing halved'},
  scarcol:{name:'Scar Collector',rar:'R',desc:'+1 attack per uncured Mishap or Scar'},
  shell:{name:'Whispering Shell',rar:'C',desc:'See Hidden intents'},
  locket:{name:"Lyra's Locket",rar:'R',desc:'Each Fragment collected heals the party 2'},
  skull:{name:'Gilded Skull',rar:'R',desc:'At Camp, every 10 gold becomes 1 XP each'},
  frozenheart:{name:'Frozen Heart',rar:'C',desc:'Frost gear +1 attack, Fire gear -1'},
  smolder:{name:'Smoldering Ring',rar:'C',desc:'Fire gear +1 attack, Frost gear -1'},
  whistle:{name:"Warden's Whistle",rar:'C',desc:'Party +1 move on the first round of each floor'},
  sparetorch:{name:'Spare Torch',rar:'C',desc:'Once per run, the torch refills when it hits 0'},
  combosigil:{name:'Combo Sigil',rar:'R',desc:'Each combo trigger gives +1 XP'},
  trophy:{name:"Champion's Trophy",rar:'R',desc:'+1 attack vs Champions, Elites and bosses'},
  ironwill:{name:'Iron Will',rar:'R',desc:'Mishaps evolve after 1 Camp instead of 2'},
  riftshard:{name:'Rift Shard',rar:'X',desc:'+1 to every roll; Doom +1 each floor'},
  wick:{name:'Eternal Wick',rar:'E',desc:'Torch burns 10% slower'},
  doll:{name:'Stitched Doll',rar:'E',desc:'Once per floor, cancel a Curse as it is drawn'},
  aldricEmber:{name:'Ember of Aldric',rar:'E',desc:'+1 damage vs the Rift Gate boss'}
};

const FLOOR_BOSSES = [
  {id:'marek',name:'Marek',hp:[6,4],def:3,g:'knight',
   pre:'"Go back up. I did."',mid:'"I had children! What did the Captain have?"',die:'"Tell them... I came back. In the end."',
   reveal:'Not all Wardens were heroes. Marek fled his post the night the flame died.',
   p1:'Raise Dead: a Skeleton rises each round. Job (Damage): clear the adds.',
   p2:"Deserter's Flight: he flees each round unless Taunted, Pinned or Marked. Two escapes and he heals 4.",
   var:{catacombs:'the Bone Lord',mire:'the Drowned Deserter',foundry:'the Iron-Bound',frost:'the Frozen Deserter',crypt:'the Echoing Coward'}},
  {id:'sera',name:'Sera',hp:[8,5],def:4,g:'hag',
   pre:'"Lie down. I\'ll make the hurting stop."',mid:'"I couldn\'t save her. I couldn\'t save ANY of them."',die:'"The ledger... let it burn."',
   reveal:'The Rift began as a plague of grief.',
   p1:'Rotting Mist: one hero stands in mist each round. Step Out (free) or take 1.',
   p2:'Grief Hex: the healthiest hero draws a Mishap each round. Job (Healer): Purify.',
   var:{catacombs:'the Gravewife',mire:'the Mire Hag',foundry:'the Ashen Healer',frost:'the Frostbitten Mother',crypt:'Sera of Many Mirrors'}},
  {id:'colossus',name:'The Colossus',hp:[10,6],def:4,g:'golem',
   pre:'"INTRUDERS. FORGE PROTOCOL."',mid:'"CAPTAIN VAEL. CEASE THE RITUAL."',die:'"...flame... was... for warmth..."',
   reveal:'The Heartforge was never meant to resurrect anyone.',
   p1:'Iron Plates: 2 plates (4 each) soak damage. Staggered hits deal double to plates.',
   p2:'Forge Overload: every 2nd round it hits everyone for 3 unless a hero Braces.',
   var:{catacombs:'the Ossuary Colossus',mire:'the Rusted Colossus',foundry:'the Iron Colossus',frost:'the Rimebound Colossus',crypt:'the Twin Colossus'}}
];

const ATTACKS = {
  claw:{name:'Rift Claw',desc:'3 damage to the target.'},
  sweep:{name:'Shadow Sweep',desc:'1 damage to every hero.'},
  doom:{name:'Mark of Doom',desc:'The target draws a Mishap.'},
  gravity:{name:'Gravity Well',desc:'Every hero -1 to rolls next round.'},
  lance:{name:'Void Lance',desc:'4 damage to the weakest hero.'},
  corrupt:{name:'Corrupting Touch',desc:'2 damage and a Mishap to the target.'},
  mend:{name:'Dark Mend',desc:'The boss heals 3.'},
  echo:{name:'Echo Strike',desc:'Repeats the previous attack.'},
  roar:{name:'Rift Roar',desc:'Doom +1, torch -1.'},
  tail:{name:'Tail Whip',desc:'2 damage to two random heroes.'},
  scream:{name:'Silencing Scream',desc:'Every hero is Silenced (no skills) next turn.'},
  pulse:{name:'Collapse Pulse',desc:'1 damage to every hero (2 in phase 3).'},
  twin:{name:'Twin Strike',desc:'2 damage to the target, twice.'},
  heal4:{name:'Rebirth',desc:'The boss heals 4.'},
  stun:{name:'Stun',desc:'The target loses their next turn.'}
};
const DECK = ['claw','sweep','doom','gravity','lance','corrupt','mend','echo','roar','tail','scream','pulse'];

const RAIDS = {
  unmade:{name:'Unmade, the Rift Itself',weak:'rotating',imm:null,g:'eye',
    sig:[['Unwrite','stun'],['Blank Hand','scream'],['Null Point','null']],
    pre:'"You keep coming back. So do I. Shall we stop pretending this ends?"',mid:'"Every Warden. Every run. Every death. I remember all of them."',
    end:['The Unwritten','The Rift collapses into a single blank page. The Wardens write the first line of a new story, and the sky over the title screen turns to dawn.'],
    rule:'Beat 5 other raid bosses in your profile and carry 6 Fragments.',mech:'Its weakness rotates every round.'},
  lyra:{name:'Lyra, the Rift Heart',weak:null,imm:null,g:'girl',
    sig:[["Why Didn't You Come",'stun'],['Hush','heal4'],['Papa?','sweep']],
    pre:'"You carried my pieces all this way. Are you here to put me back together, or to put me out?"',mid:'The Voice and the boss speak together: "It\'s me. It was always me."',
    end:['Redemption','Aldric steps out of the Rift and holds her. The flame relights, the Rift closes, and both fade into embers. Emberfall sees the sun for the first time in eleven years.'],
    rule:'Carry 6 Fragments and follow the Voice at the Rift Gate.',mech:'She cannot be hurt. Calm her Sorrow: Comfort, heal and spend Fragments. Sorrow 0 for 2 rounds in the last phase wins.'},
  hollow:{name:'The Hollow Warden',weak:'Holy',imm:'Shadowed',g:'knight',
    sig:[['Your Own Blade','claw'],['Hollow Oath','corrupt'],['Empty Crown','lance']],
    pre:'"You wear the Rift\'s gifts so well. Let me show you how they fit me."',mid:'"One of you will kneel at the forge when I\'m gone. Choose now."',
    end:["Wardens' Burden",'The hero with the most cursed items takes Aldric\'s place in the Heartforge. The flame burns again, cold and violet.'],
    rule:'Carry 2 or more cursed items.',mech:'Shadow clones of every hero fight beside it; it takes half damage while they stand.'},
  plague:{name:'Sera, the Plague Mother',weak:'Fire',imm:null,g:'hag',
    sig:[['Fever Dream','doom'],["Mother's Embrace",'claw'],['Quarantine','stun']],
    pre:'"Every name in my ledger. I tried to save every one. Let me try again with you."',mid:'"Lyra was my last patient. I couldn\'t save her either."',
    end:['The Grieving Sickness','Sera\'s ledger burns; every name drifts up as light. The plague lifts, but the Rift stays open.'],
    rule:'Draw 8 or more Mishaps.',mech:'Every hero gains a Plague stack each round; 3 stacks = Mishap. Cleanse or heal to clear them. Spore pods burst each round.'},
  bone:{name:'The Bone Sovereign',weak:'Holy',imm:'Shadowed',g:'skull',
    sig:[['March of Kings','tail'],['Bone Throne','heal4'],['Grave Call','sweep']],
    pre:'"How lovely. Bring me your little army."',mid:'"Every Warden who died down here is mine. Marek kneels to me."',
    end:['Tomb of Kings','The dead Wardens are laid to rest. A royal ossuary becomes a shrine.'],
    rule:'Kill 25 or more monsters in the run.',mech:'Three grave totems raise every fallen skeleton again, stronger. Break the totems.'},
  forge:{name:'The Forgemaster Colossus',weak:'Frost',imm:'Burning',g:'golem',
    sig:[['Bellows','sweep'],['Pour Iron','tail'],['Hammerfall','twin']],
    pre:'"The Captain broke my core. I remade it from his city\'s chains."',mid:'"The forge was for warmth. HE taught it to hunger."',
    end:['The Forge Reborn','The Colossus relights the Heartforge as its new core. Emberfall gets its flame back, tended by a machine that never sleeps.'],
    rule:'Fire is your dominant tag.',mech:'Standing still burns: any hero who does not Move takes 1 each round. A 5-point heat shield melts under Frost.'},
  glacivar:{name:'Glacivar the Frost Wyrm',weak:'Fire',imm:'Chilled',g:'dragon',
    sig:[['Frost Breath','sweep'],['Ice Prison','stun'],['Shatter','lance']],
    pre:'"You brought the cold with you, little flames. I can smell it."',mid:'"Let the forge stay dark. Winter is honest."',
    end:['The Long Winter','The wyrm falls asleep in the deep; the Rift is frozen shut, not closed. Emberfall endures a century of winter, safe.'],
    rule:'Frost is your dominant tag.',mech:'Two cold hits freeze a hero until an ally Thaws them.'},
  judge:{name:'The Radiant Judge',weak:'Shadow',imm:'Hallowed',g:'angel',
    sig:[['Verdict','claw'],['Penance','heal4'],['Absolution','mend']],
    pre:'"Holy ones. Then you will not mind being weighed."',mid:'"Your Captain was judged and found wanting. Are you better?"',
    end:['The Last Verdict','The Judge rules the Wardens worthy and seals the Rift with light. Aldric is condemned forever; the city builds a cathedral.'],
    rule:'Holy is your dominant tag, or a Cleric is in the party.',mech:'Each round a hero is judged: roll above 3 + their Mishaps or take 3 and be Silenced.'},
  regent:{name:'The Shadow Regent',weak:'Holy',imm:'Shadowed',g:'crown',
    sig:[['Eclipse','roar'],['Puppet Strings','corrupt'],['Throne of Night','heal4']],
    pre:'"You bathed in shadow to get here. Welcome home."',mid:'"The Captain gave me his grief. You\'ll give me your light."',
    end:['The Eclipse','The Regent is banished; the Rift becomes a night sky under the city. Emberfall lives in permanent dusk, lit by candles.'],
    rule:'Shadow is your dominant tag.',mech:'The raid torch drains each round; at 0 the Regent cannot be hit. Grab Light tokens.'},
  ysmarith:{name:'Ysmarith, the Dragon-God',weak:'Frost',imm:'Burning',g:'dragon',
    sig:[['Wing Gust','sweep'],['Tail Sweep','tail'],['Dragonfire','fire']],
    pre:'"My children carried my voice into the Deep. Now they bring me food?"',mid:'"Kin. Stand aside or burn with them."',
    end:['The Waking Dragon','Ysmarith rises, but the Dragonborn binds it as guardian. Emberfall gains a dragon on its walls.'],
    rule:'A Dragonborn carries 3 or more Fragments.',mech:'Dragonfire is telegraphed: Take Cover or take 5.'},
  dark:{name:'The Endless Dark',weak:'Holy',imm:'Marked',g:'void',
    sig:[['Swallow','roar'],['Many Mouths','adds'],['Lightless Hush','scream']],
    pre:'"..."  then: "You let the flame die. Three times."',mid:'"There was never a bottom. Only me."',
    end:['The Long Night','The Wardens relight a single candle that cannot go out. The Rift is held back, barely, by a vigil that will last forever.'],
    rule:'Let the torch go out 3 or more times.',mech:'Only heroes holding a torch fight at full strength. Intents are always hidden.'},
  grix:{name:'Grix, the Goblin King',weak:'Fire',imm:null,g:'goblin',
    sig:[['Shiny!','steal'],['Tax Collector','tax'],['Golden Throne','heal4']],
    pre:'"Ooh, look at all that GOLD. I\'ll take it. And you."',mid:'"Cousin! Join me! We split it 70-30."',
    end:['The Golden Throne','The party claims the Goblin King\'s hoard and buys Emberfall a new wall. The Rift stays open; business booms.'],
    rule:'Hold 40 or more unspent gold.',mech:'+1 health per gold you carry. He steals each round; loot goblins flee with it.'},
  warden:{name:'The First Warden',weak:null,imm:'all',g:'knight',
    sig:[],
    pre:'"No Warden fell? Then you are worthy of a fair fight."',mid:'"I lit the first flame. Show me you can carry it."',
    end:['The Perfect Oath','The First Warden hands the flame to the party and becomes the stone statue at the city gate. A new Warden order begins.'],
    rule:'Never let a hero be downed.',mech:'A pattern duel. Read his 3-step pattern and pick the right defense for each step. Damage lands only on a Parry Break.'},
  chronarch:{name:'The Chronarch',weak:'Frost',imm:null,g:'clock',
    sig:[['Rewind','heal4'],['Déjà Vu','echo'],['Stopped Clock','stun']],
    pre:'"You bent time to survive. I am what bends back."',mid:'"We\'ve done this before. You lost last time."',
    end:['Broken Time','Time snaps back to the night the flame went out. The Wardens stop Aldric\'s ritual. Nobody remembers the Rift, except the party.'],
    rule:'Use Time Stop or Rewind.',mech:'Each round it replays last round\'s attack as well as its new one.'},
  aldric:{name:'Aldric Vael, the Rift Lord',weak:'rotating',imm:null,g:'lord',
    sig:[['Grief Lance','lance'],["Captain's Order",'gravity'],["Father's Rage",'twin']],
    pre:'"Turn back. You have no idea what I lost."',mid:'The Voice calls out: "Papa, stop."',
    end:['Victory','Aldric falls. The flame is relit, but Lyra\'s Voice goes silent. The Wardens return to a city that cheers and a forge that weeps.'],
    rule:'The default.',mech:'Phase 1: iron plates. Phase 2: Rift Wraiths. Phase 3: the arena collapses and the Doom Strike comes.'}
};
const GATE_ORDER = ['unmade','lyra','hollow','plague','bone','judge','ysmarith','forge','glacivar','regent','dark','grix','warden','chronarch','aldric'];

const DUEL = {
  def:{Slash:'Block',Lunge:'Dodge',Overhead:'Parry',Sweep:'Dodge',Feint:'Parry','Shield Bash':'Block','Rising Cut':'Parry',Kick:'Block'},
  counter:{Slash:1,Lunge:1,Feint:1,'Rising Cut':1,Kick:1},
  p:[[['Slash','Slash','Lunge'],['Lunge','Overhead','Slash'],['Kick','Slash','Overhead'],['Slash','Sweep','Slash']],
     [['Feint','Overhead','Feint'],['Sweep','Kick','Lunge'],['Shield Bash','Feint','Sweep'],['Rising Cut','Lunge','Overhead']],
     [['Slash','Feint','Rising Cut'],['Overhead','Overhead','Sweep'],['Lunge','Kick','Feint'],['Feint','Feint','Shield Bash']]]
};

const VOICE = {
  c1:['"Warm yourselves. The dark is patient, but so am I."','"You found his words. He wasn\'t always cruel."'],
  c2:['"Down is the only way. Up is where the cold lives now."','"The doll... I named her after... no. She named me."'],
  c3:['"At the bottom there is a door. Behind it, someone waits."','"At the bottom there is a door. Behind it, someone waits."']
};

const INTRO = [
  ['The Heartforge','Beneath the city of Emberfall burned the Heartforge, a furnace that held the Rift shut for four hundred years.'],
  ['Seven Banners','Seven Warden families tended its flame. At their center stood Captain Aldric Vael.'],
  ['The Night It Failed','Eleven years ago the flame went out. The floor cracked open.'],
  ['The Hollow Deep','Things poured up out of the dark. The gates of the lower city were sealed behind them.'],
  ['Emberfall, Now','The city lives in a cold half-light. The Rift has a name now: the Hollow Deep.'],
  ['The Ember Council','The Council has summoned new Wardens. You.'],
  ['The Oath','"We carry the flame down." The torch you carry is that flame. Do not let it die.']
];

const BANTER = {
  human:'"That crest on the wall. That\'s my family\'s. Painted over."',
  dwarf:'"My great-grandmother laid these bricks. Badly."',
  elf:'"I\'ve seen this place in a story. It ended badly."',
  orc:'"These are the ones who left my clan to die."',
  halfling:'"Smugglers\' rule: there\'s always a back way."',
  tiefling:'"Something down here is calling me cousin. I hate that."',
  goblin:'"Mine. Ours. Mostly mine."',
  dragonborn:'"Do you hear that? Something huge is breathing below."'
};

const CODEX = {
  heartforge:['The Heartforge','A furnace under Emberfall that sealed the Rift for 400 years, tended by seven Warden families.'],
  marek:["Marek's Desertion",'"Day 3. The flame is out. I am taking my family over the wall. Forgive me, Captain."'],
  plague:['The Plague of Grief','"Sickness of grief. No cure. The Captain\'s daughter is worse today."'],
  core:['The Colossus Core','The Colossus tried to stop Aldric. He shattered its core and poured his own blood into the forge.'],
  aldric:['Aldric and Lyra','Aldric used the Heartforge to try to bring back his daughter Lyra. It failed, and the Rift feeds on his grief.'],
  council:['The Ember Council','The Council sends Wardens down the Hollow Deep. Few come back up.'],
  forge:['The Forge Ledger','The Heartforge was built for warmth. Its makers wrote that it must never be fed blood.']
};
