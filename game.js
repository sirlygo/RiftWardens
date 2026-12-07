// Rift Wardens: Hollow Deep — engine
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LV = [0, 0, 5, 15, 25];
const COLORS = ['#f0a43a', '#5fb6ea', '#e06b86', '#8fd36b'];
const TAG4 = ['Fire', 'Frost', 'Holy', 'Shadow'];
const TAGC = {Fire:'#ff7a2f', Frost:'#7fd3ff', Holy:'#ffe9a3', Shadow:'#a27bff'};
const AFFIX = ['vampiric','explosive','shielded','swift','frenzied','splitting','thieving','warded'];
const GLYPHC = {skull:'#ece2cc',rat:'#b19a82',beast:'#c2ab8f',ghost:'#b9cbff',knight:'#a7b0ba',slime:'#93d45c',wisp:'#dcf77f',golem:'#949aa5',imp:'#ff7d3d',bat:'#a3dcff',eye:'#cfaaff',goblin:'#7fd65c',hag:'#86b591',girl:'#ffdcaa',dragon:'#a3dcff',angel:'#fff1b8',crown:'#9a77e0',void:'#cfaaff',clock:'#dcc47e',lord:'#d4504f'};

let G = null, P = loadProfile();
const UI = {modal:null, setup:null, intro:0, tab:'bosses', duel:[], flash:null, board:null, boardDay:null, boardSize:1, boardError:null, me:null, dailyStatus:null, dailySync:null, restoreKey:''};

// ---------- persistence ----------
function loadProfile(){
  const d = {introSeen:0,beaten:[],shards:0,runs:0,wins:0,codex:[],bestiary:[],mute:0,last:null,deaths:0,leaderboardName:''};
  try { return Object.assign(d, JSON.parse(localStorage.getItem('rw_profile') || '{}')); } catch(e){ return d; }
}
function saveProfile(){ try { localStorage.setItem('rw_profile', JSON.stringify(P)); } catch(e){} }
function save(){ if(!G || G.over) return; try { localStorage.setItem('rw_run', JSON.stringify(G)); } catch(e){} }
function clearSave(){ try { localStorage.removeItem('rw_run'); } catch(e){} }
function hasSave(){ try { return !!localStorage.getItem('rw_run'); } catch(e){ return false; } }
function hasPendingDaily(){ try { return !!localStorage.getItem('rw_daily_pending'); } catch(e){ return false; } }

// Shared daily standings and Rift Seals are stored by the Cloudflare Worker.
const DAILY_API_URL = 'https://riftwardens-leaderboard.hilliardvictor.workers.dev';
function wardenKey(){ try { return localStorage.getItem('rw_warden_key') || ''; } catch(e){ return ''; } }
async function dailyRequest(path, data, token = wardenKey()){
  if(!DAILY_API_URL) throw new Error('The daily leaderboard is not connected yet.');
  const response = await fetch(DAILY_API_URL + path, {method:data ? 'POST' : 'GET', headers:{'Content-Type':'application/json', ...(token ? {'Authorization':'Bearer ' + token} : {})}, ...(data ? {body:JSON.stringify(data)} : {})});
  const result = await response.json().catch(() => ({}));
  if(!response.ok) throw new Error(result.error || 'The leaderboard is unavailable.');
  return result;
}
async function ensureWarden(name){
  const key = wardenKey();
  if(key){ const me = await dailyRequest('/v1/me'); UI.me = me.player.name === name ? me.player : await dailyRequest('/v1/player/name', {name}); return {created:false}; }
  const player = await dailyRequest('/v1/player', {name}, '');
  localStorage.setItem('rw_warden_key', player.token);
  UI.me = {id:player.id, name:player.name, seals:player.seals};
  return {created:true, key:player.token};
}
function dailySnapshot(g){ return {runId:g.dailyRunId, day:g.dailyDate, partySize:g.partySize || g.heroes.length, floors:g.stats.floorsCleared, rounds:g.stats.rounds, kills:g.stats.kills}; }
async function syncDaily(snapshot, final){
  const me = await dailyRequest('/v1/me?partySize=' + snapshot.partySize + '&runId=' + encodeURIComponent(snapshot.runId));
  if(!me.run || me.run.id !== snapshot.runId || me.run.day !== snapshot.day) throw new Error('This daily attempt can no longer be submitted.');
  if(me.run.status === 'finished') return;
  for(let floor = me.run.floors + 1; floor <= snapshot.floors; floor++)
    await dailyRequest('/v1/runs/progress', {...snapshot, floors:floor});
  if(final) await dailyRequest('/v1/runs/finish', snapshot);
}
function queueDailySync(snapshot, final = false){
  if(!snapshot.runId) return;
  if(final){
    UI.dailyStatus = 'Submitting daily score…';
    try { localStorage.setItem('rw_daily_pending', JSON.stringify(snapshot)); } catch(e){}
  }
  UI.dailySync = (UI.dailySync || Promise.resolve()).catch(() => {}).then(() => syncDaily(snapshot, final)).then(() => {
    if(final){ UI.dailyStatus = 'Score submitted to the daily leaderboard.'; try { localStorage.removeItem('rw_daily_pending'); } catch(e){} render(); }
  }).catch(error => {
    if(final){ UI.dailyStatus = `Score not submitted: ${error.message}`; render(); }
  });
}
async function startRankedDaily(cfg){
  UI.modal = {title:'Connecting to the leaderboard', body:'Reserving today’s ranked run…', opts:[]}; render();
  try {
    const account = await ensureWarden(cfg.playerName);
    const start = await dailyRequest('/v1/runs/start', {partySize:cfg.heroes.length});
    if(start.day !== cfg.day || start.seed !== cfg.seed || start.mod !== cfg.mod || start.partySize !== cfg.heroes.length) throw new Error('The daily run has reset. Open Daily Endless Run again.');
    cfg.runId = start.runId;
    if(account.created){
      UI.modal = {title:'Save your Warden Key', body:`<p>This key protects your leaderboard name and Rift Seals. Save it somewhere safe so you can recover them on another device.</p><code class="warden-key">${esc(account.key)}</code>`, opts:[{label:'I saved it — start run', fn:() => newRun(cfg)}]};
      render();
    } else { UI.modal = null; newRun(cfg); render(); }
  } catch(error){ UI.modal = {title:'Daily run unavailable', body:`<p>${esc(error.message)}</p>`, opts:[{label:'Back to setup', fn:() => { UI.screen='setup'; }}]}; render(); }
}
function startConfiguredRun(cfg){ if(cfg.daily){ startRankedDaily(cfg); return 1; } newRun(cfg); }

// ---------- rng ----------
function hashSeed(s){ let h = 1779033703 ^ s.length; for(let i=0;i<s.length;i++){ h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = h<<13 | h>>>19; } return h>>>0; }
function rnd(){ let t = (G.rs = (G.rs + 0x6D2B79F5) >>> 0); t = Math.imul(t ^ t>>>15, t|1); t ^= t + Math.imul(t ^ t>>>7, t|61); return ((t ^ t>>>14)>>>0) / 4294967296; }
const ri = (a,b) => a + Math.floor(rnd()*(b-a+1));
const pick = a => a[Math.floor(rnd()*a.length)];
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
const d6 = () => 1 + Math.floor(rnd()*6);

// ---------- audio ----------
let AC = null;
function sfx(k){
  if(P.mute) return;
  const S = {roll:[320,.06,'square',640],hit:[200,.14,'sawtooth',90],miss:[140,.12,'triangle',90],hurt:[110,.2,'sawtooth',45],coin:[880,.1,'sine',1400],mishap:[230,.35,'triangle',60],level:[520,.4,'sine',1040],boss:[70,.7,'sawtooth',38],reveal:[460,.05,'sine',560],combo:[660,.22,'square',1180],heal:[600,.25,'sine',900]}[k];
  if(!S) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = S[2]; o.frequency.setValueAtTime(S[0], t); o.frequency.exponentialRampToValueAtTime(S[3], t + S[1]);
    g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + S[1] + .05);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + S[1] + .06);
  } catch(e){}
}

// ---------- sprites ----------
const SP = {
 skull:'<path d="M16 4c-6 0-10 4-10 10 0 3 1.5 5 3 6v4h3v-2h2v2h4v-2h2v2h3v-4c1.5-1 3-3 3-6 0-6-4-10-10-10z" fill="@"/><circle cx="12" cy="14" r="2.6" fill="#111"/><circle cx="20" cy="14" r="2.6" fill="#111"/><path d="M15 18h2l-1 2z" fill="#111"/>',
 rat:'<ellipse cx="15" cy="19" rx="9" ry="6" fill="@"/><circle cx="23" cy="15" r="4" fill="@"/><circle cx="24.5" cy="14" r="1" fill="#111"/><path d="M6 20c-4 0-4 5-1 6" stroke="@" stroke-width="1.5" fill="none"/><circle cx="21" cy="11" r="2" fill="@"/>',
 beast:'<path d="M5 22l3-8 5-3h7l4-4 2 3-1 4 3 3-2 3h-4l-2 4h-3l1-4h-6l-1 4H7z" fill="@"/><circle cx="24" cy="12" r="1" fill="#111"/>',
 ghost:'<path d="M8 28V14a8 8 0 0116 0v14l-3-3-2 3-3-3-3 3-2-3z" fill="@" opacity=".92"/><circle cx="13" cy="14" r="2" fill="#111"/><circle cx="19" cy="14" r="2" fill="#111"/>',
 knight:'<path d="M10 28v-9l-2-3V9l8-5 8 5v7l-2 3v9z" fill="@"/><rect x="11" y="11" width="10" height="2.5" fill="#111"/>',
 slime:'<path d="M5 26c0-9 5-15 11-15s11 6 11 15z" fill="@"/><circle cx="12" cy="19" r="2" fill="#111"/><circle cx="20" cy="19" r="2" fill="#111"/>',
 wisp:'<circle cx="16" cy="15" r="11" fill="@" opacity=".25"/><circle cx="16" cy="15" r="7" fill="@" opacity=".9"/><path d="M12 22c0 4 4 6 4 6s4-2 4-6" fill="@" opacity=".6"/>',
 golem:'<rect x="7" y="9" width="18" height="14" rx="2" fill="@"/><rect x="11" y="4" width="10" height="7" rx="1.5" fill="@"/><rect x="3" y="11" width="4" height="10" rx="1.5" fill="@"/><rect x="25" y="11" width="4" height="10" rx="1.5" fill="@"/><rect x="9" y="23" width="5" height="6" fill="@"/><rect x="18" y="23" width="5" height="6" fill="@"/><rect x="13" y="6.5" width="6" height="2" fill="#ff8a2a"/>',
 imp:'<circle cx="16" cy="17" r="8" fill="@"/><path d="M9 11l-3-6 6 4zM23 11l3-6-6 4z" fill="@"/><circle cx="13" cy="16" r="1.6" fill="#111"/><circle cx="19" cy="16" r="1.6" fill="#111"/><path d="M13 21h6" stroke="#111"/>',
 bat:'<path d="M13 15L2 11l4 6-2 3 7-2zM19 15l11-4-4 6 2 3-7-2z" fill="@"/><circle cx="16" cy="16" r="4.5" fill="@"/><path d="M13 12l1-3 1 3M17 12l1-3 1 3" fill="@"/>',
 eye:'<path d="M3 16c5-8 21-8 26 0-5 8-21 8-26 0z" fill="@"/><circle cx="16" cy="16" r="5" fill="#111"/><circle cx="17.5" cy="14.5" r="1.5" fill="#fff"/>',
 goblin:'<circle cx="16" cy="15" r="8" fill="@"/><path d="M8 13L1 9l6 8zM24 13l7-4-6 8z" fill="@"/><circle cx="13" cy="14" r="1.5" fill="#111"/><circle cx="19" cy="14" r="1.5" fill="#111"/><path d="M12 19q4 3 8 0" stroke="#111" fill="none"/><rect x="11" y="24" width="10" height="5" rx="1" fill="#e8c34a"/>',
 hag:'<path d="M16 2l-8 12h16z" fill="@"/><path d="M4 14h24" stroke="@" stroke-width="2"/><circle cx="16" cy="18" r="5" fill="@"/><path d="M9 30c0-5 3-7 7-7s7 2 7 7z" fill="@"/>',
 girl:'<circle cx="16" cy="12" r="6" fill="@"/><path d="M9 29l3-11h8l3 11z" fill="@"/><path d="M10 10c0-5 12-5 12 0" stroke="@" stroke-width="3" fill="none"/>',
 dragon:'<path d="M4 24c4-2 6-6 8-12l4 4 4-8 2 6 6-2-4 7 3 5H17l-3 4z" fill="@"/><circle cx="22" cy="13" r="1.2" fill="#111"/>',
 angel:'<circle cx="16" cy="10" r="4" fill="@"/><ellipse cx="16" cy="4" rx="5" ry="1.5" fill="none" stroke="@"/><path d="M12 15h8l3 14H9z" fill="@"/><path d="M12 16L2 10l3 9zM20 16l10-6-3 9z" fill="@" opacity=".7"/>',
 crown:'<path d="M6 12l4 5 6-9 6 9 4-5v10H6z" fill="@"/><circle cx="16" cy="26" r="4" fill="@" opacity=".6"/>',
 void:'<circle cx="16" cy="16" r="12" fill="#000"/><circle cx="16" cy="16" r="12" fill="none" stroke="@" stroke-width="2" stroke-dasharray="3 3"/><circle cx="12" cy="14" r="1.5" fill="@"/><circle cx="20" cy="14" r="1.5" fill="@"/>',
 clock:'<circle cx="16" cy="16" r="12" fill="@"/><circle cx="16" cy="16" r="9" fill="#111"/><path d="M16 9v7l5 3" stroke="@" stroke-width="2" fill="none"/>',
 lord:'<path d="M16 2l3 4h-6z" fill="@"/><circle cx="16" cy="10.5" r="4.5" fill="@"/><path d="M6 29l4-14h12l4 14z" fill="@"/><path d="M10 15L3 29h5zM22 15l7 14h-5z" fill="@" opacity=".6"/><circle cx="14.5" cy="10.5" r="1" fill="#ff3d3d"/><circle cx="17.5" cy="10.5" r="1" fill="#ff3d3d"/>',
 sword:'<path d="M16 3l2 3v14h-4V6z" fill="@"/><rect x="10" y="20" width="12" height="2.5" fill="@"/><rect x="15" y="22" width="2" height="6" fill="@"/>',
 bow:'<path d="M10 4c10 4 10 20 0 24" stroke="@" stroke-width="2.5" fill="none"/><path d="M10 4v24M5 16h21M23 13l3 3-3 3" stroke="@" stroke-width="1.6" fill="none"/>',
 star:'<path d="M16 3l3.5 8.5L28 13l-6.5 6 2 9L16 23.5 8.5 28l2-9L4 13l8.5-1.5z" fill="@"/>',
 dagger:'<path d="M23 4l2 2-10 10-2-2z" fill="@"/><path d="M10 14l8 8-2 2-8-8z" fill="@"/><path d="M10 19l-5 5 3 3 5-5" fill="@"/>',
 sun:'<circle cx="16" cy="16" r="6" fill="@"/><g stroke="@" stroke-width="2"><path d="M16 2v5M16 25v5M2 16h5M25 16h5M6 6l3.5 3.5M22.5 22.5L26 26M6 26l3.5-3.5M22.5 9.5L26 6"/></g>',
 chest:'<path d="M5 14c0-6 22-6 22 0v11H5z" fill="@"/><rect x="5" y="15" width="22" height="2" fill="#2a1a08"/><rect x="14" y="14" width="4" height="6" fill="#ffd36b"/>',
 open:'<rect x="5" y="15" width="22" height="10" fill="@" opacity=".55"/><path d="M5 15l3-8h16l3 8" fill="none" stroke="@" stroke-width="1.5" opacity=".55"/>',
 trap:'<path d="M4 26h24M7 26l3-10 3 10M13 26l3-12 3 12M19 26l3-10 3 10" stroke="@" stroke-width="2" fill="none"/>',
 shrine:'<path d="M8 28h16l-2-4H10z" fill="@"/><rect x="12" y="10" width="8" height="14" fill="@"/><path d="M16 3c3 3 3 6 0 7-3-1-3-4 0-7z" fill="#ffc75a"/>',
 q:'<circle cx="16" cy="16" r="12" fill="none" stroke="@" stroke-width="2"/><path d="M12 12a4 4 0 118 0c0 3-4 3-4 6M16 21.5v2.5" stroke="@" stroke-width="2.4" fill="none"/>',
 door:'<path d="M8 28V10a8 8 0 0116 0v18z" fill="@"/><rect x="14" y="16" width="4" height="6" fill="#111"/>',
 stairs:'<path d="M4 28h6v-6h6v-6h6v-6h6v18z" fill="@"/>',
 mem:'<path d="M16 3l9 9-9 17-9-17z" fill="@"/><path d="M16 3l-9 9h18z" fill="#fff" opacity=".35"/>',
 boss:'<path d="M6 14l4-6 3 5 3-8 3 8 3-5 4 6z" fill="#ffcf4a"/><path d="M16 12c-6 0-9 4-9 9 0 3 2 4 3 5v3h12v-3c1-1 3-2 3-5 0-5-3-9-9-9z" fill="@"/><circle cx="12.5" cy="20" r="2.2" fill="#111"/><circle cx="19.5" cy="20" r="2.2" fill="#111"/>',
 flame:'<path d="M16 3c5 7 8 11 8 16a8 8 0 01-16 0c0-5 3-9 8-16z" fill="#ff8a2c"/><path d="M16 13c2.5 3 4 5.5 4 8a4 4 0 01-8 0c0-2.5 1.5-5 4-8z" fill="#ffe08a"/>'
};
const spr = (k, c) => `<svg viewBox="0 0 32 32" aria-hidden="true">${(SP[k] || SP.skull).replace(/@/g, c || GLYPHC[k] || '#ddd')}</svg>`;
const heroGender = h => h.gender || (h.race === 'elf' || h.race === 'tiefling' ? 'female' : 'male');
const heroArt = h => `race-${h.race} gender-${heroGender(h)}`;
const portrait = h => `portrait ${heroArt(h)}`;
const PAINTED_CREATURES = new Set(['skull','rat','beast','ghost','knight','slime','wisp','golem','imp','bat','eye','goblin','hag','girl','dragon','angel']);
const creature = (g, c) => `<span class="creature-art ${PAINTED_CREATURES.has(g) ? 'painted' : ''} creature-${g}">${spr(g, c)}</span>`;
const bossPortrait = (id, g) => `<span class="raid-art raid-${id}">${spr(g)}</span>`;

// ---------- small helpers ----------
const item = id => ITEMS.find(i => i.id === id);
const biomeKey = () => G.biomes[(G.floor - 1) % G.biomes.length];
const floorBoss = () => FLOOR_BOSSES[(G.floor - 1) % FLOOR_BOSSES.length];
const hasM = (h, id) => h.mishaps.some(m => m.id === id);
const hasS = (h, id) => h.scars.includes(id);
const hasR = (h, id) => h.relics.includes(id);
const partyR = id => G.heroes.some(h => hasR(h, id));
const alive = () => G.heroes.filter(h => !h.down);
const cur = () => G.heroes[G.cur];
const tileAt = (x, y) => (x<0||y<0||x>5||y>5) ? null : G.map[y*6 + x];
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const nbrs = (x, y) => [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy]) => tileAt(x+dx, y+dy)).filter(Boolean);
const heroesAt = (x, y) => G.heroes.filter(h => !h.down && h.x === x && h.y === y);
const liveMons = t => t ? t.mons.filter(m => !m.dead) : [];
const fmtB = b => b >= 0 ? `+${b}` : `${b}`;
function log(m, c=''){ if(!G) return; G.log.push([m, c]); if(G.log.length > 150) G.log.shift(); }

function wTag(h){ const w = h.gear.W && item(h.gear.W); return w ? w.tag || null : null; }
function gearList(h){ return ['W','A','T'].map(s => h.gear[s]).filter(Boolean).map(item).filter(it => !(it.s === 'T' && hasS(h, 'irongrip'))); }
function gearAtk(h){
  let a = 0;
  for(const it of gearList(h)){
    let v = it.atk || 0;
    if(v && it.tag){
      if(hasR(h, 'frozenheart')) v += it.tag === 'Frost' ? 1 : it.tag === 'Fire' ? -1 : 0;
      if(hasR(h, 'smolder')) v += it.tag === 'Fire' ? 1 : it.tag === 'Frost' ? -1 : 0;
      if(h.sub === 'pyromancer' && it.tag === 'Fire') v++;
    }
    a += v;
  }
  if(hasS(h, 'bonded') && h.gear.W) a++;
  return a;
}
function maxHp(h){
  if(G && G.mod === 'glass') return 3 + (h.lvl >= 3 ? 1 : 0) + (h.f.bonusHp || 0);
  let m = 8 + (h.race === 'elf' ? -1 : 0) + (h.race === 'orc' ? 1 : 0) + (h.lvl >= 3 ? 1 : 0) + (hasR(h,'glassheart') ? 2 : 0) + (h.gear.A === 'yetihide' ? 1 : 0) + (h.f.bonusHp || 0);
  if(hasM(h, 'ribs')) m--; if(hasS(h, 'bloodfrenzy')) m--;
  return Math.max(2, m);
}
function atk(h, m){
  let a = 1 + (h.lvl >= 2 ? 1 : 0) + (h.lvl >= 4 ? 1 : 0) + gearAtk(h);
  if(hasM(h,'brokenarm')) a--; if(hasS(h,'irongrip')) a++;
  if(hasR(h,'bargain')) a += 2;
  if(hasR(h,'scarcol')) a += h.mishaps.length + h.scars.length;
  if(h.sub === 'berserker' && h.hp*2 < maxHp(h)) a++;
  if(G.mod === 'glass') a += 2;
  if(h.race === 'tiefling' && G.torch === 0) a += 2;
  if(m && (m.champ || m.elite || m.boss) && hasR(h,'trophy')) a++;
  if(m && m.boss && h.race === 'halfling') a--;
  if(hasS(h,'lonewolf') && !G.enc && heroesAt(h.x,h.y).length === 1) a++;
  return a;
}
function def(h){ return gearList(h).reduce((s,i) => s + (i.def || 0), 0) + (h.cls === 'warrior' ? 1 : 0) + (h.race === 'dwarf' ? 1 : 0) + (hasR(h,'dscale') ? 1 : 0) + (h.t.taunt ? 1 : 0) + (hasS(h,'hardened') ? 1 : 0); }
function move(h){
  let m = CLASSES[h.cls].move - (h.race === 'dwarf' ? 1 : 0) - (hasM(h,'crushedleg') ? 1 : 0) - (hasS(h,'pegleg') ? 1 : 0) + (h.t.mv || 0);
  if(partyR('whistle') && G.round === 1) m++;
  return Math.max(1, m);
}
function baseDmg(h, m, el){
  let d = 2 + (h.lvl >= 3 ? 1 : 0) + (h.race === 'orc' && h.hp < maxHp(h) ? 1 : 0);
  const w = h.gear.W;
  if(w === 'mirestaff' || w === 'wyrmspear') d++;
  if(hasS(h,'bloodfrenzy') && h.hp*2 < maxHp(h)) d++;
  if(hasR(h,'aldricEmber') && m.raid) d++;
  if(h.skills.includes('poisonblade')) d++;
  if(G.t.gambit > 0) d += 2;
  const tag = el || wTag(h);
  if(tag && weakOf(m) === tag) d += 2;
  if(m.sh && h.sub === 'inquisitor') d += 2;
  if(m.sh && hasS(h,'rifttouched')) d += 2;
  if(el === 'Fire' && h.sub === 'pyromancer') d++;
  if(h.cls === 'rogue' && m.hp === m.max) d++;
  if(h.sub === 'assassin' && !m.boss && m.hp === m.max) d *= 2;
  return d;
}
function spellDmg(h, n, el){ return n + (h.cls === 'mage' ? 1 : 0) + (el === 'Fire' && h.sub === 'pyromancer' ? 1 : 0); }
function weakOf(m){
  if(m.boss && G.enc){ if(G.enc.kind === 'floor') return G.fbWeak[G.floor]; return G.enc.weak; }
  return m.weak || null;
}
function seesHidden(){
  return G.heroes.some(h => h.cls === 'ranger' || h.sub === 'pathfinder' || hasR(h,'shell') || hasS(h,'riftsight') || h.gear.W === 'whisperblade') || G.flags.mirror === G.floor;
}
function gainXP(h, n){ if(!h || n <= 0) return; h.xp += n; }
function xpAll(n){ G.heroes.forEach(h => gainXP(h, n)); log(`Every hero gains ${n} XP.`, 'good'); }
function addGold(n){
  if(n <= 0) return;
  if(G.mod === 'hoard') n *= 2;
  if(partyR('magnet')) n = Math.ceil(n * 1.5);
  if(G.heroes.some(h => hasS(h,'midas'))) n *= 2;
  G.gold += n; sfx('coin');
}
function addDoom(n, why){
  G.doom = Math.min(12, G.doom + n);
  if(why) log(`Doom +${n} (${why}). The Rift stirs: ${G.doom}/12.`, 'bad');
  if(G.doom >= 12) lose('Doom reached 12. The Rift swallowed Emberfall.');
}
const TORCH_MAX = 12;
function setTorch(v){
  const was = G.torch;
  G.torch = Math.max(0, Math.min(TORCH_MAX, v));
  if(was > 0 && G.torch === 0){
    const st = G.heroes.find(h => hasR(h,'sparetorch') && !h.f.spareUsed);
    if(st && !st.f.spareUsedRun){ st.f.spareUsedRun = 1; st.relics = st.relics.filter(r => r !== 'sparetorch'); G.torch = TORCH_MAX; log('The Spare Torch catches. Full flame again!', 'good'); return; }
    G.track.torchOuts++;
    log('The torch gutters out. DARKNESS: monsters +1, and every failed roll draws a Mishap.', 'bad');
    addDoom(1, 'the torch went out');
  }
}
function codex(id){ if(id && !P.codex.includes(id)){ P.codex.push(id); saveProfile(); log(`Codex: ${CODEX[id][0]}.`, 'lore'); } }
function frag(cx){
  if(G.frags >= 6){ log('You already carry every Fragment you can.'); return; }
  G.frags++; codex(cx);
  log(`Ember Fragment found (${G.frags}/6). It is warm, like a hand.`, 'lore');
  if(partyR('locket')) alive().forEach(h => heal(h, 2));
}

// ---------- items ----------
function randItem(rar, lean){
  let pool = ITEMS.filter(i => i.r === rar && !i.cursed);
  if(lean && rnd() < .5){ const p2 = pool.filter(i => lean.includes(i.tag)); if(p2.length) pool = p2; }
  return pick(pool).id;
}
function lootRarity(){ const r = rnd(), f = G.floor; if(f === 1) return r < .7 ? 'C' : 'R'; if(f === 2) return r < .4 ? 'C' : r < .9 ? 'R' : 'E'; return r < .2 ? 'C' : r < .75 ? 'R' : 'E'; }
function giveItem(id, who){ G.stash.push(id); const it = item(id); log(`${who ? who.name + ' finds' : 'Found'} ${it.name} (${{C:'Common',R:'Rare',E:'Epic'}[it.r]}${it.cursed?', Cursed':''}). It is in the party stash.`, 'loot'); sfx('coin'); }
function giveCons(h, k){
  if(h.pack.length >= 3){ const o = alive().find(x => x.pack.length < 3); if(!o){ log(`No room to carry the ${CONSUMABLES[k].name}.`); return; } h = o; }
  h.pack.push(k); log(`${h.name} pockets a ${CONSUMABLES[k].name}.`, 'loot');
}
function giveRelic(h, id){ h.relics.push(id); log(`${h.name} takes the relic ${RELICS[id].name}: ${RELICS[id].desc}.`, 'loot'); if(id === 'glassheart' || id === 'yetihide') h.hp = Math.min(maxHp(h), h.hp + 2); }
function relicPool(){ const owned = G.heroes.flatMap(h => h.relics); return Object.keys(RELICS).filter(k => !RELICS[k].start && !owned.includes(k) && !['wick','doll','aldricEmber'].includes(k)); }

// ---------- monsters ----------
function newIntent(m){
  if(!m.it.length){ m.intent = null; return; }
  let c = pick(m.it); m.hid = false;
  if(c === 'h'){ const o = m.it.filter(x => x !== 'h'); c = o.length ? pick(o) : 'a1'; m.hid = true; }
  else if(G.torch === 0 && rnd() < .3) m.hid = true;
  m.intent = c;
}
function mkMon(def, o = {}){
  const f = o.floor || G.floor, depth = G.daily ? Math.floor((f - 1) / 3) : 0, sc = f >= 2 ? 1 : 0, hb = f >= 3 ? 1 : 0;
  const m = {u: G.uid++, id: def.id, name: def.name, n: def.n + (o.noScale ? 0 : sc + Math.min(2, Math.floor(depth / 2))), hp: def.hp + (o.noScale ? 0 : hb + depth), a: def.a, it: def.it.slice(), r: def.r || 0, g: def.g, fx: def.fx || null,
    sh: def.tag === 'Shadow', weak: def.weak || null, elite: !!def.elite, ct: null, intent: null, hid: false, guard: false, skip: false, charged: false, x: 0, y: 0};
  let champ = o.champ;
  if(champ === undefined) champ = !m.elite && def.id !== 'tgoblin' && rnd() < (G.mod === 'champnight' ? 1/3 : 1/8);
  if(champ){
    m.champ = true; m.n++; m.hp++;
    m.affix = [G.mod === 'hoard' ? 'thieving' : pick(AFFIX)];
    if(f === 3){ const a2 = pick(AFFIX); if(!m.affix.includes(a2)) m.affix.push(a2); }
    if(m.affix.includes('warded')) m.ward = pick(Object.keys(TAGS));
  }
  m.max = m.hp; newIntent(m); return m;
}
function placeMon(m, t){ m.x = t.x; m.y = t.y; t.mons.push(m); return m; }
function spawnOn(t, defOrId){
  const B = BIOMES[biomeKey()];
  const def = typeof defOrId === 'string' ? (B.mons.find(d => d.id === defOrId) || Object.values(BIOMES).flatMap(b => b.mons).find(d => d.id === defOrId)) : defOrId;
  if(G.enc){ const m = mkMon(def, {champ:false}); G.enc.adds.push(m); log(`${m.name} joins the fight.`, 'bad'); return m; }
  const m = placeMon(mkMon(def), t); log(`${m.name}${m.champ ? ' (Champion: ' + m.affix.join(', ') + ')' : ''} appears!`, 'bad'); return m;
}
function weakestDef(){ const B = BIOMES[biomeKey()]; return B.mons.slice().sort((a,b) => a.n - b.n)[0]; }
function findMon(u){
  if(G.enc){ if(G.enc.boss.u === u) return G.enc.boss; const a = G.enc.adds.find(m => m.u === u); if(a) return a; }
  if(G.map) for(const t of G.map) for(const m of t.mons) if(m.u === u) return m;
  return null;
}
function moveMon(m, t){ const o = tileAt(m.x, m.y); if(o) o.mons = o.mons.filter(x => x !== m); placeMon(m, t); }
function nearestHero(m, maxd){ let best = null, bd = 99; for(const h of alive()){ const d = dist(m, h); if(d <= maxd && d < bd){ bd = d; best = h; } } return best; }
function stepToward(m, h, away){
  const opts = nbrs(m.x, m.y).filter(t => t.rev && t.type !== 'boss' && t.type !== 'stairs');
  const d0 = dist(m, h); let best = null, bd = away ? -1 : 99;
  for(const t of opts){ const d = Math.abs(t.x-h.x) + Math.abs(t.y-h.y); if(away ? d > bd : d < bd){ bd = d; best = t; } }
  if(!best || (away ? bd <= d0 : bd >= d0)) return false;
  moveMon(m, best); return true;
}
function pickTarget(hs){
  hs = hs.filter(h => !h.down); if(!hs.length) return null;
  const tn = hs.filter(h => h.t.taunt); if(tn.length) return tn[0];
  const mk = hs.filter(h => hasM(h,'markrift') || hasS(h,'rifttouched') || h.gear.T === 'riftEye' || h.race === 'goblin');
  if(mk.length) return mk[0];
  return hs.slice().sort((a,b) => a.hp - b.hp)[0];
}
function applyTag(m, tag){
  if(!m || m.dead) return;
  const e = G.enc;
  if(m.ward === tag || (m.boss && e && (e.imm === tag || e.imm === 'all')) || (tag === 'Burning' && m.fx === 'immBurn')){ log(`${m.name} is immune to ${tag}.`); return; }
  m.ct = tag;
}
function trig(m, tag, h){
  if(!m || m.ct !== tag) return false;
  m.ct = null; G.stats.combos++; sfx('combo'); UI.flash = `COMBO! ${tag}`;
  log(`COMBO! ${h ? h.name + ' triggers ' : ''}${tag} on ${m.name}. ${pick(['"Together!"','"Now THAT is teamwork."'])}`, 'combo');
  if(h && partyR('combosigil')) gainXP(h, 1);
  return true;
}
function enemiesLocal(h){ if(G.enc) return encEnemies(); return liveMons(tileAt(h.x, h.y)); }
function enemiesRange(h, r){
  if(G.enc) return encEnemies();
  r = Math.max(0, r + (hasS(h,'squint') ? 1 : 0) - (hasM(h,'blackeye') ? 1 : 0));
  const out = [];
  for(const t of G.map) if(t.rev && dist(t, h) <= r) out.push(...liveMons(t));
  return out;
}
function encEnemies(){ const e = G.enc; const l = e.adds.filter(m => !m.dead); if(!e.boss.dead && e.id !== 'lyra') l.unshift(e.boss); else if(e.id === 'lyra' && !e.boss.dead) l.unshift(e.boss); return l; }
function isUntargetable(m){
  const e = G.enc; if(!m.boss || !e) return false;
  return e.d.nullR === G.round || (e.id === 'regent' && e.d.torch <= 0);
}

// ---------- rolling, damage ----------
function roll(h, o = {}){
  let n = d6(), crit = false;
  if(o.adv){ const b = d6(); n = Math.max(n, b); }
  if(hasR(h,'gdice')){ const b = d6(); crit = n === 6 && b === 6; n = Math.min(n, b); }
  if(n === 1 && hasR(h,'coin') && !h.f.coin){ h.f.coin = 1; log(`${h.name}'s Lucky Coin spins: re-roll.`); n = d6(); }
  if(n === 1 && h.sub === 'chronomancer' && !h.f.chrono){ h.f.chrono = 1; log(`${h.name} bends time: re-roll.`); n = d6(); }
  if(n === 1 && h.race === 'halfling' && !h.f.halfling){ h.f.halfling = 1; log(`${h.name} ducks a bad omen: re-roll.`); n = d6(); }
  const b = (o.bonus || 0) + (h.t.bless ? 1 : 0) + (h.t.luck ? 2 : 0) - (h.t.minus1 ? 1 : 0) - (hasM(h,'whispers') && G.torch < 4 ? 1 : 0) + (hasR(h,'riftshard') ? 1 : 0);
  UI.die = {n, fresh: 1}; sfx('roll');
  const one = n === 1 || (n === 2 && hasM(h,'unlucky'));
  if(one && !hasS(h,'steady')){
    drawMishap(h, 'a natural 1'); if(hasR(h,'bargain')) drawMishap(h, "the Devil's Bargain");
  }
  if(n === 6 && hasS(h,'fool')) h.t.fool = 1;
  return {n, tot: n + b, crit, b};
}
function attack(h, m, o = {}){
  if(!m || m.dead || h.down) return false;
  const e = G.enc;
  if(isUntargetable(m)){ log(`${m.name} cannot be touched right now.`, 'warn'); return false; }
  if(e && e.id === 'lyra' && m.boss){ e.d.sorrow = Math.min(10, e.d.sorrow + 1); log(`${h.name}'s strike passes through Lyra like smoke. Her Sorrow rises to ${e.d.sorrow}.`, 'bad'); return false; }
  let auto = !!o.auto;
  if(o.trigStag && trig(m, 'Staggered', h)) auto = true;
  let bonus = atk(h, m) + (o.bonus || 0);
  if(trig(m, 'Marked', h)){ bonus += 2; gainXP(h, 1); }
  if(e && e.kind === 'floor' && e.variant === 'mire') bonus--;
  if(e && e.id === 'dark' && !e.d.torches.includes(h.id)) bonus--;
  const num = m.n + (m.guard && h.sub !== 'sharpshooter' ? 2 : 0) + (G.torch === 0 ? 1 : 0);
  let n = 6, tot = 99, crit = false;
  if(!auto){ const r = roll(h, {bonus, adv: o.adv}); n = r.n; tot = r.tot; crit = r.crit; }
  if(h.down) return false;
  const hit = auto || (n !== 1 && tot >= num);
  const tag = o.el || wTag(h);
  if(tag) G.track.tags[tag] = (G.track.tags[tag] || 0) + 1;
  if(hit){
    let d = baseDmg(h, m, o.el) + (o.dmg || 0) + (crit ? 2 : 0), mult = o.mult || 1;
    if(o.trigChill && trig(m, 'Chilled', h)) mult *= 2;
    if(m.plates && m.plates.length && trig(m, 'Staggered', h)) mult *= 2;
    d *= mult;
    log(`${h.name} ${auto ? 'strikes true' : `rolls ${n}${fmtB(tot - n)} = ${tot} vs ${num}`}: hits ${m.name} for ${d}.`, 'good'); sfx('hit');
    if(o.trigHallow && trig(m, 'Hallowed', h)) hallowBurst(h, m);
    hurtEnemy(m, d, {h, el: tag, killshot: o.killshot});
    if(!m.dead){
      if(o.apply) applyTag(m, o.apply);
      else if(h.t.hallowNext){ applyTag(m, 'Hallowed'); h.t.hallowNext = 0; }
      else if(h.gear.W === 'glacier') applyTag(m, 'Chilled');
      if(e && e.id === 'forge' && (tag === 'Frost') && e.d.shield > 0){ e.d.shield = Math.max(0, e.d.shield - 2); log('Frost cracks the heat shield.', 'good'); }
    }
    if(o.trigBurn) burnSpread(m, h);
  } else {
    log(`${h.name} rolls ${n}${fmtB(tot - n)} = ${tot} vs ${num}: miss.`, 'warn'); sfx('miss');
    if(!o.noRet && m.intent && m.intent[0] === 'a' && !m.hid) hurtHero(h, 1, {pierce: true, why: 'counterattack'});
    if(G.torch === 0 && !h.down) drawMishap(h, 'a failed roll in the dark');
  }
  return hit;
}
function hallowBurst(h, m){
  alive().forEach(x => heal(x, h.gear.W === 'hfbrand' ? 2 : 1));
  if(!m.dead) hurtEnemy(m, 2, {h, el: 'Holy'});
  log('Hallowed light bursts: the party heals and the foe burns.', 'good');
}
function burnSpread(m, h){
  if(!trig(m, 'Burning', h)) return;
  const list = G.enc ? encEnemies() : liveMons(tileAt(m.x, m.y));
  const extra = partyR('forgeheart') ? 2 : 1;
  list.forEach(x => hurtEnemy(x, extra, {h, el: 'Fire'}));
  log('The flames spread to everything nearby!', 'combo');
}
function hurtEnemy(m, d, o = {}){
  if(!m || m.dead || d <= 0) return;
  const e = G.enc;
  if(m.hm) d += 1;
  if(m.boss && e){
    if(e.id === 'aldric' && e.phase === 3) d += 1;
    if(e.d.shield > 0){ const s = Math.min(e.d.shield, d); e.d.shield -= s; d -= s; log(`The heat shield soaks ${s}.`); if(e.d.shield <= 0) log('The heat shield collapses!', 'good'); if(d <= 0) return; }
    if(halfDmg()) d = Math.ceil(d / 2);
    if(m.shell > 0){
      if(o.el === 'Fire'){ m.shell = 0; log(`Fire shatters ${m.name}'s ice shell!`, 'good'); }
      else { const s = Math.min(m.shell, d); m.shell -= s; d -= s; log(`The ice shell absorbs ${s}${m.shell ? '' : ' and breaks'}.`); if(d <= 0) return; }
    }
    if(m.plates && m.plates.length){
      if(o.killshot){ m.plates = []; log('Killshot shatters every plate!', 'good'); }
      while(d > 0 && m.plates.length){ const t = Math.min(d, m.plates[0]); m.plates[0] -= t; d -= t; if(m.plates[0] <= 0){ m.plates.shift(); log('An iron plate breaks away!', 'good'); } }
      if(d <= 0) return;
    }
  }
  if(m.affix && m.affix.includes('shielded') && m.sUsed !== G.round){ m.sUsed = G.round; log(`${m.name}'s ward turns the first blow this round.`); return; }
  m.hp -= d;
  if(e && m.boss) e.dmgRound += d;
  if(m.hp <= 0) killEnemy(m, o.h);
  else if(m.boss) checkPhase();
}
function killEnemy(m, h){
  m.hp = 0; m.dead = true;
  const e = G.enc;
  if(m.boss){ bossDefeated(); return; }
  if(e) e.adds = e.adds.filter(x => x !== m);
  else { const t = tileAt(m.x, m.y); if(t) t.mons = t.mons.filter(x => x !== m); }
  G.stats.kills++;
  if(!P.bestiary.includes(m.name)){ P.bestiary.push(m.name); saveProfile(); }
  log(`${m.name} falls.`, 'good');
  if(!m.totem && !m.pod && m.clone == null && !m.loot){
    let xp = m.elite ? 3 : m.champ ? 2 : 1;
    if(h){ if(h.gear.W === 'mareksaber') xp++; if(h.t.fool) xp *= 2; gainXP(h, xp); }
    let g = m.elite ? 3 : m.champ ? 2 : (rnd() < .5 ? 1 : 0);
    if(h && h.sub === 'trickster') g++;
    if(g) addGold(g);
    if(h && hasR(h,'chalice')) heal(h, 1, {chalice: 1});
    if(h && h.gear.W === 'sunsteel' && m.sh) heal(h, 1);
    if(m.champ){ G.stats.champs++; giveItem(randItem('R')); }
    if(m.elite) giveItem(randItem('R', BIOMES[biomeKey()].tags));
  }
  if(m.id === 'tgoblin'){ G.gob.done = 1; G.stats.goblins++; addGold(10); giveItem(randItem('E')); log('GOBLIN HOARD! 10 gold and an Epic treasure!', 'loot'); }
  if(m.loot){ if(m.loot.gold) { G.gold += m.loot.gold; log(`You win back ${m.loot.gold} gold.`, 'good'); } if(m.loot.item){ G.stash.push(m.loot.item); log(`You win back ${item(m.loot.item).name}.`, 'good'); } }
  if(m.fx === 'explode' || (m.affix && m.affix.includes('explosive'))){
    const hs = e ? [pick(alive())].filter(Boolean) : heroesAt(m.x, m.y);
    hs.forEach(x => hurtHero(x, 1, {pierce: true})); log(`${m.name} bursts!`, 'bad');
  }
  if(m.affix && m.affix.includes('splitting')){
    for(let i=0;i<2;i++){ const c = mkMon({id:m.id,name:'Split '+m.name,n:Math.max(2,m.n-2),hp:1,a:1,it:['a1'],g:m.g}, {champ:false, noScale:true}); if(e) e.adds.push(c); else placeMon(c, tileAt(m.x, m.y)); }
    log(`${m.name} splits in two!`, 'bad');
  }
  if(e) encOnKill(m);
  else { const t = tileAt(m.x, m.y); if(t && !liveMons(t).length){ const hs = heroesAt(t.x, t.y).filter(x => !x.down && x.hp < maxHp(x)); if(hs.length){ hs.forEach(x => heal(x, 1)); log('The room falls quiet. A moment to breathe (+1 health).', 'good'); } if(t.type === 'memory' && !t.done) log('The Memory Shrine is unguarded now. Search it.', 'lore'); } }
}

function hurtHero(h, n, o = {}){
  if(!h || h.down || n <= 0) return 0;
  if(G.t.bastion > 0 && !o.redir){ const b = G.heroes[G.t.bastionHero]; if(b && !b.down && b !== h){ log(`${b.name} takes the blow meant for ${h.name}.`); return hurtHero(b, Math.ceil(n/2), {...o, redir: 1}); } }
  if(G.t.aegis > 0){ log(`${h.name} is shielded by the Aegis.`); return 0; }
  if(!o.pierce) n = Math.max(1, n - def(h));
  if(h.t.sanct) n--;
  if(G.heroes.some(g => g !== h && !g.down && g.sub === 'guardian' && (G.enc || (g.x === h.x && g.y === h.y)))) n--;
  if(h.t.shield > 0 && n > 0){ const s = Math.min(h.t.shield, n); h.t.shield -= s; n -= s; }
  if(h.skills.includes('ironskin') && !h.t.iron && n > 0){ h.t.iron = 1; n--; }
  if(hasS(h,'ghostfriend') && !h.f.ghost && n > 0){ h.f.ghost = 1; log(`${h.name}'s Ghost Friend catches the blow.`); n = 0; }
  if(hasR(h,'glassheart') && h.hp >= maxHp(h)) n *= 2;
  n = Math.max(0, n);
  if(!n){ log(`${h.name} takes no damage.`); return 0; }
  h.hp -= n; G.stats.dmg += n; sfx('hurt');
  if(o.why) log(`${h.name} takes ${n} (${o.why}).`, 'bad');
  if(h.hp <= 0){
    if(h.t.unbreak){ h.hp = 1; log(`${h.name} is UNBREAKABLE!`, 'good'); }
    else { h.hp = 0; h.down = true; G.track.downed = true; log(`${h.name} is DOWNED!`, 'bad'); if(!alive().length) lose(`${h.name} fell last. The party was lost in the dark.`); }
  }
  if(G.enc && G.enc.id === 'glacivar' && o.cold && !h.down){
    h.f.cold = (h.f.cold || 0) + 1;
    if(h.f.cold >= 2){ h.f.cold = 0; h.f.frozen = 1; log(`${h.name} is FROZEN solid! An ally must Thaw them.`, 'bad'); }
  }
  return n;
}
function heal(h, n, o = {}){
  if(!h || h.down || n <= 0) return 0;
  if(o.from && o.from !== h && hasM(h,'hollowvoice')){ log(`${h.name}'s Hollow Voice refuses the help.`); return 0; }
  if(o.from && o.from.cls === 'cleric') n++;
  if(o.from && o.from.sub === 'lightbringer') n++;
  if(partyR('chalice') && hasR(h,'chalice') && !o.chalice) n = Math.max(1, Math.floor(n/2));
  if(h.race === 'tiefling') n = Math.max(1, Math.floor(n/2));
  if(hasS(h,'hardened')) n = Math.max(1, n-1);
  let cap = maxHp(h); if(h.gear.A === 'crownmail') cap = Math.min(cap, 4);
  const was = h.hp; h.hp = Math.min(cap, h.hp + n);
  if(h.hp > was) sfx('heal');
  const e = G.enc;
  if(e && e.id === 'lyra' && o.from){ e.d.sorrow = Math.max(0, e.d.sorrow - 1); }
  if(e && e.id === 'plague' && o.from){ e.d.st[h.id] = 0; }
  return h.hp - was;
}

// ---------- mishaps ----------
function drawMishap(h, why, forceId){
  if(!h || h.down) return;
  if(G.sanctuary){ log('Sanctuary holds. No Mishap is drawn.', 'good'); return; }
  if(h.gear.A === 'tabard' && !h.f.tabard){ h.f.tabard = 1; log(`${h.name}'s Warden's Tabard turns a Mishap aside.`, 'good'); return; }
  let id = forceId;
  if(!id){ if(!G.mdeck.length) G.mdeck = buildMishapDeck(); id = G.mdeck.pop(); }
  const M = MISHAPS[id];
  if(M.k === 'curse' && hasS(h,'stare')){ log(`${h.name}'s Thousand-Yard Stare shrugs off ${M.name}.`); return; }
  if(id === 'hex' && hasS(h,'hexproof')) return;
  if(M.k === 'curse' && hasR(h,'doll') && !h.f.doll){ h.f.doll = 1; log(`The Stitched Doll takes the ${M.name} curse instead of ${h.name}.`, 'good'); return; }
  sfx('mishap'); G.stats.mishaps++; G.badluck++;
  log(`MISHAP: ${h.name} draws ${M.name} (${why}). ${M.desc}.`, 'bad');
  UI.flash = M.name;
  if(M.k === 'party') partyTrouble(id, h);
  else if(!hasM(h, id) || M.n > 1){ h.mishaps.push({id, c: 0}); if(id === 'ribs') h.hp = Math.min(h.hp, maxHp(h)); }
  if(!h.f['sl_' + M.k]){ h.f['sl_' + M.k] = 1; gainXP(h, 1); log(`Silver Lining: ${h.name} gains 1 XP.`); }
  if(hasR(h,'tome')) gainXP(h, 1);
  if(G.badluck >= (5)){ G.badluck = 0; dread(); }
}
function buildMishapDeck(){ const d = []; for(const [k, M] of Object.entries(MISHAPS)) if(M.n) for(let i=0;i<M.n;i++) d.push(k); return shuffle(d); }
function partyTrouble(id, h){
  if(id === 'snuffed') setTorch(G.torch - 2);
  else if(id === 'lost') alive().forEach(x => { if(x.pack.length) x.pack.splice(ri(0, x.pack.length-1), 1); });
  else if(id === 'alarm') spawnOn(G.enc ? null : tileAt(h.x, h.y), weakestDef());
  else if(id === 'cavein'){ hurtHero(h, 1, {pierce: true, why: 'falling rock'}); setTorch(G.torch - 1); }
  else if(id === 'wrongturn' && !G.enc){
    const fd = G.map.filter(t => !t.rev && t.type !== 'boss'); if(fd.length >= 2){ shuffle(fd); swapTiles(fd[0], fd[1]); }
  } else if(id === 'stampede' && !G.enc){
    for(const t of G.map) if(t.rev) for(const m of liveMons(t).slice()){ if(m.id === 'tgoblin') continue; const tg = nearestHero(m, 6); if(tg){ stepToward(m, tg); stepToward(m, tg); } }
  }
}
function swapTiles(a, b){ for(const k of ['type','mons','armed','ev','locked','frag','done','searched']){ const v = a[k]; a[k] = b[k]; b[k] = v; } a.mons.forEach(m => { m.x = a.x; m.y = a.y; }); b.mons.forEach(m => { m.x = b.x; m.y = b.y; }); }
function dread(){
  const k = pick(['quake','hunt','tide','lights','bell','watch']);
  G.stats.dreads++;
  const h = cur() && !cur().down ? cur() : alive()[0];
  if(k === 'quake'){ log('DREAD: Rift Quake! The unseen tiles shift and the torch shakes (-2).', 'bad'); if(!G.enc){ const fd = shuffle(G.map.filter(t => !t.rev && t.type !== 'boss')); for(let i=0;i+1<fd.length;i+=2) swapTiles(fd[i], fd[i+1]); } setTorch(G.torch - 2); }
  else if(k === 'hunt'){ log('DREAD: Hunting Party! An Elite finds you.', 'bad'); spawnOn(G.enc ? null : tileAt(h.x, h.y), BIOMES[biomeKey()].elite); }
  else if(k === 'tide'){ log('DREAD: Black Tide! Every hero draws a Mishap.', 'bad'); G.badluck = -10; alive().forEach(x => drawMishap(x, 'the Black Tide')); G.badluck = 0; }
  else if(k === 'lights'){ log('DREAD: Lights Out! The torch drops to 1.', 'bad'); setTorch(1); }
  else if(k === 'bell'){ log('DREAD: Doom Bell!', 'bad'); addDoom(2, 'the Doom Bell'); }
  else { G.riftBonus += 5; log('DREAD: The Rift Watches. Whatever waits at the Rift Gate gains 5 health.', 'bad'); }
}

// ---------- run setup ----------
function newRun(cfg){
  const seedStr = cfg.seed || Math.random().toString(36).slice(2, 8).toUpperCase();
  G = {v:1, seed: seedStr, rs: hashSeed(seedStr), uid: 1, mod: cfg.mod, quick: cfg.quick, daily: !!cfg.daily, dailyDate: cfg.daily ? cfg.day : null, dailyRunId: cfg.runId || null, partySize:cfg.heroes.length,
    floors: cfg.daily ? null : cfg.quick ? 2 : 3, floor: 0, heroes: [], map: null, enc: null, torch: 12, doom: 0, gold: 0, frags: 0, round: 1, cur: 0, order: [],
    log: [], stash: [], biomes: [], fbWeak: {}, flags: {}, t: {}, gob: null, badluck: 0, riftBonus: 0, mdeck: [], ev: null, screen: 'map', over: false,
    stats: {kills:0, mishaps:0, combos:0, champs:0, goblins:0, dmg:0, rounds:0, dreads:0, floorsCleared:0, start: Date.now()},
    track: {tags:{}, torchOuts:0, downed:false, time:false}, usedEv: [], camp: null, shardsRun: 0};
  if(G.mod === 'random'){ G.mod = pick(['torchbearer','glass','pacifist','hoard','champnight']); G.randomMod = true; }
  G.biomes = shuffle(Object.keys(BIOMES)).slice(0, cfg.daily ? Object.keys(BIOMES).length : 3);
  G.mdeck = buildMishapDeck();
  cfg.heroes.forEach((s, i) => {
    const h = {id: i, name: s.name || ['Bram','Ilsa','Corvin','Nessa'][i], race: s.race, gender: heroGender(s), cls: s.cls, color: COLORS[i], hp: 6, lvl: 1, xp: 0,
      gear: {W: null, A: null, T: null}, pack: ['heal'], skills: [CLASSES[s.cls].starter], sub: null, cap: null, capUsed: false,
      mishaps: [], scars: [], relics: [s.relic], uses: {}, room: {}, x: 0, y: 0, moves: 0, acted: false, down: false, t: {}, nx: {}, f: {}};
    G.heroes.push(h);
  });
  G.heroes.forEach(h => {
    h.hp = maxHp(h);
    if(hasR(h,'tome')) h.mishaps.push({id: pick(['brokenarm','crushedleg','bleeding']), c: 0});
    if(hasR(h,'crown')){ const c = pick(ITEMS.filter(i => i.cursed)); h.gear[c.s] = c.id; }
    if(G.mod === 'cursed'){ const c = pick(ITEMS.filter(i => i.cursed && !h.gear[i.s])); if(c) h.gear[c.s] = c.id; h.mishaps.push({id: pick(['hex','markrift','coldhands']), c: 0}); }
    h.hp = maxHp(h);
  });
  P.runs++; saveProfile();
  log(`Seed ${G.seed}. The Wardens descend: ${G.heroes.map(h => `${h.name} the ${RACES[h.race].name} ${CLASSES[h.cls].name}`).join(', ')}.`, 'lore');
  if(G.mod !== 'standard') log(`Run modifier: ${MODS[G.mod][0]}. ${MODS[G.mod][1]}`, 'lore');
  startFloor();
}
const MODS = {
  standard:['Standard','No change.'], torchbearer:['Torchbearer','The torch burns 2 per round.'], glass:['Glass Cannon','3 health, +2 attack.'],
  cursed:['Cursed Start','Each hero starts with a cursed Epic and a Curse.'], pacifist:["Pacifist's Path",'Half the monsters, double the traps.'],
  hoard:['Big Hoard','Double gold; every Champion is Thieving.'], champnight:['Champion Night','1 in 3 monsters is a Champion.'], random:['Random','A surprise modifier.']
};

function startFloor(){
  G.floor++; G.enc = null; G.round = 1; G.t = {}; G.ev = null; G.screen = 'map';
  if(G.daily && G.floor > 1 && (G.floor - 1) % G.biomes.length === 0) G.usedEv = [];
  const bk = biomeKey(), B = BIOMES[bk];
  G.fbWeak[G.floor] = pick(B.tags.concat(TAG4));
  B.tags.forEach(t => G.track.tags[t] = (G.track.tags[t] || 0) + 1);
  const cells = [];
  for(let y=0;y<6;y++) for(let x=0;x<6;x++) cells.push({x, y, type: 'empty', rev: false, mons: [], done: false});
  G.map = cells;
  const start = cells[0]; start.type = 'start'; start.rev = true;
  const bossT = pick(cells.filter(t => t.x + t.y >= 8)); bossT.type = 'boss'; bossT.rev = true;
  const rest = shuffle(cells.filter(t => t !== start && t !== bossT && !(t.x + t.y === 1)));
  const pac = G.mod === 'pacifist';
  const plan = [].concat(Array(pac ? 3 : Math.min(8, 3 + G.heroes.length + (G.floor > 1 ? 1 : 0))).fill('mon'), Array(pac ? 6 : 3).fill('trap'), Array(4).fill('chest'), ['shrine','echo','event','event','door','memory']);
  plan.forEach((k, i) => { const t = rest[i]; if(t) t.type = k; });
  const evPool = shuffle(B.events.concat(['weeping','well','altar','mimic','bargain','bridge','traveler']).filter(e => !G.usedEv.includes(e)));
  for(const t of cells){
    if(t.type === 'mon'){ const c = G.floor === 1 ? (rnd() < .15 * G.heroes.length ? 2 : 1) : ri(1, 2 + (G.heroes.length >= 3 ? 1 : 0)) - (rnd() < .3 ? 1 : 0); for(let i=0;i<Math.max(1, c);i++) placeMon(mkMon(pick(G.floor === 1 ? B.mons.slice(0, 4) : B.mons)), t); }
    if(t.type === 'trap') t.armed = true;
    if(t.type === 'echo') t.ev = 'echo' + Math.min(3, G.floor);
    if(t.type === 'event'){ t.ev = evPool.shift() || 'weeping'; G.usedEv.push(t.ev); }
    if(t.type === 'door') t.locked = true;
    if(t.type === 'memory'){ t.frag = true; placeMon(mkMon(B.elite), t); }
  }
  G.heroes.forEach(h => {
    h.x = 0; h.y = 0; h.uses = {}; h.room = {}; h.t = {}; h.nx = {};
    ['coin','tabard','doll','chrono','ghost','breath','halfling'].forEach(k => delete h.f[k]);
  });
  let torch = TORCH_MAX - (partyR('lantern') ? 1 : 0);
  G.heroes.forEach(h => { if(h.gear.T === 'torchcharm') torch++; if(hasM(h,'haunted') || hasS(h,'ghostfriend')) torch--; });
  G.torch = Math.max(1, Math.min(TORCH_MAX, torch));
  if(partyR('riftshard')) addDoom(1, 'the Rift Shard');
  if(G.heroes.some(h => h.gear.W === 'clapper')){ const t = pick(cells.filter(c => c.type === 'empty')); if(t) placeMon(mkMon(B.mons[1]), t); }
  G.gob = (rnd() < .33 || partyR('goblinmap')) ? {at: ri(2, 4)} : null;
  const elves = G.heroes.filter(h => h.race === 'elf').length;
  if(elves){ const fd = shuffle(cells.filter(t => !t.rev && t.type !== 'boss')).slice(0, 2 * elves); fd.forEach(t => t.rev = true); log('Elven eyes pick out the shape of the dark ahead.'); }
  const FB = floorBoss();
  log(`FLOOR ${G.floor}: ${B.name}. Somewhere below waits ${FB.name}, ${FB.var[bk]}.`, 'lore');
  if(G.floor === 1) codex('heartforge');
  G.order = G.heroes.map((h, i) => ({i, b: 0}));
  nextTurn();
}

// ---------- turns ----------
function beginTurn(h, bonus){
  h.acted = false; h.moves = bonus ? 0 : move(h);
  UI.duel[h.id] = [];
  if(!bonus && h.t.stun){ log(`${h.name} is stunned and loses the turn.`, 'bad'); return false; }
  if(h.f.frozen){ h.f.fz = (h.f.fz || 0) + 1; if(h.f.fz >= 2){ h.f.frozen = 0; h.f.fz = 0; log(`${h.name} cracks free of the ice.`, 'good'); } else { log(`${h.name} is frozen solid.`, 'bad'); return false; } }
  if(bonus) log(`${h.name} takes a bonus action.`, 'good');
  return true;
}
function nextTurn(){
  while(G.order.length){
    const o = G.order.shift(), h = G.heroes[o.i];
    if(h.down) continue;
    G.cur = o.i;
    if(!beginTurn(h, o.b)) continue;
    save(); render(); return;
  }
  endRound();
}
function endTurn(){ if(!G || G.over) return; nextTurn(); }
function endRound(){
  G.stats.rounds++;
  if(G.enc) encPhase(); else { monstersAct(); goblinTick(); }
  if(G.over) return;
  burnTorch();
  if(G.over) return;
  for(const h of G.heroes){ h.t = Object.assign({}, h.nx || {}); h.nx = {}; }
  G.sanctuary = false;
  ['gambit','bastion','aegis'].forEach(k => { if(G.t[k] > 0) G.t[k]--; });
  G.round++;
  if(G.enc){ G.enc.round++; G.enc.dmgRound = 0; }
  G.order = G.heroes.map((h, i) => ({i, b: 0})).filter(o => !G.heroes[o.i].down);
  if(!G.order.length){ lose('The party fell in the dark.'); return; }
  nextTurn();
}
function burnTorch(){
  let n = G.mod === 'torchbearer' ? 2 : 1;
  if(partyR('lantern') && G.round % 4 === 0) n--;
  if(partyR('wick') && G.round % 10 === 0) n--;
  if(G.heroes.some(h => h.race === 'dragonborn' && !h.down) && G.round % 3 === 0) n++;
  if(G.enc && G.round % 2 === 0) n--;
  if(G.enc && partyR('dscale') && G.enc.kind === 'floor') n++;
  if(n > 0) setTorch(G.torch - n);
  if(G.torch === 0 && !G.enc && !G.over){ G.dark = (G.dark || 0) + 1; if(G.dark % 3 === 0) addDoom(1, 'the dark presses in'); }
}
function after(){
  if(!G || G.over){ render(); return; }
  const h = cur();
  if(h.down || (h.acted && (G.enc || h.moves <= 0) && !freeActs(h).length)){ endTurn(); return; }
  save(); render();
}

// ---------- map: monsters act ----------
function monstersAct(){
  const list = [];
  for(const t of G.map) if(t.rev) for(const m of t.mons) if(!m.dead && m.id !== 'tgoblin') list.push(m);
  for(const m of list){
    if(m.dead || G.over) continue;
    actMonster(m);
    if(!m.dead && m.fx === 'twiceEven' && G.round % 2 === 0) actMonster(m);
    if(!m.dead && m.affix && m.affix.includes('swift') && !heroesAt(m.x, m.y).length) actMonster(m);
  }
}
function actMonster(m){
  if(m.skip){ m.skip = false; log(`${m.name} is held fast and loses its action.`); newIntent(m); return; }
  const it = m.intent || 'a1', k = it[0];
  m.guard = false;
  if(m.fx === 'regen' && m.hp < m.max && m.ct !== 'Burning'){ m.hp++; }
  if(m.affix && m.affix.includes('frenzied')) m.fr = (m.fr || 0) + 1;
  const near = alive().filter(h => dist(m, h) <= (m.r || 0));
  if(k === 'a'){
    if(near.length){
      const h = pickTarget(near);
      if(h.t.smoke){ h.t.smoke = 0; log(`${m.name} swings into ${h.name}'s smoke and misses.`); }
      else {
        let n = +it[1] + (G.torch === 0 ? 1 : 0) + (m.fr || 0);
        if(m.fx === 'pack') n += liveMons(tileAt(m.x, m.y)).filter(x => x !== m && x.fx === 'pack').length;
        if(m.charged){ n *= 2; m.charged = false; }
        const dealt = hurtHero(h, n, {why: m.name});
        if(dealt && (m.fx === 'leech' || (m.affix && m.affix.includes('vampiric')))) m.hp = Math.min(m.max, m.hp + 1);
        if(dealt && ((m.affix && m.affix.includes('thieving')) || hasR(h,'magnet')) && G.gold > 0){ G.gold--; log(`${m.name} snatches a gold coin.`, 'bad'); }
      }
    } else if(!m.pin){ const tg = nearestHero(m, 3); if(tg && stepToward(m, tg)) log(`${m.name} creeps toward ${tg.name}.`); }
  } else if(k === 'g'){ m.guard = true; }
  else if(k === 'c'){ const t = tileAt(m.x, m.y); if(t.mons.length < 4 && !m.called){ m.called = 1; m.it = m.it.filter(x => x !== 'c'); if(!m.it.length) m.it = ['a1']; const d = weakestDef(); const nm = mkMon(d, {champ: false}); nm.it = nm.it.filter(x => x !== 'c'); if(!nm.it.length) nm.it = ['a1']; newIntent(nm); placeMon(nm, t); log(`${m.name} calls a ${d.name}.`, 'bad'); } }
  else if(k === 'k'){ const tg = near.length ? pickTarget(near) : nearestHero(m, 1); if(tg) drawMishap(tg, `${m.name}'s curse`); }
  else if(k === 'r'){ if(!m.pin){ const tg = nearestHero(m, 5); if(tg){ stepToward(m, tg); stepToward(m, tg); } } }
  else if(k === 'f'){ m.charged = true; }
  m.pin = false;
  newIntent(m);
}
function goblinTick(){
  const g = G.gob; if(!g || g.done) return;
  if(!g.u){
    if(G.round >= g.at){
      const opts = G.map.filter(t => t.rev && t.type !== 'boss' && t.type !== 'stairs' && !heroesAt(t.x, t.y).length);
      if(!opts.length) return;
      const m = placeMon(mkMon(GOBLIN_DEF, {champ: false}), pick(opts)); g.u = m.u; g.left = 4;
      log('A Treasure Goblin bursts out of a crack, sack clinking! "GET IT!" (4 rounds before it escapes)', 'loot'); sfx('coin');
    }
    return;
  }
  const m = findMon(g.u); if(!m || m.dead){ g.done = 1; return; }
  if(m.skip || m.pin || m.ct === 'Chilled' || m.ct === 'Staggered'){ m.skip = false; m.pin = false; log('The Treasure Goblin is stuck in place!'); }
  else { const h = nearestHero(m, 12); for(let i=0;i<(partyR('goblinmap') ? 1 : 2);i++){ const t = tileAt(m.x, m.y); t.gold = (t.gold || 0) + 1; if(h) stepToward(m, h, true); } }
  g.left--;
  if(g.left <= 0){ const t = tileAt(m.x, m.y); t.mons = t.mons.filter(x => x !== m); g.done = 1; log('The Treasure Goblin dives into a crack and is gone. Only dropped coins remain.', 'warn'); }
}

// ---------- map: movement & tiles ----------
function canStep(h, t){
  if(!h || G.enc || h.down || h.moves <= 0 || UI.modal || G.ev) return false;
  return dist(h, t) === 1;
}
function tryMove(t){
  const h = cur(); if(!canStep(h, t)) return;
  const here = tileAt(h.x, h.y);
  if(liveMons(here).length && liveMons(here).some(m => m.id !== 'tgoblin')){
    if(h.t.smoke){ log(`${h.name} slips away in the smoke.`); }
    else addDoom(2, `${h.name} retreated from a fight`);
    if(G.over) return;
  }
  h.x = t.x; h.y = t.y; h.moves--; h.room = {};
  if(!t.rev){ t.rev = true; sfx('reveal'); onReveal(t, h); }
  onEnter(t, h);
  if(liveMons(t).length) h.moves = 0;
  after();
}
function onReveal(t, h){
  const ms = liveMons(t);
  if(ms.length) log(`${h.name} uncovers ${ms.map(m => m.name + (m.champ ? ' (Champion)' : m.elite ? ' (Elite)' : '')).join(', ')}!`, 'bad');
  else if(t.type === 'boss') log(`${h.name} finds the lair of ${floorBoss().name}. Search it to begin the fight.`, 'lore');
  else if(t.type === 'chest') log('A chest!');
  else if(t.type === 'shrine') log('A cold shrine, still faintly warm at its heart.');
  else if(t.type === 'event' || t.type === 'echo') log('Something waits here. Search to look closer.', 'lore');
  else if(t.type === 'door') log('A locked door, banded in iron.');
  else if(t.type === 'empty' && rnd() < .18) hazard(h);
  if(rnd() < .12 && BANTER[h.race]) log(`${h.name}: ${BANTER[h.race]}`, 'lore');
}
function onEnter(t, h){
  if(t.gold){ addGold(t.gold); log(`${h.name} scoops up ${t.gold} dropped gold.`, 'loot'); t.gold = 0; }
  if(t.type === 'trap' && t.armed) springTrap(t, h);
}
function hazard(h){
  const B = BIOMES[biomeKey()];
  if(h.gear.A === 'cinderplate' || h.gear.T === 'plaguemask' || hasS(h,'pegleg') || (h.race === 'dragonborn' && biomeKey() === 'foundry')){ log(`${B.hazard[0]}: ${h.name} is unbothered.`); return; }
  const r = roll(h, {});
  if(r.tot < 2){ hurtHero(h, 1, {pierce: true, why: B.hazard[0]}); if(biomeKey() === 'mire' || biomeKey() === 'frost') h.moves = 0; }
  else log(`${B.hazard[1]}. ${h.name} steps clear.`);
}
function springTrap(t, h){
  t.armed = false;
  if(G.flags.trapPass === G.floor){ G.flags.trapPass = 0; log('The coin you left at the shrine buys safe passage. The trap stays quiet.', 'good'); return; }
  if(G.heroes.some(x => x.skills.includes('trapmaster')) || h.sub === 'pathfinder' || hasS(h,'pegleg')){ log(`${h.name} spots the trap and disarms it with ease. +1 XP.`, 'good'); gainXP(h, 1); return; }
  const r = roll(h, {});
  if(r.tot <= 2){ log(`TRAP! ${h.name} rolls ${r.tot}.`, 'bad'); hurtHero(h, 1, {pierce: true, why: 'trap'}); drawMishap(h, 'a sprung trap'); }
  else log(`TRAP! ${h.name} rolls ${r.tot} and leaps clear.`, 'warn');
}

// ---------- interact ----------
function interactInfo(h){
  if(G.enc || h.down) return null;
  const t = tileAt(h.x, h.y), blocked = liveMons(t).some(m => m.id !== 'tgoblin');
  if(t.type === 'stairs') return {label: !G.daily && G.floor >= G.floors ? 'Climb to Camp, then the Rift Gate' : 'Descend to Camp', fn: () => toCamp(), free: 1};
  if(blocked) return {label: 'Search (monsters in the way)', dis: 1};
  if(t.type === 'boss') return {label: `Challenge ${floorBoss().name}`, fn: () => startFloorBoss(), free: 1};
  if(t.done) return null;
  if(t.type === 'chest') return {label: 'Open the chest', fn: () => { t.done = true; t.type = 'opened'; const g = Math.max(0, ri(1, 3) - (partyR('compass') ? 1 : 0)) + (h.race === 'goblin' ? 2 : 0); addGold(g); log(`${h.name} opens the chest: ${g} gold.`, 'loot'); giveItem(randItem(lootRarity(), BIOMES[biomeKey()].tags), h); if(rnd() < .4) giveCons(h, pick(Object.keys(CONSUMABLES))); }};
  if(t.type === 'shrine') return {label: 'Kneel at the shrine', fn: () => shrineModal(h, t), free: 1};
  if(t.type === 'event' || t.type === 'echo') return {label: 'Investigate', fn: () => { G.ev = {id: t.ev, i: G.map.indexOf(t), h: h.id}; }, free: 1};
  if(t.type === 'door') return (h.pack.includes('key') || h.cls === 'rogue') ? {label: 'Open the locked door', fn: () => openDoor(h, t)} : {label: 'Locked (needs a Key or a Rogue)', dis: 1};
  if(t.type === 'memory') return {label: 'Touch the Memory Shrine', fn: () => { t.done = true; frag(pick(['council','aldric','forge'])); log('A memory floods in: Aldric at the anvil, a small hand in his.', 'lore'); }};
  if(!t.searched) return {label: 'Search the area', fn: () => searchTile(h, t)};
  return null;
}
function searchTile(h, t){
  t.searched = true;
  const b = (h.gear.T === 'rabbit' ? 1 : 0) - (hasM(h,'sprained') ? 1 : 0) + (hasS(h,'nimble') ? 1 : 0) - (h.race === 'orc' ? 1 : 0) + (h.race === 'human' || h.race === 'elf' ? 1 : 0);
  const r = roll(h, {bonus: b});
  if(r.tot >= 4){ const g = ri(1, 2); addGold(g); log(`${h.name} searches (${r.tot}) and finds ${g} gold.`, 'loot'); if(r.n === 6) giveCons(h, pick(['heal','oil','luck'])); }
  else { log(`${h.name} searches (${r.tot}) and finds only dust.`); if(G.torch === 0) drawMishap(h, 'a failed roll in the dark'); }
}
function openDoor(h, t){
  const ki = h.pack.indexOf('key');
  if(ki >= 0){ h.pack.splice(ki, 1); log(`${h.name} turns the Key.`); }
  else if(h.cls === 'rogue'){ const r = roll(h, {}); if(r.tot < 3){ log(`${h.name} fumbles the lock (${r.tot}).`, 'warn'); return; } log(`${h.name} picks the lock (${r.tot}).`, 'good'); }
  else { log('The door is locked. You need a Key, or a Rogue.', 'warn'); return false; }
  t.done = true; t.type = 'opened'; addGold(2); giveItem(randItem(G.floor >= 3 ? 'E' : 'R'), h);
}
function shrineModal(h, t){
  UI.modal = {title: 'Shrine of the Seven', body: 'The shrine still holds a little warmth. It will answer once.', opts: [
    {label: 'Pray', hint: 'Heroes on this tile heal 2', fn: () => { heroesAt(h.x, h.y).forEach(x => heal(x, 2)); t.done = true; h.acted = true; log(`${h.name} prays. Warmth returns.`, 'good'); }},
    {label: 'Cleanse a Curse', hint: 'Spend 2 XP to lift one Curse', dis: !(h.mishaps.some(m => MISHAPS[m.id].k === 'curse') && h.xp - LV[h.lvl] >= 2), fn: () => { const i = h.mishaps.findIndex(m => MISHAPS[m.id].k === 'curse'); const c = h.mishaps.splice(i, 1)[0]; h.xp -= 2; t.done = true; h.acted = true; log(`${h.name} is cleansed of ${MISHAPS[c.id].name}.`, 'good'); }},
    {label: 'Feed the flame', hint: '2 gold: torch +2', dis: G.gold < 2, fn: () => { G.gold -= 2; setTorch(G.torch + 2); t.done = true; h.acted = true; log('The shrine flame leaps into your torch.', 'good'); }},
    {label: 'Leave it', fn: () => {}}]};
}

// ---------- skills ----------
function sealed(h){ if(!hasM(h,'hex')) return null; const l = h.skills.filter(s => s !== CLASSES[h.cls].starter); return l.length ? l[l.length-1] : null; }
function skillIds(h){ const l = h.skills.slice(); if(h.sub) l.push(SUBS[h.sub].sig); return l; }
function targetsFor(h, id){
  const s = SKILLS[id];
  if(s.tgt === 'enemy') return enemiesLocal(h);
  if(s.tgt === 'range') return enemiesRange(h, s.r);
  if(s.tgt === 'tile'){
    if(G.enc) return encEnemies().length ? ['all'] : [];
    const r = s.r + (hasS(h,'squint') ? 1 : 0) - (hasM(h,'blackeye') ? 1 : 0);
    return G.map.filter(t => t.rev && dist(t, h) <= r && liveMons(t).length);
  }
  if(s.tgt === 'ally') return G.heroes.filter(x => !x.down && (G.enc || dist(x, h) <= s.r) && !(id === 'timewarp' && x === h));
  if(s.tgt === 'downed') return G.heroes.filter(x => x.down && (G.enc || dist(x, h) <= s.r));
  return null;
}
function skillState(h, id){
  const s = SKILLS[id];
  if(s.lim === 'passive') return 'passive';
  if(h.acted) return 'action used';
  if(hasM(h,'concussion') || h.t.silenced) return 'silenced';
  if(sealed(h) === id) return 'sealed by Hex';
  if(s.lim === 'room' && h.room[id]) return 'used this room';
  if(s.lim === 'floor' && h.uses[id]) return 'used this floor';
  if(G.enc && ['keeneye','scout','sleight'].includes(id)) return 'not in a boss fight';
  if(G.enc && G.enc.id === 'warden') return 'not in a duel';
  if(id === 'smitewicked' && !h.mishaps.length) return 'no Mishap to burn';
  if(['cleave','frostnova','divinewrath'].includes(id) && !enemiesLocal(h).length) return 'no foe here';
  if(id === 'arcbolt' && !enemiesRange(h, 2).length) return 'no foe in range';
  if(id === 'whirlwind' && !G.enc && !G.map.filter(t => t.rev && dist(t, h) <= 1).flatMap(liveMons).length) return 'no foe in reach';
  if(id === 'keeneye' &&!G.map.some(t => !t.rev && dist(t, h) <= 2)) return 'nothing hidden nearby';
  const tg = targetsFor(h, id);
  if(tg && !tg.length) return 'no target in range';
  return '';
}
function chooseSkill(h, id){
  const s = SKILLS[id], tg = targetsFor(h, id);
  if(!tg){ doSkill(h, id, null); return; }
  if(tg.length === 1){ doSkill(h, id, tg[0]); return; }
  UI.modal = {title: s.name, body: s.desc, opts: tg.map(t => ({label: tgtLabel(t, h), fn: () => doSkill(h, id, t)})).concat([{label: 'Cancel', fn: () => {}}])};
}
function tgtLabel(t, h){
  if(t === 'all') return 'Every foe in the arena';
  if(t.mons) return `Tile ${String.fromCharCode(65 + t.x)}${t.y + 1}: ${liveMons(t).map(m => m.name).join(', ')}`;
  if(t.cls) return `${t.name}${t === h ? ' (you)' : ''} — ${t.hp}/${maxHp(t)} health${t.down ? ', downed' : ''}`;
  return `${t.name} — ${t.hp} health${t.ct ? ', ' + t.ct : ''}${!G.enc && h && dist(t, h) ? ` (${dist(t, h)} away)` : ''}`;
}
function tileFoes(t){ return t === 'all' ? encEnemies() : liveMons(t); }
function doSkill(h, id, tg){
  if(h.acted) return;
  const r = FX[id](h, tg);
  if(r === false){ render(); return; }
  if(hasM(h,'riftburn') || hasS(h,'battery')) hurtHero(h, 1, {pierce: true, why: 'Rift Burn'});
  if(SKILLS[id].lim === 'room') h.room[id] = 1; else h.uses[id] = 1;
  if(SKILLS[id].el) G.track.tags[SKILLS[id].el] = (G.track.tags[SKILLS[id].el] || 0) + 1;
  h.acted = true;
  after();
}
const FX = {
  shove(h, m){ m.guard = false; h.t.shield = Math.max(h.t.shield || 0, 1); if(G.enc){ m.skip = true; log(`${h.name} shoves ${m.name} off balance and braces for the next blow.`, 'good'); return; } const t = pick(nbrs(m.x, m.y).filter(t => t.rev && t.type !== 'boss')); if(t){ moveMon(m, t); log(`${h.name} shoves ${m.name} back and braces.`, 'good'); } else { m.skip = true; log(`${h.name} slams ${m.name} into the wall and braces.`); } },
  taunt(h){ h.t.taunt = 1; if(G.enc) G.enc.d.held = 1; log(`${h.name} bellows a challenge. Every eye turns to them.`); },
  shieldwall(h, m){ h.t.shield = 2; applyTag(m, 'Staggered'); if(G.enc) G.enc.d.held = 1; log(`${h.name} raises a Shield Wall and bashes ${m.name}: Staggered.`); },
  cleave(h){ enemiesLocal(h).forEach(m => attack(h, m, {trigChill: 1, noRet: 1})); },
  rally(h){ alive().forEach(x => { heal(x, 1, {from: h}); x.t.silenced = 0; }); log(`${h.name} rallies the party.`, 'good'); },
  whirlwind(h){ const l = G.enc ? encEnemies() : G.map.filter(t => t.rev && dist(t, h) <= 1).flatMap(liveMons); l.forEach(m => attack(h, m, {bonus: -1, noRet: 1, trigChill: 1})); },
  keeneye(h){ const fd = G.map.filter(t => !t.rev && dist(t, h) <= 2).sort((a,b) => dist(a,h) - dist(b,h)).slice(0, 2); fd.forEach(t => t.rev = true); log(`${h.name} reads the dark: ${fd.length} tile(s) revealed.`); },
  pindown(h, m){ m.pin = true; applyTag(m, 'Marked'); if(G.enc) G.enc.d.held = 1; log(`${h.name} pins ${m.name} in place: Marked.`); },
  volley(h, t){ tileFoes(t).forEach(m => attack(h, m, {noRet: 1, trigBurn: 1})); },
  scout(h){ G.map.filter(t => dist(t, h) <= 2).forEach(t => t.rev = true); log(`${h.name} scouts ahead.`); },
  headshot(h, m){ attack(h, m, {bonus: 2, trigStag: 1, noRet: dist(m, h) > 0 || !!G.enc}); },
  huntersmark(h, m){ m.hm = 1; applyTag(m, 'Marked'); log(`${h.name} marks ${m.name} for death: +1 damage from every source.`); },
  spark(h, m){ attack(h, m, {bonus: -1, dmg:1, noRet: G.enc ? 0 : dist(m, h) > 0}); },
  fireball(h, t){ tileFoes(t).forEach(m => { hurtEnemy(m, spellDmg(h, 2, 'Fire') + (weakOf(m) === 'Fire' ? 2 : 0), {h, el: 'Fire'}); applyTag(m, 'Burning'); }); log(`${h.name} hurls a Fireball!`, 'good'); },
  frostnova(h){ enemiesLocal(h).forEach(m => { m.skip = true; applyTag(m, 'Chilled'); if(G.enc && G.enc.id === 'forge' && m.boss) G.enc.d.shield = Math.max(0, G.enc.d.shield - 3); }); if(h.gear.W === 'mirestaff') enemiesLocal(h).forEach(m => hurtEnemy(m, spellDmg(h, 1, 'Frost'), {h, el:'Frost'})); log(`${h.name}'s Frost Nova locks everything nearby in ice.`, 'good'); },
  arcbolt(h){ const l = enemiesRange(h, 2).slice(0, 3); l.forEach(m => { hurtEnemy(m, spellDmg(h, 1), {h}); burnSpread(m, h); }); log(`Lightning arcs between ${l.length} foe(s).`, 'good'); },
  meteor(h, t){ const main = tileFoes(t); main.forEach(m => { hurtEnemy(m, spellDmg(h, 4, 'Fire') + (weakOf(m) === 'Fire' ? 2 : 0), {h, el: 'Fire'}); applyTag(m, 'Burning'); }); if(t !== 'all') G.map.filter(x => dist(x, t) === 1).flatMap(liveMons).forEach(m => hurtEnemy(m, spellDmg(h, 1, 'Fire'), {h, el: 'Fire'})); log(`A METEOR falls!`, 'good'); },
  timewarp(h, a){ G.order.unshift({i: a.id, b: 1}); log(`${h.name} warps time around ${a.name}.`, 'good'); },
  manasurge(h){ h.room = {}; log(`${h.name}'s mana surges. Room skills refreshed.`, 'good'); },
  backstab(h, m){ const ally = G.enc || heroesAt(h.x, h.y).length > 1; attack(h, m, {bonus: ally ? 3 : 2, trigChill: 1}); },
  smokebomb(h){ (G.enc ? alive() : heroesAt(h.x, h.y)).forEach(x => x.t.smoke = 1); log(`${h.name} cracks a Smoke Bomb.`); },
  pickpocket(h, m){ if(rnd() < .3){ giveCons(h, 'heal'); } else { const g = ri(1, 2); addGold(g); log(`${h.name} lifts ${g} gold off ${m.name}.`, 'loot'); } },
  assassinate(h, m){ const st = m.ct === 'Staggered'; if(m.boss || m.hp > (st ? 5 : 3)){ log(`${m.name} is too tough to assassinate.`, 'warn'); return false; } if(st) trig(m, 'Staggered', h); log(`${h.name} ASSASSINATES ${m.name}.`, 'good'); killEnemy(m, h); },
  shadowstep(h, m){ if(!G.enc){ h.x = m.x; h.y = m.y; h.room = {}; h.moves = 0; onEnter(tileAt(h.x, h.y), h); } attack(h, m, {bonus: 1, apply: 'Shadowed', el: 'Shadow'}); },
  mend(h, a){ const n = heal(a, 1, {from: h}); log(`${h.name} mends ${a.name} (+${n}).`, 'good'); },
  purify(h, a){ const i = a.mishaps.findIndex(m => MISHAPS[m.id].k === 'curse'); const j = i >= 0 ? i : a.mishaps.findIndex(m => MISHAPS[m.id].k === 'wound'); if(j >= 0){ log(`${h.name} purifies ${a.name} of ${MISHAPS[a.mishaps[j].id].name}.`, 'good'); a.mishaps.splice(j, 1); } else log(`${h.name} purifies ${a.name}.`); if(G.enc && G.enc.id === 'plague') G.enc.d.st[a.id] = 0; if(G.enc && G.enc.id === 'lyra') G.enc.d.sorrow = Math.max(0, G.enc.d.sorrow - 1); const hm = enemiesLocal(h).find(m => m.ct === 'Hallowed'); if(hm && trig(hm, 'Hallowed', h)) hallowBurst(h, hm); },
  bless(h, a){ if(hasM(a,'hollowvoice')){ log(`${a.name}'s Hollow Voice refuses the blessing.`); return; } a.t.bless = 1; a.t.hallowNext = 1; if(G.enc && G.enc.id === 'lyra') G.enc.d.sorrow = Math.max(0, G.enc.d.sorrow - 1); log(`${h.name} blesses ${a.name}: +1 to rolls this round.`, 'good'); },
  sanctground(h){ (G.enc ? alive() : heroesAt(h.x, h.y)).forEach(x => x.t.sanct = 1); log(`${h.name} sanctifies the ground.`, 'good'); },
  revive(h, a){ a.down = false; a.hp = 3; a.f.frozen = 0; log(`${h.name} calls ${a.name} back from the dark!`, 'good'); sfx('heal'); },
  sanctuary(h){ G.sanctuary = true; log(`${h.name} raises a Sanctuary: no Mishaps this round.`, 'good'); },
  divinewrath(h){ enemiesLocal(h).forEach(m => { if(trig(m, 'Hallowed', h)) hallowBurst(h, m); hurtEnemy(m, m.sh ? 3 : 1, {h, el: 'Holy'}); }); log(`${h.name} calls down Divine Wrath!`, 'good'); },
  unbreakable(h){ h.t.unbreak = 1; log(`${h.name} plants their feet. Unbreakable this round.`); },
  bloodrage(h, m){ hurtHero(h, 1, {pierce: true, why: 'Bloodrage'}); if(!h.down) attack(h, m, {adv: 1}); },
  trailblaze(h){ alive().forEach(x => { x.moves++; x.nx.mv = 1; }); log(`${h.name} blazes a trail: +1 movement for everyone.`, 'good'); },
  deadeye(h, m){ attack(h, m, {auto: 1}); },
  inferno(h, t){ tileFoes(t).forEach(m => { hurtEnemy(m, spellDmg(h, 3, 'Fire') + (weakOf(m) === 'Fire' ? 2 : 0), {h, el: 'Fire'}); applyTag(m, 'Burning'); }); log(`${h.name} unleashes an Inferno!`, 'good'); },
  rewind(h, a){ if(!a.mishaps.length){ log(`${a.name} has no Mishap to undo.`); return false; } const m = a.mishaps.pop(); G.track.time = true; log(`${h.name} rewinds time: ${a.name}'s ${MISHAPS[m.id].name} never happened.`, 'good'); },
  vanish(h, m){ if(m.boss) return false; const r = roll(h, {}); if(r.tot >= 4){ log(`${h.name} vanishes and reappears with ${m.name}'s purse.`, 'good'); addGold(2); killEnemy(m, h); } else log(`${h.name} fails to vanish (${r.tot}).`, 'warn'); },
  sleight(h){ giveItem(randItem('R'), h); },
  radiantburst(h){ alive().forEach(x => { heal(x, 2, {from: h}); const i = x.mishaps.findIndex(m => MISHAPS[m.id].k === 'wound'); if(i >= 0) x.mishaps.splice(i, 1); }); log(`${h.name}'s Radiant Burst floods the dark with light.`, 'good'); },
  smitewicked(h, m){ const c = h.mishaps.pop(); log(`${h.name} burns away ${MISHAPS[c.id].name} and smites ${m.name}!`, 'good'); hurtEnemy(m, 3, {h, el: 'Holy'}); }
};
const CAPFX = {
  lastbastion(h){ G.t.bastion = 2; G.t.bastionHero = h.id; log(`LAST BASTION: ${h.name} will take every blow for 2 rounds, halved.`, 'good'); },
  worldbreaker(h){ for(let i=0;i<3;i++){ const l = enemiesLocal(h); if(!l.length) break; if(attack(h, pick(l), {noRet: 1})) hurtHero(h, 1, {pierce: true}); } },
  gambit(h){ G.t.gambit = 2; log(`HUNTER'S GAMBIT: party +2 damage for 2 rounds.`, 'good'); },
  killshot(h){ const l = enemiesRange(h, 3); if(!l.length) return false; const m = l.find(x => x.boss) || l[0]; attack(h, m, {auto: 1, mult: 3, killshot: 1}); },
  meteorstorm(h){ const l = G.enc ? encEnemies() : G.map.filter(t => t.rev && dist(t, h) <= 1).flatMap(liveMons); l.forEach(m => hurtEnemy(m, spellDmg(h, 3, 'Fire'), {h, el: 'Fire'})); log('METEOR STORM!', 'good'); },
  timestop(h){ G.track.time = true; alive().filter(x => x !== h).forEach(x => G.order.unshift({i: x.id, b: 1})); G.order.unshift({i: h.id, b: 1}); log('TIME STOP. Everyone moves again.', 'good'); },
  deathmark(h){ const l = enemiesRange(h, 3); if(!l.length) return false; const m = l.find(x => x.boss) || l[0]; const d = m.hp === m.max ? 10 : 6; log(`DEATH MARK on ${m.name}: ${d} damage.`, 'good'); hurtEnemy(m, d, {h}); },
  grandheist(h){ addGold(6); if(G.enc) G.enc.d.heist = 1; log('GRAND HEIST: 6 gold, and the boss will lose its next attack.', 'good'); },
  resurrection(h){ G.heroes.forEach(x => { if(x.down){ x.down = false; x.hp = Math.ceil(maxHp(x)/2); } x.mishaps = x.mishaps.filter(m => MISHAPS[m.id].k !== 'wound'); x.f.frozen = 0; }); log('RESURRECTION. Every hero stands again.', 'good'); sfx('heal'); },
  judgmentday(h){ const l = enemiesRange(h, 3); if(!l.length) return false; const m = l.find(x => x.boss) || l[0]; const n = G.heroes.reduce((s, x) => s + x.mishaps.length + x.scars.length, 0); log(`JUDGMENT DAY: ${n} sins, ${n*2} damage.`, 'good'); hurtEnemy(m, Math.max(2, n*2), {h, el: 'Holy'}); }
};
function useCap(h){ if(h.capUsed || h.acted) return; if(CAPFX[h.cap](h) === false){ log('No target for that.', 'warn'); render(); return; } h.capUsed = true; h.acted = true; after(); }

// ---------- other actions ----------
function fightTargets(h){ return h.cls === 'ranger' && !G.enc ? enemiesRange(h, 2) : enemiesLocal(h); }
function doFight(h, m){ if(h.acted || !fightTargets(h).includes(m)) return; if(isUntargetable(m)){ log(`${m.name} cannot be touched right now.`, 'warn'); render(); return; } h.acted = true; attack(h, m, {noRet: !G.enc && dist(m, h) > 0}); after(); }
function useItem(h, k){
  if(hasM(h,'coldhands')){ log(`${h.name}'s Cold Hands fumble the flask.`, 'warn'); return; }
  const i = h.pack.indexOf(k); if(i < 0) return; h.pack.splice(i, 1);
  if(k === 'heal'){ const n = heal(h, 2); log(`${h.name} drinks a Heal Potion (+${n}).`, 'good'); }
  else if(k === 'luck'){ h.t.luck = 1; log(`${h.name} downs a Lucky Draught: +2 to rolls this round.`); }
  else if(k === 'oil'){ setTorch(G.torch + 2); log('Torch Oil: the flame leaps (+2).', 'good'); }
  else if(k === 'key'){ h.pack.push('key'); log('Keys open Locked Doors: stand on one and Search.'); return; }
  else if(k === 'smoke'){ enemiesLocal(h).forEach(m => m.skip = true); h.t.smoke = 1; log(`${h.name} breaks a Smoke Vial. Foes lose their next action.`); }
  else if(k === 'bomb'){ enemiesLocal(h).forEach(m => hurtEnemy(m, 2, {h, el: 'Fire'})); log(`${h.name} throws a Bomb!`, 'good'); }
  else if(k === 'antidote'){ const j = h.mishaps.findIndex(m => MISHAPS[m.id].k === 'wound'); if(j >= 0){ log(`${h.name} cures ${MISHAPS[h.mishaps[j].id].name}.`, 'good'); h.mishaps.splice(j, 1); } }
  h.acted = true; after();
}
function breath(h){ h.f.breath = 1; h.acted = true; enemiesLocal(h).forEach(m => { hurtEnemy(m, 2 + (weakOf(m) === 'Fire' ? 2 : 0), {h, el: 'Fire'}); applyTag(m, 'Burning'); }); G.track.tags.Fire = (G.track.tags.Fire || 0) + 1; log(`${h.name} breathes fire!`, 'good'); after(); }
function disarmTargets(h){ return G.enc ? [] : nbrs(h.x, h.y).filter(t => t.rev && t.type === 'trap' && t.armed); }
function disarm(h, t){
  const b = (h.gear.T === 'beads' ? 1 : 0) + (h.gear.T === 'rabbit' ? 1 : 0) - (hasM(h,'sprained') ? 1 : 0) - (h.race === 'orc' ? 1 : 0) + (h.race === 'human' ? 1 : 0) + (hasS(h,'nimble') ? 1 : 0);
  const r = roll(h, {bonus: b}); h.acted = true;
  if(r.tot >= 3){ t.armed = false; gainXP(h, 1); log(`${h.name} disarms the trap (${r.tot}). +1 XP.`, 'good'); }
  else { log(`${h.name} fumbles the trap (${r.tot}).`, 'bad'); hurtHero(h, 1, {pierce: true, why: 'trap'}); if(G.torch === 0) drawMishap(h, 'a failed roll in the dark'); }
  after();
}
function helpTargets(h){ return G.heroes.filter(x => x.down && x !== h && (G.enc || (x.x === h.x && x.y === h.y))); }
function helpUp(h, a){ const r = roll(h, {}); h.acted = true; if(r.tot >= 4){ a.down = false; a.hp = 2; log(`${h.name} hauls ${a.name} back to their feet (${r.tot}).`, 'good'); } else log(`${h.name} can't rouse ${a.name} (${r.tot}).`, 'warn'); after(); }

// ---------- arena actions ----------
function arenaActs(h){
  const e = G.enc, L = []; if(!e || h.down) return L;
  if(e.kind === 'floor'){
    if(e.id === 'sera' && e.phase === 1 && e.d.mist === h.id && !h.t.out) L.push({label: 'Step out of the mist', free: 1, fn: () => { h.t.out = 1; log(`${h.name} steps out of the Rotting Mist.`); }});
    if(e.id === 'marek' && e.phase === 2 && !e.d.held) L.push({label: 'Hold Marek back', hint: '4+ (Warriors and Rangers 3+)', fn: () => { const r = roll(h, {}); const need = (h.cls === 'warrior' || h.cls === 'ranger') ? 3 : 4; if(r.tot >= need){ e.d.held = 1; log(`${h.name} cuts off Marek's escape (${r.tot}).`, 'good'); } else log(`${h.name} can't corner him (${r.tot}).`, 'warn'); }});
    if(e.id === 'colossus' && e.phase === 2 && e.d.charging && e.d.brace == null) L.push({label: 'Brace for the Overload', hint: 'Shield the party; you take 2 (Warriors 0)', fn: () => { e.d.brace = h.id; log(`${h.name} braces against the Colossus.`); }});
  } else {
    if(e.id === 'lyra'){
      L.push({label: 'Comfort her', hint: '3+: Sorrow -1 (Clerics -2)', fn: () => { const r = roll(h, {}); if(r.tot >= 3){ const k = h.cls === 'cleric' ? 2 : 1; e.d.sorrow = Math.max(0, e.d.sorrow - k); log(`${h.name} speaks softly (${r.tot}). Sorrow ${e.d.sorrow}.`, 'good'); } else log(`${h.name}'s words don't reach her (${r.tot}).`, 'warn'); }});
      if(G.frags - (e.d.spent || 0) > 0) L.push({label: 'Offer a Fragment', hint: 'Sorrow -2', fn: () => { e.d.spent = (e.d.spent || 0) + 1; e.d.sorrow = Math.max(0, e.d.sorrow - 2); log(`${h.name} holds out an Ember Fragment. Lyra remembers. Sorrow ${e.d.sorrow}.`, 'lore'); }});
    }
    if(e.id === 'plague' && (e.d.st[h.id] || 0) > 0) L.push({label: 'Cleanse the plague', hint: 'Clear your Plague stacks', fn: () => { e.d.st[h.id] = 0; log(`${h.name} scrubs off the spores.`); }});
    if(e.id === 'forge' && !h.t.moved) L.push({label: 'Reposition', free: 1, hint: 'Keep moving or burn', fn: () => { h.t.moved = 1; log(`${h.name} keeps moving across the molten floor.`); }});
    if(e.id === 'glacivar') G.heroes.filter(x => x.f.frozen && x !== h && !x.down).forEach(x => L.push({label: `Thaw ${x.name}`, fn: () => { x.f.frozen = 0; log(`${h.name} breaks ${x.name} out of the ice.`, 'good'); }}));
    if(e.id === 'regent' && e.d.tokens > 0) L.push({label: 'Seize a Light token', hint: `Raid torch +2 (${e.d.tokens} left)`, fn: () => { e.d.tokens--; e.d.torch = Math.min(6, e.d.torch + 2); log(`${h.name} lifts a Light token. The Regent recoils.`, 'good'); }});
    if(e.id === 'ysmarith' && e.d.fireAt === G.round && !h.t.cover) L.push({label: 'Take cover behind a pillar', free: 1, fn: () => { h.t.cover = 1; log(`${h.name} ducks behind a pillar.`); }});
    if(e.id === 'ysmarith' && h.race === 'dragonborn' && !e.d.spoke) L.push({label: 'Speak to the Dragon', hint: 'It skips its next attack', fn: () => { e.d.spoke = 1; e.d.skipBoss = 1; log(`${h.name} speaks in the old tongue. Ysmarith hesitates.`, 'lore'); }});
    if(e.id === 'dark' && !e.d.torches.includes(h.id) && e.d.torches.length < 2) L.push({label: 'Relight a torch', hint: '4+', fn: () => { const r = roll(h, {}); if(r.tot >= 4){ e.d.torches.push(h.id); log(`${h.name} coaxes a flame back to life (${r.tot}).`, 'good'); } else log(`The dark swallows ${h.name}'s spark (${r.tot}).`, 'warn'); }});
  }
  return L.filter(a => !(h.acted && !a.free));
}
function freeActs(h){ return arenaActs(h).filter(a => a.free); }
function doArena(h, a){ a.fn(); if(!a.free) h.acted = true; after(); }

// ---------- floor bosses ----------
function startFloorBoss(){
  const FB = floorBoss(), bk = biomeKey(), n = G.heroes.length;
  const depth = G.daily ? Math.floor((G.floor - 1) / 3) : 0;
  const b = {u: G.uid++, id: FB.id, name: `${FB.name}, ${FB.var[bk]}`, n: FB.def + (bk === 'foundry' ? 1 : 0) + Math.min(2, Math.floor(depth / 2)), hp: FB.hp[0] + FB.hp[1]*n + depth * 2, a: 2, g: FB.g, boss: true, ct: null,
    it: FB.id === 'sera' ? ['a1','k','a2'] : FB.id === 'colossus' ? ['a2','g','a3'] : ['a2','a1','g','f'], intent: null, hid: false, guard: false, skip: false, charged: false};
  if(FB.id === 'marek' && G.flags.journal === 'burn') b.hp += 2;
  if(bk === 'mire' && FB.id === 'colossus') b.hp += 2;
  b.max = b.hp;
  if(FB.id === 'colossus') b.plates = [4, 4];
  if(bk === 'frost') b.shell = 4;
  const e = G.enc = {kind: 'floor', id: FB.id, variant: bk, boss: b, adds: [], phase: 1, round: 1, d: {esc: 0, held: 0}, dmgRound: 0};
  newIntent(b);
  if(bk === 'crypt') e.adds.push(mkMon({id: 'echoboss', name: `Echo of ${FB.name}`, n: 4, hp: 3, a: 1, it: ['a1'], g: FB.g}, {champ: false, noScale: true}));
  if(FB.id === 'sera') e.d.mist = pick(alive()).id;
  G.heroes.forEach(h => { h.room = {}; const t = tileAt(h.x, h.y); });
  const line = FB.id === 'marek' && G.flags.journal === 'read' ? '"You read it. Then you know I was afraid."' : FB.id === 'marek' && G.flags.journal === 'burn' ? '"Burn my words. Burn me too."' : FB.pre;
  log(`${b.name}: ${line}`, 'boss'); sfx('boss');
  const wk = G.flags['weak' + G.floor] ? ` Weakness: ${G.fbWeak[G.floor]} (+2 damage).` : '';
  UI.modal = {title: b.name, big: FB.g, body: `<p class="q">${esc(line)}</p><p><b>Phase 1.</b> ${esc(FB.p1)}</p><p><b>Phase 2</b> (at half health). ${esc(FB.p2)}</p>${bk === 'frost' ? '<p>Frostcaves: an ice shell (4) absorbs damage until Fire breaks it.</p>' : ''}${bk === 'foundry' ? '<p>Iron Foundry: armored, +1 defense.</p>' : ''}${bk === 'mire' ? '<p>Drowned Mire: it fights from the water. -1 to your attack rolls.</p>' : ''}${bk === 'crypt' ? '<p>Crypt of Echoes: an echo copy fights beside it.</p>' : ''}${bk === 'catacombs' ? '<p>Catacombs: it summons skeletons every second round.</p>' : ''}${esc(wk)}`, opts: [{label: 'Fight!', fn: () => {}}]};
  G.order = G.heroes.map((h, i) => ({i, b: 0})).filter(o => !G.heroes[o.i].down);
  G.cur = G.order[0].i;
  nextTurn();
}
function actAdd(m){
  if(m.dead) return;
  const e = G.enc;
  if(m.totem || m.pod) return;
  if(m.loot){ m.esc = (m.esc || 0) + 1; if(m.esc >= 3){ e.adds = e.adds.filter(x => x !== m); log(`A loot goblin escapes with ${m.loot.gold ? m.loot.gold + ' gold' : item(m.loot.item).name}!`, 'bad'); e.boss.hp = Math.min(e.boss.max, e.boss.hp + 2); } else log('A loot goblin scurries for the exit.'); return; }
  if(m.skip){ m.skip = false; log(`${m.name} is held and loses its action.`); newIntent(m); return; }
  const k = (m.intent || 'a1')[0];
  m.guard = false;
  if(k === 'a' || k === 'r' || k === 'h'){ const h = pickTarget(alive()); if(h){ if(h.t.smoke){ h.t.smoke = 0; log(`${m.name} loses ${h.name} in the smoke.`); } else { let n = +(m.intent[1] || 1) + (m.charged ? m.a : 0); m.charged = false; hurtHero(h, n, {why: m.name}); } } }
  else if(k === 'g') m.guard = true;
  else if(k === 'c'){ if(e.adds.length < 5){ const d = weakestDef(); e.adds.push(mkMon(d, {champ: false})); log(`${m.name} calls a ${d.name}.`, 'bad'); } }
  else if(k === 'k'){ const h = pick(alive()); if(h) drawMishap(h, `${m.name}'s curse`); }
  else if(k === 'f') m.charged = true;
  newIntent(m);
}
function bossAct(b){
  if(b.skip){ b.skip = false; log(`${b.name} loses its action.`); newIntent(b); return; }
  const k = (b.intent || 'a2')[0];
  b.guard = false;
  if(k === 'a'){ const h = pickTarget(alive()); if(h){ if(h.t.smoke){ h.t.smoke = 0; log(`${b.name} strikes at smoke.`); } else { let n = +b.intent[1] + (G.torch === 0 ? 1 : 0); if(b.charged){ n *= 2; b.charged = false; } hurtHero(h, n, {why: b.name}); } } }
  else if(k === 'g') b.guard = true;
  else if(k === 'k'){ const h = pickTarget(alive()); if(h) drawMishap(h, `${b.name}'s curse`); }
  else if(k === 'f'){ b.charged = true; log(`${b.name} winds up a huge blow!`, 'warn'); }
  newIntent(b);
}
function encPhase(){
  const e = G.enc;
  for(const m of e.adds.slice()){ actAdd(m); if(G.over) return; }
  if(e.kind === 'floor') floorBossPhase(); else raidPhase();
}
function floorBossPhase(){
  const e = G.enc, b = e.boss, bk = e.variant;
  if(!(bk === 'mire' && e.id === 'colossus' && e.round % 2 === 0)) bossAct(b);
  if(G.over) return;
  if(bk === 'catacombs' && e.round % 2 === 0 && e.adds.length < 4){ e.adds.push(mkMon(BIOMES.catacombs.mons[1], {champ: false})); log(`${b.name} drags a Skeleton out of the floor.`, 'bad'); }
  if(e.id === 'marek'){
    if(e.phase === 1){ if(e.round % 2 === 1 && e.adds.length < 1 + Math.ceil(G.heroes.length / 2)){ e.adds.push(mkMon(BIOMES.catacombs.mons[1], {champ: false})); log('Raise Dead: a Skeleton claws its way up.', 'bad'); } }
    else {
      if(e.d.held || b.ct === 'Marked' || b.pin){ log('Marek is held! He cannot flee.', 'good'); }
      else { e.d.esc++; const need = G.flags.journal === 'take' ? 3 : 2; log(`Marek bolts for the corner! (${e.d.esc}/${need})`, 'warn'); if(e.d.esc >= need){ e.d.esc = 0; b.hp = Math.min(b.max, b.hp + 4); log('Marek escapes to the shadows and heals 4.', 'bad'); } }
      e.d.held = 0; b.pin = false;
    }
  }
  if(e.id === 'sera'){
    if(e.phase === 1){ const h = G.heroes[e.d.mist]; if(h && !h.down && !h.t.out) hurtHero(h, 1, {pierce: true, why: 'Rotting Mist'}); const nx = pick(alive()); if(nx){ e.d.mist = nx.id; log(`The Rotting Mist drifts onto ${nx.name}. Step out!`, 'warn'); } }
    else if(!(G.flags.doll === 'comfort' && e.round % 2)){ const h = alive().sort((a, c) => c.hp - a.hp)[0]; if(h) drawMishap(h, 'Grief Hex'); }
  }
  if(e.id === 'colossus' && e.phase === 2){
    if(e.d.charging){
      const br = e.d.brace != null ? G.heroes[e.d.brace] : null;
      if(br && !br.down){ const t = br.cls === 'warrior' || br.sub === 'guardian' ? 0 : 2; log(`FORGE OVERLOAD! ${br.name} takes the blast for everyone.`, 'warn'); if(t) hurtHero(br, t, {pierce: true}); }
      else { log('FORGE OVERLOAD! White fire washes over the party.', 'bad'); alive().forEach(h => hurtHero(h, 3, {pierce: true})); }
      e.d.charging = 0; e.d.brace = null;
    } else if(e.round % 2 === (G.flags.flame === 'watch' ? 1 : 0)){ e.d.charging = 1; e.d.brace = null; log('The Colossus glows white-hot: OVERLOAD next round. Someone must Brace!', 'warn'); }
  }
}
function checkPhase(){
  const e = G.enc, b = e.boss, f = b.hp / b.max;
  if(e.kind === 'floor'){
    if(e.phase === 1 && f <= .5){ e.phase = 2; const FB = floorBoss(); log(`${b.name}: ${FB.mid}`, 'boss'); log(`PHASE 2. ${FB.p2}`, 'boss'); sfx('boss'); if(e.id === 'colossus'){ b.plates = []; if(G.flags.flame === 'watch'){ e.d.charging = 1; log('It remembers you. The Overload comes NEXT round. Brace!', 'warn'); } } if(e.id === 'marek') e.adds.forEach(a => a.skip = true); UI.flash = 'PHASE 2'; }
    return;
  }
  if(e.id === 'lyra' || e.id === 'warden') { if(e.id === 'warden'){ const np = f <= .34 ? 3 : f <= .67 ? 2 : 1; if(np > e.phase){ e.phase = np; if(np === 2) log(`The First Warden: ${RAIDS.warden.mid}`, 'boss'); log(`PHASE ${np}. ${np === 3 ? 'Fast patterns: the last step is hidden.' : 'Tricky patterns.'}`, 'boss'); UI.flash = 'PHASE ' + np; } } return; }
  if(e.phase === 1 && f <= .67){ e.phase = 2; log(`${b.name}: ${midLine()}`, 'boss'); log('PHASE 2.' + (e.id === 'aldric' ? ' Summons: Rift Wraiths pour in. He takes half damage while they live.' : ''), 'boss'); if(e.id === 'aldric') b.plates = []; UI.flash = 'PHASE 2'; sfx('boss'); }
  if(e.phase === 2 && f <= .34){ e.phase = 3; log(`PHASE 3. ${e.id === 'aldric' ? 'Rift Collapse: the arena crumbles; he takes +1 damage and attacks twice.' : 'It attacks twice each round.'}`, 'boss'); UI.flash = 'PHASE 3'; sfx('boss'); }
}
function midLine(){ const e = G.enc; if(e.id === 'aldric' && G.frags >= 6 && G.flags.refused) return '"You had all of her. And you came for me."'; return RAIDS[e.id].mid; }
function halfDmg(){ const e = G.enc; if(!e) return false; if(e.id === 'aldric' && e.phase === 2 && e.adds.length) return true; if(e.id === 'hollow' && e.adds.some(a => a.clone != null)) return true; return false; }
function bossDefeated(){
  const e = G.enc, b = e.boss;
  if(e.kind === 'floor'){
    const FB = floorBoss();
    log(`${b.name}: ${FB.die}`, 'boss'); log(`REVEAL: ${FB.reveal}`, 'lore');
    codex(FB.id === 'marek' ? 'marek' : FB.id === 'sera' ? 'plague' : 'core');
    G.heroes.forEach(h => gainXP(h, 5)); addGold(4); G.shardsRun += 2;
    if(!P.beaten.includes('fb_' + FB.id)) P.beaten.push('fb_' + FB.id);
    const t = G.map.find(x => x.type === 'boss'); t.type = 'stairs'; t.mons = [];
    G.heroes.forEach(h => { h.x = t.x; h.y = t.y; });
    if(G.t.bastion) G.t.bastion = 0;
    G.enc = null; sfx('level');
    UI.modal = {title: `${FB.name} falls`, big: FB.g, body: `<p class="q">${esc(FB.die)}</p><p>${esc(FB.reveal)}</p><p>Every hero gains 5 XP. The stairs lie open. Search them to descend to Camp, where you choose a reward.</p>`, opts: [{label: 'Onward', fn: () => {}}]};
    G.order = []; G.cur = alive()[0] ? alive()[0].id : 0;
    G.order = G.heroes.map((h, i) => ({i, b: 0})).filter(o => !G.heroes[o.i].down && o.i !== G.cur);
    beginTurn(cur(), false);
    G.stats.floorsCleared++;
    if(G.daily) queueDailySync(dailySnapshot(G));
    save(); render();
    return;
  }
  raidWon();
}

// ---------- raids ----------
function gateBoss(){
  const t = G.track, n = G.frags + (G.heroes.some(h => h.gear.T === 'ribbon') ? 1 : 0);
  const raidsBeaten = P.beaten.filter(b => RAIDS[b] && b !== 'unmade').length;
  const dom = domTag();
  const cursed = G.heroes.reduce((s, h) => s + gearList(h).filter(i => i.cursed).length, 0);
  if(raidsBeaten >= 5 && G.frags >= 6) return 'unmade';
  if(G.frags >= 6 && G.flags.follow) return 'lyra';
  if(cursed >= 2) return 'hollow';
  if(G.stats.mishaps >= 8) return 'plague';
  if(G.stats.kills >= 25) return 'bone';
  if(dom === 'Holy' || G.heroes.some(h => h.cls === 'cleric')) return 'judge';
  if(G.heroes.some(h => h.race === 'dragonborn') && n >= 3) return 'ysmarith';
  if(dom === 'Fire') return 'forge';
  if(dom === 'Frost') return 'glacivar';
  if(dom === 'Shadow') return 'regent';
  if(t.torchOuts >= 3) return 'dark';
  if(G.gold >= 40) return 'grix';
  if(!t.downed) return 'warden';
  if(t.time) return 'chronarch';
  return 'aldric';
}
function domTag(){ const e = Object.entries(G.track.tags).sort((a, b) => b[1] - a[1]); return e.length && e[0][1] >= 8 && (!e[1] || e[0][1] > e[1][1]) ? e[0][0] : null; }
function startRaid(id){
  const R = RAIDS[id], n = G.heroes.length;
  const b = {u: G.uid++, id, name: R.name, boss: true, raid: true, n: 4, hp: 10*n + 10 + G.riftBonus, a: 2, g: R.g, ct: null, it: [], intent: null, guard: false, skip: false};
  if(id === 'grix') b.hp += G.gold;
  if(id === 'warden') b.hp = 6*n + 6;
  if(id === 'aldric') b.plates = [6, 6, 6];
  b.max = b.hp;
  const e = G.enc = {kind: 'raid', id, boss: b, adds: [], phase: 1, round: 1, d: {}, deck: [], last: null, card: null, weak: R.weak === 'rotating' ? pick(TAG4) : R.weak, imm: R.imm, dmgRound: 0};
  e.deck = shuffle(DECK.map(k => [ATTACKS[k].name, k]).concat(R.sig));
  const W = {id: 'rwraith', name: 'Rift Wraith', n: 4, hp: 3, a: 1, it: ['a1'], g: 'ghost'};
  if(id === 'lyra'){ e.d.sorrow = 5; e.d.calm = 0; for(let i=0;i<3;i++) e.adds.push(mkMon({...W, name: 'Grief Wraith'}, {champ: false, noScale: true})); }
  if(id === 'hollow'){ let most = null, mc = -1; G.heroes.forEach(h => { const c = gearList(h).filter(i => i.cursed).length; if(c > mc){ mc = c; most = h; } e.adds.push(Object.assign(mkMon({id: 'clone', name: `Hollow ${h.name}`, n: 3 + Math.floor(h.lvl / 2), hp: Math.max(2, Math.round(maxHp(h) * .5)), a: 1, it: ['a1','g'], g: 'ghost'}, {champ: false, noScale: true}), {clone: h.id})); }); e.d.cursed = most ? most.id : 0; }
  if(id === 'plague'){ e.d.st = {}; }
  if(id === 'bone'){ for(let i=0;i<3;i++) e.adds.push(Object.assign(mkMon({id: 'totem', name: 'Grave Totem', n: 3, hp: 4, a: 0, it: [], g: 'skull'}, {champ: false, noScale: true}), {totem: 1})); e.d.rise = 0; }
  if(id === 'forge') e.d.shield = 5;
  if(id === 'regent'){ e.d.torch = 6; e.d.tokens = 3; }
  if(id === 'dark'){ e.d.torches = alive().slice(0, 2).map(h => h.id); }
  if(id === 'warden'){ e.d.pat = drawPattern(1); }
  if(id === 'grix') e.d.stolen = 0;
  G.screen = 'map'; G.stats.raid = id; G.shardsRun += 5;
  if(G.torch < 6){ G.torch = 6; log("The Rift Gate's glow rekindles your torch.", 'good'); }
  if(!P.seen) P.seen = []; if(!P.seen.includes(id)) P.seen.push(id); saveProfile();
  let pre = R.pre;
  if(id === 'aldric'){ const mis = G.heroes.reduce((s, h) => s + h.mishaps.length, 0); pre = mis >= 5 ? '"You carry the Rift\'s mark. You\'re already halfway to me."' : G.frags >= 3 ? '"You\'ve read my shame. Then you know why I can\'t stop."' : R.pre; }
  log(`${R.name}: ${pre}`, 'boss'); sfx('boss');
  UI.modal = {title: R.name, big: R.g, body: `<p class="q">${esc(pre)}</p><p>${esc(R.mech)}</p><p>Weakness: <b>${esc(R.weak === 'rotating' ? 'rotates each round' : R.weak || 'none')}</b>. Immune: <b>${esc(R.imm || 'none')}</b>.</p>`, opts: [{label: 'For Emberfall!', fn: () => {}}]};
  G.order = G.heroes.map((h, i) => ({i, b: 0})).filter(o => !G.heroes[o.i].down);
  nextTurn();
}
function drawCard(){ const e = G.enc; if(!e.deck.length) e.deck = shuffle(DECK.map(k => [ATTACKS[k].name, k]).concat(RAIDS[e.id].sig)); return e.deck.pop(); }
function playCard(c, replay){
  const e = G.enc, b = e.boss;
  let [name, fx] = c;
  if(fx === 'echo'){ if(!e.last || e.last[1] === 'echo'){ fx = 'claw'; } else { log(`${name}: it repeats ${e.last[0]}!`, 'bad'); playCard(e.last, true); return; } }
  e.card = [name, fx];
  if(!replay) e.last = [name, fx];
  const tgt = () => pickTarget(alive());
  const cold = e.id === 'glacivar';
  const desc = ATTACKS[fx] ? ATTACKS[fx].desc : '';
  log(`${b.name} plays ${name}${desc ? ': ' + desc : ''}`, 'boss');
  if(e.id === 'dark' && name === 'Swallow' && e.d.torches.length){ const id = e.d.torches.splice(ri(0, e.d.torches.length-1), 1)[0]; log(`The dark swallows ${G.heroes[id].name}'s torch.`, 'bad'); return; }
  const hit = (h, n, p) => { if(!h) return; if(h.t.smoke){ h.t.smoke = 0; log(`${h.name} vanishes in smoke; the blow misses.`); return; } hurtHero(h, n, {why: name, cold, pierce: p}); };
  switch(fx){
    case 'claw': hit(tgt(), 3); break;
    case 'sweep': alive().forEach(h => hit(h, 1)); break;
    case 'doom': { const h = tgt(); if(h) drawMishap(h, name); break; }
    case 'gravity': alive().forEach(h => h.nx.minus1 = 1); break;
    case 'lance': hit(alive().sort((a, c) => a.hp - c.hp)[0], 4); break;
    case 'corrupt': { const h = tgt(); hit(h, 2); if(h && !h.down) drawMishap(h, name); break; }
    case 'mend': b.hp = Math.min(b.max, b.hp + 3); break;
    case 'heal4': b.hp = Math.min(b.max, b.hp + 4); break;
    case 'roar': addDoom(1); setTorch(G.torch - 1); break;
    case 'tail': shuffle(alive()).slice(0, 2).forEach(h => hit(h, 2)); break;
    case 'scream': alive().forEach(h => h.nx.silenced = 1); break;
    case 'pulse': alive().forEach(h => hit(h, e.phase === 3 ? 2 : 1, true)); break;
    case 'twin': { const h = tgt(); hit(h, 2); hit(h, 2); break; }
    case 'stun': { const h = tgt(); if(h) h.nx.stun = 1; break; }
    case 'null': e.d.nullR = G.round + 1; break;
    case 'fire': e.d.fireAt = G.round + 1; log('DRAGONFIRE gathers in its throat. Take cover next round or take 5!', 'warn'); break;
    case 'adds': for(let i=0;i<3 && e.adds.length<6;i++) e.adds.push(mkMon({id: 'maw', name: 'Mouth of the Dark', n: 4, hp: 2, a: 1, it: ['a1'], g: 'void'}, {champ: false, noScale: true})); break;
    case 'steal': grixSteal(); break;
    case 'tax': alive().forEach(h => { if(G.gold >= 2){ G.gold -= 2; } else hit(h, 1, true); }); break;
  }
}
function grixSteal(){
  const e = G.enc; let loot = null;
  if(G.gold >= 2){ G.gold -= 2; loot = {gold: 2}; }
  else if(G.stash.length){ loot = {item: G.stash.splice(ri(0, G.stash.length-1), 1)[0]}; }
  else { const h = alive().find(x => x.gear.T && !item(x.gear.T).cursed) || alive().find(x => x.gear.A && !item(x.gear.A).cursed); if(h){ const s = h.gear.T && !item(h.gear.T).cursed ? 'T' : 'A'; loot = {item: h.gear[s]}; h.gear[s] = null; } }
  if(!loot){ log('Grix finds nothing worth stealing and sulks.'); return; }
  e.adds.push(Object.assign(mkMon({id: 'lgob', name: 'Loot Goblin', n: 3, hp: 2, a: 0, it: ['r'], g: 'goblin'}, {champ: false, noScale: true}), {loot}));
  log(`Grix steals ${loot.gold ? '2 gold' : item(loot.item).name}! A loot goblin runs for it (3 rounds).`, 'bad');
}
function raidPhase(){
  const e = G.enc, b = e.boss, id = e.id;
  if(id === 'warden'){ e.d.pat = drawPattern(e.phase); return; }
  if(id === 'lyra'){ lyraRound(); return; }
  let count = e.phase === 3 ? 2 : 1;
  if(e.d.skipBoss){ e.d.skipBoss = 0; count = 0; log(`${b.name} holds back this round.`, 'good'); }
  if(e.d.heist && count){ e.d.heist = 0; count--; log('The Grand Heist steals one of its attacks!', 'good'); }
  if(b.skip){ b.skip = false; count = Math.max(0, count - 1); log(`${b.name} is staggered and loses an attack.`, 'good'); }
  if(id === 'chronarch' && e.last){ log('The Chronarch replays the last round...', 'warn'); playCard(e.last, true); }
  for(let i=0;i<count && !G.over;i++) playCard(drawCard());
  if(G.over) return;
  if(id === 'aldric'){
    if(e.phase === 1 && b.plates.length < 3 && e.round % 2 === 0){ b.plates.push(3); log('A plate regrows on Aldric\'s armor.', 'warn'); }
    if(e.phase === 2){
      if(e.round % 3 === 0 && e.adds.length){ log('The Rift Wraiths detonate!', 'bad'); e.adds.slice().forEach(a => { hurtHero(pick(alive()), 1, {pierce: true}); e.adds = e.adds.filter(x => x !== a); }); }
      else for(let i=0;i<2 && e.adds.length<4;i++) e.adds.push(mkMon({id:'rwraith',name:'Rift Wraith',n:4,hp:3,a:1,it:['a1'],g:'ghost'}, {champ: false, noScale: true}));
    }
    if(e.phase === 3){
      const h = pick(alive()); if(h) hurtHero(h, 2, {pierce: true, why: 'the arena collapses'});
      if(e.d.ds){ if(e.dmgRound < 5){ log('DOOM STRIKE!', 'bad'); alive().forEach(x => hurtHero(x, 3, {pierce: true})); } else log('You hit him hard enough to break the Doom Strike!', 'good'); e.d.ds = 0; }
      else if(b.hp <= 5 && !G.over){ e.d.ds = 1; log('Aldric raises the Doom Strike. Deal 5 damage next round or everyone takes 3!', 'warn'); }
    }
  }
  if(id === 'unmade'){ e.weak = pick(TAG4); log(`The Unmade shifts. Its weakness is now ${e.weak}.`, 'warn'); }
  if(id === 'plague'){
    alive().forEach(h => { e.d.st[h.id] = (e.d.st[h.id] || 0) + 1; if(e.d.st[h.id] >= 3){ e.d.st[h.id] = 0; drawMishap(h, 'the Plague'); } });
    e.adds.filter(a => a.pod && a.born < G.round - 1).forEach(a => { const h = pick(alive()); if(h) hurtHero(h, 1, {pierce: true, why: 'a bursting spore pod'}); e.adds = e.adds.filter(x => x !== a); });
    for(let i=0;i<(G.round % 2 ? 1 : 0) && e.adds.length<4;i++) e.adds.push(Object.assign(mkMon({id: 'pod', name: 'Spore Pod', n: 2, hp: 1, a: 0, it: [], g: 'slime'}, {champ: false, noScale: true}), {pod: 1, born: G.round}));
  }
  if(id === 'bone'){
    const totems = e.adds.filter(a => a.totem).length;
    const sk = e.adds.filter(a => !a.totem).length;
    if(sk < 4){ e.adds.push(mkMon({id: 'skel', name: 'Royal Skeleton', n: 3 + Math.min(3, e.d.rise), hp: 2, a: 1, it: ['a1','g'], g: 'skull'}, {champ: false, noScale: true})); log(totems ? 'A skeleton rises, stronger than before.' : 'A lone skeleton rises.', 'bad'); }
  }
  if(id === 'forge'){ alive().forEach(h => { if(!h.t.moved) hurtHero(h, 1, {pierce: true, why: 'standing on molten iron'}); }); }
  if(id === 'judge'){
    const judged = e.phase === 3 ? alive() : [pick(alive())].filter(Boolean);
    judged.forEach(h => { const need = 3 + h.mishaps.length + h.scars.length; const r = d6(); UI.die = {n: r, k: Math.random()}; if(r >= Math.min(6, need)){ log(`The Judge weighs ${h.name}: rolls ${r} vs ${need}. Found worthy.`, 'good'); } else { log(`The Judge weighs ${h.name}: rolls ${r} vs ${need}. GUILTY.`, 'bad'); hurtHero(h, 3, {pierce: true}); h.nx.silenced = 1; } });
  }
  if(id === 'regent'){ e.d.torch = Math.max(0, e.d.torch - 1); log(`The raid torch dims (${e.d.torch}/6).${e.d.torch === 0 ? ' The Regent fades from reach!' : ''}`, e.d.torch ? '' : 'bad'); }
  if(id === 'ysmarith' && e.d.fireAt === G.round){ log('DRAGONFIRE!', 'bad'); alive().forEach(h => { if(!h.t.cover) hurtHero(h, 5, {pierce: true}); }); }
  if(id === 'grix' && e.round % 2 === 0) grixSteal();
}
function lyraRound(){
  const e = G.enc;
  if(e.d.skipBoss) e.d.skipBoss = 0; else if(e.phase >= 2) playCard(pick(RAIDS.lyra.sig.concat([['Sob','sweep']])));
  if(G.over) return;
  e.d.sorrow = Math.min(10, e.d.sorrow + 1);
  if(e.d.sorrow >= 10){ log('Lyra\'s Sorrow overflows!', 'bad'); alive().forEach(h => hurtHero(h, 3, {pierce: true})); e.d.sorrow = 7; }
  if(e.phase === 1 && !e.adds.length){ e.phase = 2; log(RAIDS.lyra.mid, 'boss'); log('PHASE 2: calm her. Get Sorrow to 2 or lower.', 'boss'); UI.flash = 'PHASE 2'; }
  else if(e.phase === 2 && e.d.sorrow <= 2){ e.phase = 3; log('PHASE 3: hold her Sorrow at 0 for two rounds.', 'boss'); UI.flash = 'PHASE 3'; }
  else if(e.phase === 3){ if(e.d.sorrow === 0){ e.d.calm++; log(`Lyra is quiet (${e.d.calm}/2).`, 'good'); if(e.d.calm >= 2){ raidWon(); return; } } else e.d.calm = 0; }
}
function encOnKill(m){
  const e = G.enc; if(!e) return;
  if(e.id === 'hollow' && m.clone === e.d.cursed){ e.adds.forEach(a => { if(a.clone != null){ a.skip = true; a.hp = Math.max(1, Math.ceil(a.hp * .75)); } }); log('The cursed clone shatters! The other clones reel.', 'good'); }
  if(e.id === 'bone' && !m.totem && e.adds.some(a => a.totem)){ e.d.rise++; }
  if(e.id === 'bone' && m.totem) log('A grave totem cracks. The dead grow weaker.', 'good');
  if(e.id === 'bone' && m.totem && !e.adds.some(a => a.totem)) e.d.rise = 0;
}
function drawPattern(ph){ const deck = DUEL.p[Math.min(3, ph) - 1]; return pick(deck).slice(); }
function duelStrike(h){
  const e = G.enc, pat = e.d.pat, picks = UI.duel[h.id] || [];
  if(picks.length < 3) return;
  let wrong = 0, counters = 0;
  pat.forEach((a, i) => {
    const p = picks[i], right = DUEL.def[a];
    if(p === right) return;
    if(p === 'Counter' && DUEL.counter[a]){ counters += a === 'Feint' ? 2 : 1; return; }
    wrong++;
    const n = p === 'Counter' && a === 'Overhead' ? 2 : 1;
    hurtHero(h, n, {pierce: true, why: `${a} read wrong`});
    if(a === 'Shield Bash') h.nx.stun = 1;
  });
  if(h.down){ h.acted = true; after(); return; }
  if(wrong >= 2){ log('Riposte! The First Warden punishes the sloppy defense.', 'bad'); hurtHero(h, 2, {pierce: true}); }
  log(`${h.name} reads ${3 - wrong}/3 steps: ${pat.join(', ')}.`, wrong ? 'warn' : 'good');
  if(!h.down){
    const perfect = wrong === 0;
    const r = perfect ? {n: 6} : roll(h, {});
    if(perfect || r.n === 6){
      const d = baseDmg(h, e.boss) * 2 + counters;
      log(`${perfect ? 'PERFECT READ' : 'PARRY BREAK'}! ${h.name} lands ${d}.`, 'good'); sfx('hit');
      hurtEnemy(e.boss, d, {h});
    } else if(r.n <= 2){ log(`${h.name}'s strike is parried hard (${r.n}). The whole party feels it.`, 'bad'); alive().forEach(x => hurtHero(x, 1, {pierce: true})); }
    else log(`${h.name} strikes (${r.n}) but the First Warden parries.`);
  }
  h.acted = true; after();
}
function raidWon(){
  const e = G.enc, id = e.id, R = RAIDS[id];
  G.over = true; G.won = true;
  if(!P.beaten.includes(id)) P.beaten.push(id);
  P.wins++; G.shardsRun += 10;
  finishRun(R.end[0], R.end[1]);
}
function lose(cause){
  if(G.over) return;
  G.over = true; G.won = false; G.cause = cause;
  P.last = {names: G.heroes.map(h => h.name), floor: G.floor, cause};
  P.deaths++;
  finishRun('The Torch Goes Out', cause);
}
function finishRun(title, text){
  P.shards += G.shardsRun + (G.randomMod ? 2 : 0);
  saveProfile(); clearSave();
  G.endTitle = title; G.endText = text; G.screen = 'end'; UI.modal = null; G.ev = null;
  if(G.daily) queueDailySync(dailySnapshot(G), true);
  sfx(G.won ? 'level' : 'boss'); render();
}

// ---------- camp ----------
function toCamp(){
  G.shardsRun += 1;
  G.screen = 'camp'; G.enc = null;
  const need = h => partyR('ironwill') ? 1 : 2;
  const notes = [];
  G.heroes.forEach(h => {
    h.down = false; h.f.frozen = 0;
    h.mishaps.forEach(m => { if(MISHAPS[m.id].scar) m.c++; });
    const evo = h.mishaps.filter(m => MISHAPS[m.id].scar && m.c >= need(h));
    evo.forEach(m => { h.scars.push(MISHAPS[m.id].scar); notes.push(`${h.name}'s ${MISHAPS[m.id].name} evolves into the Scar ${SCARS[MISHAPS[m.id].scar].name}: ${SCARS[MISHAPS[m.id].scar].desc}.`); });
    h.mishaps = h.mishaps.filter(m => !evo.includes(m));
    if(hasS(h,'hexproof')) {}
    let pen = (hasM(h,'bleeding') ? 1 : 0) + (hasM(h,'fever') ? 1 : 0);
    h.hp = Math.max(1, maxHp(h) - pen);
    if(pen) notes.push(`${h.name} rests but still bleeds (-${pen} health).`);
    if(hasM(h,'goldrot') && G.gold) { G.gold--; notes.push('Gold Rot eats a coin.'); }
    if(hasS(h,'riftsight')) addDoom(1);
    if(h.gear.W === 'whisperblade' && !hasM(h,'whispers')) h.mishaps.push({id: 'whispers', c: 0});
    if(hasR(h,'skull') && G.gold >= 10){ const x = Math.floor(G.gold / 10); G.gold -= x * 10; G.heroes.forEach(y => gainXP(y, x)); notes.push(`The Gilded Skull turns ${x*10} gold into ${x} XP each.`); }
  });
  if(G.flags.orphan === G.floor){ addGold(2); notes.push('The Clockwork Orphan hands over 2 gold it found.'); }
  const fr = G.frags, cn = G.floor;
  const v = cn === 1 ? VOICE.c1[fr >= 2 ? 1 : 0] : cn === 2 ? VOICE.c2[fr >= 3 ? 1 : 0] : VOICE.c3[0];
  G.camp = {voice: v, notes, bought: {}, draft: makeDraft(), drafted: false, cured: 0};
  log(`CAMP. The Voice: ${v}`, 'lore');
  save(); render();
}
function makeDraft(){
  const rp = relicPool();
  return [
    {k: 'gear', id: randItem(rnd() < .4 ? 'E' : 'R', BIOMES[biomeKey()].tags)},
    {k: 'relic', id: rp.length ? pick(rp) : 'shell'},
    {k: 'cons', id: pick(['heal','oil','luck','bomb','antidote'])}
  ];
}
function levelUp(h){
  const nl = h.lvl + 1;
  if(nl === 2){ const C = CLASSES[h.cls]; UI.modal = {title: `${h.name} reaches level 2`, body: 'Choose a Tier 1 skill. Level 2 also gives +1 attack and +1 damage.', opts: C.t1.map(s => ({label: SKILLS[s].name, hint: SKILLS[s].desc + (SKILLS[s].combo ? ` (${SKILLS[s].combo})` : ''), fn: () => { h.skills.push(s); h.lvl = 2; sfx('level'); log(`${h.name} learns ${SKILLS[s].name}.`, 'good'); }})).concat([{label: 'Not yet', fn: () => {}}])}; }
  else if(nl === 3){ const C = CLASSES[h.cls]; UI.modal = {title: `${h.name} reaches level 3`, body: 'Choose a subclass. Level 3 also gives +1 health.', opts: C.subs.map(s => ({label: `${SUBS[s].name} (${SUBS[s].role})`, hint: `${SUBS[s].passive} Signature: ${SKILLS[SUBS[s].sig].name}, ${SKILLS[SUBS[s].sig].desc} Capstone at level 4: ${CAPS[SUBS[s].cap].name}.`, fn: () => { h.sub = s; h.lvl = 3; h.hp = maxHp(h); sfx('level'); log(`${h.name} becomes a ${SUBS[s].name}.`, 'good'); }})).concat([{label: 'Not yet', fn: () => {}}])}; }
  else if(nl === 4){ const C = CLASSES[h.cls]; UI.modal = {title: `${h.name} reaches level 4`, body: `Choose a Tier 2 skill. You also gain your capstone, ${CAPS[SUBS[h.sub].cap].name}: ${CAPS[SUBS[h.sub].cap].desc} (once per run).`, opts: C.t2.map(s => ({label: SKILLS[s].name, hint: SKILLS[s].desc, fn: () => { h.skills.push(s); h.lvl = 4; h.cap = SUBS[h.sub].cap; sfx('level'); log(`${h.name} learns ${SKILLS[s].name} and the capstone ${CAPS[h.cap].name}.`, 'good'); }})).concat([{label: 'Not yet', fn: () => {}}])}; }
}
function canLevel(h){ return h.lvl < 4 && h.xp >= LV[h.lvl + 1]; }
function price(){ return G.heroes.some(h => hasS(h,'midas')) ? 4 : 2; }
function leaveCamp(){
  const lv = G.heroes.filter(canLevel);
  if(lv.length && !UI.confirmLeave){ UI.confirmLeave = 1; UI.modal = {title: 'Unspent levels', body: `${lv.map(h => h.name).join(', ')} can still level up. Leave anyway?`, opts: [{label: 'Stay and level up', fn: () => { UI.confirmLeave = 0; }}, {label: 'Leave Camp', fn: () => { leaveCamp(); }}]}; return; }
  UI.confirmLeave = 0;
  G.camp = null;
  if(!G.daily && G.floor >= G.floors){ G.screen = 'gate'; G.gate = {chosen: null}; save(); render(); return; }
  startFloor(); render();
}

// ---------- events ----------
const EV = {}; // set below; each: {t, x, o:[[label, hint, fn, reqFn]]}
function H(){ return G.heroes[G.ev.h]; }
function evTile(){ return G.map[G.ev.i]; }
function ok(n, bonus){ const r = roll(H(), {bonus: bonus || 0}); log(`${H().name} rolls ${r.tot} (needs ${n}).`); return r.tot >= n; }
const hasCls = c => G.heroes.some(h => h.cls === c && !h.down);
const hasFire = () => hasCls('mage') || G.heroes.some(h => h.race === 'dragonborn' || wTag(h) === 'Fire');
Object.assign(EV, {
  echo1: {t: "Marek's Journal", x: 'A water-stained diary under a pile of bones. "Day 3. The flame is out. I am taking my family over the wall. Forgive me, Captain."', o: [
    ['Read it', 'Fragment and lore. Marek will speak differently.', () => { frag('marek'); G.flags.journal = 'read'; }],
    ['Burn it', 'Torch +1, a Fragment from the ashes. Marek gains 2 health.', () => { setTorch(G.torch + 1); frag(); G.flags.journal = 'burn'; }],
    ['Take it to Camp', 'Fragment, +1 XP to all. Marek needs 3 escapes to heal.', () => { frag(); xpAll(1); G.flags.journal = 'take'; }]]},
  echo2: {t: "Sera's Last Patient", x: 'A cot in a drowned infirmary. A doll sits on it, stitched with the name "Lyra". A ledger lists hundreds of names: "Sickness of grief. No cure. The Captain\'s daughter is worse today."', o: [
    ['Comfort the doll', 'Fragment. Cure a Wound on every hero. Sera hexes only every other round.', () => { frag(); G.flags.doll = 'comfort'; G.heroes.forEach(h => { const i = h.mishaps.findIndex(m => MISHAPS[m.id].k === 'wound'); if(i >= 0) h.mishaps.splice(i, 1); }); }],
    ['Read the ledger', "Fragment and lore. Learn Sera's weakness.", () => { frag('plague'); G.flags['weak' + G.floor] = 1; log(`Sera's weakness: ${G.fbWeak[G.floor]}.`, 'lore'); }],
    ['Take the doll', 'Fragment and the relic Stitched Doll (cancels a Curse once per floor).', () => { frag(); giveRelic(H(), 'doll'); G.flags.lyra = (G.flags.lyra || 0) + 1; }]]},
  echo3: {t: 'The First Flame', x: "A cold shrine. Touching it shows Aldric pouring his own blood into the Heartforge while young Lyra lies on the anvil. The Colossus tries to stop him; Aldric shatters its core.", o: [
    ['Watch it all', 'Fragment and lore. The Overload will be telegraphed earlier.', () => { frag('core'); G.flags.flame = 'watch'; }],
    ['Look away', 'Fragment. Each hero sheds 1 Mishap. Doom +1.', () => { frag(); G.heroes.forEach(h => h.mishaps.pop()); addDoom(1, 'looking away'); }],
    ['Relight it', 'Spend 3 torch: Fragment and the relic Ember of Aldric.', () => { setTorch(G.torch - 3); frag('aldric'); giveRelic(H(), 'aldricEmber'); }, () => G.torch >= 4]]},
  weeping: {t: 'The Weeping Statue', x: 'A Warden in stone, cheeks wet with something that is not water.', o: [
    ['Take its tear', 'A Rare trinket, but you are Marked by the Rift.', () => { giveItem(randItem('R'), H()); drawMishap(H(), 'the statue', 'markrift'); }],
    ['Pray (4+)', 'Heal 2 each. Fail: a monster wakes.', () => { if(ok(4)) alive().forEach(h => heal(h, 2)); else spawnOn(evTile(), pick(BIOMES[biomeKey()].mons)); }],
    ['Leave', '+1 XP.', () => gainXP(H(), 1)]]},
  well: {t: 'The Voice at the Well', x: 'A child\'s voice drifts up from a dry well. "Is someone there? Is it morning yet?"', o: [
    ['Answer kindly', 'Everyone heals 1. The Voice remembers.', () => { alive().forEach(h => heal(h, 1)); G.flags.lyra = (G.flags.lyra || 0) + 1; log('"You sound like Papa used to. Before."', 'lore'); }],
    ['Demand answers', 'Lore, but torch -1.', () => { codex('aldric'); setTorch(G.torch - 1); }],
    ['Toss a coin', "1 gold: learn this floor boss's weakness.", () => { G.gold--; G.flags['weak' + G.floor] = 1; log(`The well whispers: ${G.fbWeak[G.floor]}.`, 'lore'); }, () => G.gold >= 1]]},
  altar: {t: "Gambler's Altar", x: 'A bone die the size of a fist rests in a bowl of old coins.', o: [
    ['Roll the bone die', '1 Mishap / 2-3 nothing / 4-5 three gold / 6 a relic', () => { const n = d6(); UI.die = {n, k: Math.random()}; log(`The die shows ${n}.`); if(n === 1) drawMishap(H(), 'the altar'); else if(n >= 6){ const rp = relicPool(); if(rp.length) giveRelic(H(), pick(rp)); } else if(n >= 4) addGold(3); }],
    ['Smash the altar', 'Torch -1, Common gear.', () => { setTorch(G.torch - 1); giveItem(randItem('C'), H()); }],
    ['Leave', 'Nothing.', () => {}]]},
  mimic: {t: 'A Suspicious Chest', x: 'It is breathing. Probably.', o: [
    ['Open it', '50%: Epic gear. 50%: it bites for 2.', () => { if(rnd() < .5) giveItem(randItem('E'), H()); else { log('MIMIC!', 'bad'); hurtHero(H(), 2, {pierce: true, why: 'Mimic'}); } }],
    ['Burn it', 'Needs Fire. A guaranteed Rare.', () => { log('It squeals and spits out its treasure.'); giveItem(randItem('R'), H()); }, hasFire],
    ['Leave it', 'Nothing.', () => {}]]},
  bargain: {t: 'The Cursed Bargain', x: 'A hooded figure with too many fingers spreads its wares.', o: [
    ['Pay 2 gold', 'A Common relic.', () => { G.gold -= 2; const rp = relicPool().filter(r => RELICS[r].rar === 'C'); if(rp.length) giveRelic(H(), pick(rp)); }, () => G.gold >= 2],
    ['Pay in pain', 'Take a Mishap: a Rare relic.', () => { drawMishap(H(), 'the bargain'); const rp = relicPool().filter(r => RELICS[r].rar === 'R'); if(rp.length) giveRelic(H(), pick(rp)); }],
    ['Walk away', 'Nothing.', () => {}]]},
  bridge: {t: 'The Collapsing Bridge', x: 'A span of rotten timber over a black drop.', o: [
    ['Everyone runs (3+)', 'Each hero rolls; failure costs 1 health.', () => { alive().forEach(h => { const r = roll(h, {}); if(r.tot < 3) hurtHero(h, 1, {pierce: true, why: 'the bridge'}); }); }],
    ['A Warrior holds it', 'Safe crossing.', () => log('The Warrior holds the ropes; everyone crosses.', 'good'), () => hasCls('warrior')],
    ['Take the long way', 'Torch -2.', () => setTorch(G.torch - 2)]]},
  traveler: {t: 'The Wounded Traveler', x: 'A man in Council colors, bleeding. "Please..."', o: [
    ['Give him a Heal Potion', '3 gold and +1 XP to all.', () => { const h = G.heroes.find(x => x.pack.includes('heal')); h.pack.splice(h.pack.indexOf('heal'), 1); addGold(3); xpAll(1); G.flags['weak' + G.floor] = 1; log(`"The thing below... it fears ${G.fbWeak[G.floor]}."`, 'lore'); }, () => G.heroes.some(x => x.pack.includes('heal'))],
    ['Ignore him', 'Doom +1, and his ghost may follow.', () => { addDoom(1, 'leaving him'); drawMishap(H(), 'his ghost', 'haunted'); }],
    ['Rob him', 'A cursed Epic item.', () => giveItem(pick(ITEMS.filter(i => i.cursed)).id, H())]]},
  tomb: {t: 'The Unquiet Tomb', x: 'The lid is cracked. Something scratches inside.', o: [
    ['Open it (4+)', 'Common gear. Fail: a Skeleton.', () => { if(ok(4)) giveItem(randItem('C'), H()); else spawnOn(evTile(), 'skel'); }],
    ['A Cleric prays', 'Holy gear.', () => giveItem(pick(ITEMS.filter(i => i.tag === 'Holy' && !i.cursed && i.r !== 'E')).id, H()), () => hasCls('cleric')],
    ['Leave', 'Nothing.', () => {}]]},
  lantern: {t: 'The Ossuary Lantern-Keeper', x: 'A skeleton still trims a lantern, as it has for eleven years.', o: [
    ['Trade 1 gold', 'Torch +2.', () => { G.gold--; setTorch(G.torch + 2); }, () => G.gold >= 1],
    ['Ask the way', 'Reveal the boss lair.', () => { const t = G.map.find(x => x.type === 'boss'); t.rev = true; log('It points a finger bone. The lair is revealed.', 'good'); }],
    ['Take its lantern', 'Torch +4, but it attacks.', () => { setTorch(G.torch + 4); const m = spawnOn(evTile(), 'skel'); m.n = 4; }]]},
  choir: {t: 'The Bone Choir', x: 'Skulls in niches, humming a hymn in a key that hurts.', o: [
    ['Smash them', '2 gold, but two Skeletons rise.', () => { addGold(2); spawnOn(evTile(), 'skel'); spawnOn(evTile(), 'skel'); }],
    ['Listen (4+)', 'Reveal the lair and its approach. Fail: Whispers.', () => { if(ok(4)){ G.map.filter(t => t.type === 'boss' || t.type === 'memory').forEach(t => t.rev = true); } else drawMishap(H(), 'the hymn', 'whispers'); }],
    ['Leave', 'Nothing.', () => {}]]},
  dshrine: {t: 'The Drowned Shrine', x: 'Offerings glint under a foot of black water.', o: [
    ['Pray', 'Every hero heals 2.', () => alive().forEach(h => heal(h, 2))],
    ['Dive for offerings (3+)', '4 gold. Fail: a Mire Leech.', () => { if(ok(3)) addGold(4); else spawnOn(evTile(), 'leech'); }],
    ['Leave a coin', '1 gold: the next trap this floor stays quiet.', () => { G.gold--; G.flags.trapPass = G.floor; }, () => G.gold >= 1]]},
  ferry: {t: 'The Ferryman', x: 'A boat glides out of the fog. Its pilot has no face.', o: [
    ['Pay 2 gold', 'He reveals the boss lair and rows you beside it.', () => { G.gold -= 2; const t = G.map.find(x => x.type === 'boss'); t.rev = true; const n = nbrs(t.x, t.y).filter(x => !liveMons(x).length)[0] || t; H().x = n.x; H().y = n.y; n.rev = true; }, () => G.gold >= 2],
    ['Pay a consumable', "He tells you the boss's weakness.", () => { const h = G.heroes.find(x => x.pack.length); h.pack.pop(); G.flags['weak' + G.floor] = 1; log(`"It fears ${G.fbWeak[G.floor]}."`, 'lore'); }, () => G.heroes.some(x => x.pack.length)],
    ['Refuse', 'He drifts away.', () => {}]]},
  leechpit: {t: 'The Leech Pit', x: 'A pool seething with fat leeches. A herbalist\'s sign: "THEY CLEAN WOUNDS".', o: [
    ['Let them feed', 'Lose 2 health; cure all Wounds.', () => { hurtHero(H(), 2, {pierce: true, why: 'leeches'}); H().mishaps = H().mishaps.filter(m => MISHAPS[m.id].k !== 'wound'); }],
    ['Burn them', 'Needs Fire. A Rare item.', () => giveItem(randItem('R'), H()), hasFire],
    ['Walk around', 'Torch -2.', () => setTorch(G.torch - 2)]]},
  anvil: {t: 'The Abandoned Anvil', x: 'Still warm. A smith\'s hammer lies beside it.', o: [
    ['Rest by the coals', 'Everyone heals 1; torch +1.', () => { alive().forEach(h => heal(h, 1)); setTorch(G.torch + 1); }],
    ['Repair (4+)', 'Turn a Common in the stash into a Rare.', () => { const i = G.stash.findIndex(s => item(s).r === 'C'); if(ok(4)){ const it = item(G.stash[i]); G.stash[i] = randItem('R', it.tag ? [it.tag] : null); log(`The anvil rings. ${it.name} becomes ${item(G.stash[i]).name}.`, 'loot'); } }, () => G.stash.some(s => item(s).r === 'C')],
    ['Smelt an item', 'Melt one stash item into 3 gold.', () => { G.stash.pop(); addGold(3); }, () => G.stash.length > 0]]},
  core: {t: 'The Overheated Core', x: 'A furnace core shudders, glowing orange-white.', o: [
    ['Vent it (3+)', 'Fire gear. Fail: 2 damage.', () => { if(ok(3)) giveItem(pick(ITEMS.filter(i => i.tag === 'Fire' && !i.cursed)).id, H()); else hurtHero(H(), 2, {pierce: true, why: 'steam'}); }],
    ['Feed it an item', 'Lose a stash item; 50% chance of Epic gear.', () => { G.stash.pop(); if(rnd() < .5) giveItem(randItem('E'), H()); else log('The core swallows it with a belch.'); }, () => G.stash.length > 0],
    ['Run', 'Torch -1.', () => setTorch(G.torch - 1)]]},
  orphan: {t: 'The Clockwork Orphan', x: 'A small brass automaton winds down, ticking softly.', o: [
    ['Scrap it', 'A Rare trinket.', () => giveItem(pick(ITEMS.filter(i => i.s === 'T' && i.r === 'R')).id, H())],
    ['Let it follow you', 'At Camp it brings 2 gold.', () => { G.flags.orphan = G.floor; log('It clicks happily and trots after you.'); }]]},
  spring: {t: 'The Warm Spring', x: 'Steam rises from a pool that has never frozen.', o: [
    ['Bathe', 'Every hero heals 2; cure Cold Hands.', () => alive().forEach(h => { heal(h, 2); h.mishaps = h.mishaps.filter(m => m.id !== 'coldhands'); })],
    ['Fill flasks', 'Gain a Heal Potion.', () => giveCons(H(), 'heal')]]},
  icechest: {t: 'The Ice-Locked Chest', x: 'A chest sealed in a block of blue ice.', o: [
    ['Smash it (4+)', 'Rare item. Fail: 1 damage.', () => { if(ok(4)) giveItem(randItem('R'), H()); else hurtHero(H(), 1, {pierce: true, why: 'ice shards'}); }],
    ['Melt it', 'Needs Fire. 50% Epic, else Rare.', () => giveItem(randItem(rnd() < .5 ? 'E' : 'R'), H()), hasFire],
    ['Wait for it', 'Torch -2, then a Rare item.', () => { setTorch(G.torch - 2); giveItem(randItem('R'), H()); }]]},
  avalanche: {t: 'The Avalanche', x: 'A roar from above. Snow and stone come down the slope.', o: [
    ['Run (3+ each)', 'Failure costs 1 health.', () => alive().forEach(h => { const r = roll(h, {}); if(r.tot < 3) hurtHero(h, 1, {pierce: true, why: 'the avalanche'}); })],
    ['A Warrior braces', 'They take 2; everyone else is safe.', () => { const w = alive().find(h => h.cls === 'warrior'); hurtHero(w, 2, {pierce: true, why: 'bracing'}); }, () => hasCls('warrior')],
    ['A Mage freezes it', 'Safe.', () => log('Frost locks the slide in place.', 'good'), () => hasCls('mage')]]},
  hall: {t: 'The Echoing Hall', x: 'Every sound comes back three times, slightly wrong.', o: [
    ['Shout your name', '+1 XP to all, but an Echo answers.', () => { xpAll(1); spawnOn(evTile(), 'echo'); }],
    ['Whisper', 'Reveal 2 tiles.', () => { shuffle(G.map.filter(t => !t.rev)).slice(0, 2).forEach(t => t.rev = true); }],
    ['Stay silent', 'Nothing.', () => {}]]},
  mirror: {t: 'The Mirror of Truth', x: 'Your reflection is a moment late.', o: [
    ['Look', 'See every Hidden intent this floor.', () => { G.flags.mirror = G.floor; }],
    ['Smash it', 'Shadow gear, and a Mishap.', () => { giveItem(pick(ITEMS.filter(i => i.tag === 'Shadow' && !i.cursed)).id, H()); drawMishap(H(), 'the broken mirror'); }],
    ['Cover it', 'Nothing.', () => {}]]},
  toy: {t: "A Lost Child's Toy", x: 'A wooden horse, worn smooth by small hands.', o: [
    ['Return it', 'The Memory Shrine is revealed; +1 XP to all.', () => { G.map.filter(t => t.type === 'memory').forEach(t => t.rev = true); xpAll(1); }],
    ['Keep it', 'A Common trinket.', () => giveItem(pick(ITEMS.filter(i => i.s === 'T' && i.r === 'C')).id, H())]]}
});
function chooseEvent(i){
  const ev = EV[G.ev.id], o = ev.o[i];
  if(o[3] && !o[3]()) return;
  const t = evTile();
  log(`${H().name} chooses: ${o[0]}.`, 'lore');
  t.done = true;
  o[2]();
  G.ev = null;
  after();
}

// ---------- render ----------
function render(){
  const root = $('#app');
  if(G && G.biomes && G.floor && G.screen !== 'end'){ const pal = BIOMES[biomeKey()].pal; root.style.cssText = `--bg:${pal.bg};--tile:${pal.tile};--rev:${pal.rev};--acc:${pal.acc};--ink:${pal.ink}`; }
  else root.style.cssText = '';
  const s = !G ? (UI.screen || 'title') : G.screen;
  let html = '';
  if(!G && s === 'title') html = vTitle();
  else if(!G && s === 'setup') html = vSetup();
  else if(!G && s === 'characters') html = vCharacters();
  else if(!G && s === 'leaderboard') html = vLeaderboard();
  else if(!G && s === 'intro') html = vIntro();
  else if(!G && s === 'codex') html = vCodex();
  else if(s === 'map') html = vGame();
  else if(s === 'camp') html = vCamp();
  else if(s === 'gate') html = vGate();
  else if(s === 'end') html = vEnd();
  else html = vTitle();
  root.innerHTML = html + vModal() + (UI.flash ? `<div class="flash">${esc(UI.flash)}</div>` : '');
  UI.flash = null;
  const lg = $('.log'); if(lg) lg.scrollTop = lg.scrollHeight;
}
function vTitle(){
  return `<section class="title"><div class="emb">${Array.from({length: 18}, (_, i) => `<i style="--d:${(i*0.37)%5}s;--x:${(i*53)%100}%"></i>`).join('')}</div>
  <div class="tcard"><div class="torch">${spr('flame')}</div><h1>Rift Wardens</h1><p class="sub">Hollow Deep</p>
  <p class="blurb">A co-op roguelike dungeon crawl for 1 to 4 heroes on one screen. Descend three floors, keep the torch alive, and face whatever the Rift Gate decides you deserve.</p>
  <div class="tbtns"><button class="btn big" data-a="newsetup">New Run</button>
  ${hasSave() ? '<button class="btn big alt" data-a="continue">Continue</button>' : ''}
  ${hasPendingDaily() ? '<button class="btn alt" data-a="retryDaily">Retry daily score</button>' : ''}
  <button class="btn" data-a="daily">Daily Endless Run</button><button class="btn" data-a="leaderboard">Daily Leaderboard</button><button class="btn" data-a="codex">Codex &amp; Boss Gallery</button><button class="btn" data-a="howto">How to Play</button>
  <button class="btn ghost" data-a="mute">${P.mute ? 'Sound off' : 'Sound on'}</button></div>
  <p class="meta">Ember Shards ${P.shards} · Runs ${P.runs} · Wins ${P.wins} · Raid bosses beaten ${P.beaten.filter(b => RAIDS[b]).length}/15</p>${UI.dailyStatus ? `<p class="note">${esc(UI.dailyStatus)}</p>` : ''}</div></section>`;
}
function vSetup(){
  const S = UI.setup;
  return `<section class="setup"><header class="shead"><button class="btn ghost" data-a="title">Back</button><h2>${S.daily ? 'Daily Endless Run' : 'Prepare your run'}</h2><span></span></header>
  <div class="srow setup-options"><div><div class="lbl">Heroes (hot-seat)</div><div class="chips">${[1,2,3,4].map(n => `<button class="chip ${S.n === n ? 'on' : ''}" data-a="sn" data-v="${n}">${n}</button>`).join('')}</div></div>
  <div><div class="lbl">Run modifier</div><div class="chips">${S.daily ? `<span class="chip on">${esc(MODS[S.mod][0])}</span>` : Object.entries(MODS).map(([k, m]) => `<button class="chip ${S.mod === k ? 'on' : ''}" data-a="smod" data-v="${k}" title="${esc(m[1])}">${m[0]}</button>`).join('')}</div><p class="note">${esc(MODS[S.mod][1])}</p></div>
  <div><div class="lbl">Length</div><div class="chips">${S.daily ? '<span class="chip on">Endless</span>' : `<button class="chip ${!S.quick ? 'on' : ''}" data-a="squick" data-v="0">Full (3 floors)</button><button class="chip ${S.quick ? 'on' : ''}" data-a="squick" data-v="1">Quick (2 floors)</button>`}</div></div>
  <div><div class="lbl">${S.daily ? 'Daily seed (UTC)' : 'Seed (optional)'}</div><input data-in="seed" value="${esc(S.seed)}" placeholder="random" maxlength="24" aria-label="Seed" ${S.daily ? 'readonly' : ''}></div></div>
  ${S.daily ? `<div class="daily-note"><label class="lbl" for="leaderboard-name">Leaderboard name</label><input id="leaderboard-name" data-in="leaderboardName" value="${esc(S.playerName)}" maxlength="20" aria-label="Leaderboard name"><p class="note">Replay as often as you like today. Your best score in each party size counts. Clear floors, then bank your score at Camp or play until you fall. The top three in each bracket earn Rift Seals for future cosmetics.</p></div>` : ''}
  <div class="go"><button class="btn big" data-a="characters">Continue</button></div></section>`;
}
function vCharacters(){
  const S = UI.setup;
  const card = (h, i) => `<div class="hcard" style="--hc:${COLORS[i]}"><div class="${portrait(h)}" role="img" aria-label="${heroGender(h) === 'female' ? 'Female' : 'Male'} ${esc(RACES[h.race].name)} ${esc(CLASSES[h.cls].name)} portrait"><span class="class-emblem" aria-hidden="true">${spr(CLASSES[h.cls].g, '#ffe6b5')}</span></div><div class="hhead"><span class="tok art ${heroArt(h)}">${spr(CLASSES[h.cls].g, '#1a1410')}</span><input data-in="name" data-i="${i}" value="${esc(h.name)}" maxlength="14" aria-label="Hero ${i+1} name"></div>
    <div class="lbl">Race</div><div class="chips">${Object.entries(RACES).map(([k, r]) => `<button class="chip ${h.race === k ? 'on' : ''}" data-a="srace" data-v="${i}:${k}" title="${esc(r.trait + ' / ' + r.draw)}">${r.name}</button>`).join('')}</div>
    <div class="lbl">Portrait</div><div class="chips"><button class="chip ${h.gender !== 'female' ? 'on' : ''}" data-a="sgender" data-v="${i}:male">Male</button><button class="chip ${h.gender === 'female' ? 'on' : ''}" data-a="sgender" data-v="${i}:female">Female</button></div>
    <p class="note">${esc(RACES[h.race].trait)}. <i>Drawback: ${esc(RACES[h.race].draw)}.</i> ${esc(RACES[h.race].hook)}</p>
    <div class="lbl">Class</div><div class="chips">${Object.entries(CLASSES).map(([k, c]) => `<button class="chip class-choice ${h.cls === k ? 'on' : ''}" data-a="scls" data-v="${i}:${k}">${spr(c.g, '#e8cc9d')}${c.name}</button>`).join('')}</div>
    <p class="note">${esc(CLASSES[h.cls].role)}. Move ${CLASSES[h.cls].move}. <b>Class perk:</b> ${esc(CLASSES[h.cls].perk)}. Starts with ${esc(SKILLS[CLASSES[h.cls].starter].name)}: ${esc(SKILLS[CLASSES[h.cls].starter].desc)}</p>
    <div class="lbl">Starting relic ${S.daily ? '' : `<button class="mini" data-a="reroll" data-v="${i}" ${P.shards < 1 ? 'disabled' : ''}>Reroll (1 Shard)</button>`}</div>
    <div class="relics">${h.offers.map(r => `<button class="rel ${h.relic === r ? 'on' : ''}" data-a="srelic" data-v="${i}:${r}"><b>${esc(RELICS[r].name)}</b><span>${esc(RELICS[r].desc)}</span></button>`).join('')}</div></div>`;
  return `<section class="setup"><header class="shead"><button class="btn ghost" data-a="setup">Back</button><h2>Gather your Wardens</h2><span></span></header>
  <div class="hcards">${S.heroes.slice(0, S.n).map(card).join('')}</div>
  <div class="go"><button class="btn big" data-a="begin">Descend</button></div></section>`;
}
function vIntro(){
  const p = INTRO[UI.intro];
  return `<section class="intro"><div class="panel"><div class="pnum">${UI.intro + 1} / ${INTRO.length}</div><h2>${esc(p[0])}</h2><p>${esc(p[1])}</p>
  <div class="tbtns"><button class="btn" data-a="inext">${UI.intro + 1 < INTRO.length ? 'Next' : 'Take up the torch'}</button><button class="btn ghost" data-a="iskip">Skip intro</button></div></div></section>`;
}
function hpPips(cur, max, cls = 'hp'){ let s = ''; for(let i=0;i<max;i++) s += `<i class="${i < cur ? cls : 'empty'}"></i>`; return `<span class="pips">${s}</span>`; }
function intentBadge(m){
  if(!m.intent) return '';
  if(m.hid && !seesHidden()) return `<span class="int" title="${esc(INTENT_INFO.h)}">?</span>`;
  const k = m.intent[0], n = m.intent.slice(1);
  const ic = {a: '⚔', g: '⛨', c: '♪', k: '☠', r: '»', f: '✹'}[k] || '?';
  let txt = k === 'a' ? `${ic}${(+n + (m.charged ? +n : 0))}` : ic;
  return `<span class="int ${k}" title="${esc(INTENT_INFO[k] + (m.charged ? ' (CHARGED: double damage)' : ''))}">${txt}</span>`;
}
function monChip(m, h, big){
  const tag = m.ct ? `<span class="ctag" style="color:${TAGS[m.ct].c}" title="${m.ct}">${TAGS[m.ct].i}</span>` : '';
  const can = h && !h.acted && !h.down && fightTargets(h).includes(m);
  const tip = `${m.name}${m.champ ? ' — Champion: ' + m.affix.join(', ') : ''}${m.elite ? ' — Elite' : ''} · number ${m.n}${m.guard ? '+2 guard' : ''} · health ${m.hp}/${m.max}${m.weak ? ' · weak to ' + m.weak : ''}${m.ward ? ' · warded vs ' + m.ward : ''}`;
  return `<button class="mon ${m.champ ? 'champ' : ''} ${m.elite ? 'elite' : ''} ${can ? 'hit' : ''} ${big ? 'big' : ''}" ${can ? `data-a="hit" data-v="${m.u}"` : ''} title="${esc(tip)}">${intentBadge(m)}${creature(m.g, m.id === 'tgoblin' ? '#ffd54a' : null)}<span class="mn">${m.n}${m.guard ? '<sup>+2</sup>' : ''}</span>${tag}${hpPips(m.hp, Math.min(m.max, 8), 'mhp')}</button>`;
}
function tileView(t, i, h){
  const reach = canStep(h, t);
  const heroes = G.heroes.filter(x => x.x === t.x && x.y === t.y);
  const icon = {chest: 'chest', opened: 'open', trap: 'trap', shrine: 'shrine', event: 'q', echo: 'q', door: 'door', stairs: 'stairs', memory: 'mem', boss: 'boss', start: 'flame'}[t.type];
  let inner = '';
  if(!t.rev){ inner = (partyR('compass') && t.type === 'memory') ? `<span class="hint">${spr('mem', '#ffd36b')}</span>` : ''; }
  else {
    if(icon && !(t.type === 'trap' && !t.armed)) inner += `<span class="ticon ${t.done && t.type !== 'stairs' ? 'done' : ''} ${t.type}">${spr(icon, t.type === 'trap' ? '#ff6b5a' : t.type === 'boss' ? '#d9d2c3' : 'var(--acc)')}</span>`;
    if(t.gold) inner += `<span class="gold">${t.gold}g</span>`;
    const ms = liveMons(t);
    if(ms.length) inner += `<div class="mons">${ms.slice(0, 4).map(m => monChip(m, h)).join('')}</div>`;
  }
  if(heroes.length) inner += `<div class="heroes">${heroes.map(x => `<span class="tok art ${heroArt(x)} sm ${x === h ? 'me' : ''} ${x.down ? 'down' : ''}" style="--hc:${x.color}" title="${esc(x.name)}">${spr(CLASSES[x.cls].g, '#1a1410')}</span>`).join('')}</div>`;
  return `<div class="tile ${t.rev ? 'rev' : 'hid'} ${reach ? 'reach' : ''} ${heroes.includes(h) ? 'here' : ''}" ${reach ? `data-a="tile" data-v="${i}" role="button" tabindex="0" aria-label="Move to ${String.fromCharCode(65 + t.x)}${t.y + 1}"` : ''}><span class="coord">${String.fromCharCode(65 + t.x)}${t.y + 1}</span>${inner}</div>`;
}
function vTop(){
  const B = BIOMES[biomeKey()];
  let fl = ''; for(let i=0;i<TORCH_MAX;i++) fl += `<i class="${i < G.torch ? 'lit' : ''}"></i>`;
  let dm = ''; for(let i=0;i<12;i++) dm += `<i class="${i < G.doom ? 'on' : ''}"></i>`;
  const d = UI.die, fresh = d && d.fresh;
  if(d) d.fresh = 0;
  return `<header class="top"><div class="where"><b>${G.enc && G.enc.kind === 'raid' ? 'The Rift' : 'Floor ' + G.floor + ' · ' + esc(B.name)}</b><span>Round ${G.round} · Seed ${esc(G.seed)}</span></div>
  <div class="meter" title="Torch: -1 each round. At 0 it is DARK: monsters +1, failed rolls draw Mishaps, and Doom rises every 3 dark rounds."><span>Torch ${G.torch}/${TORCH_MAX}</span><div class="flames">${fl}</div></div>
  <div class="meter" title="Doom: rises from retreats, torch outages and events. 12 = the run is lost."><span>Doom ${G.doom}/12</span><div class="doom">${dm}</div></div>
  <div class="stat" title="Party gold">${G.gold}<small>gold</small></div><div class="stat" title="Ember Fragments">${G.frags}<small>frags</small></div>
  <div class="die ${fresh ? 'roll' : ''}" title="Last roll">${d ? d.n : '–'}</div>
  <button class="btn ghost sm" data-a="mute" aria-label="Toggle sound">${P.mute ? 'Sound off' : 'Sound on'}</button><button class="btn ghost sm" data-a="menu">Menu</button></header>`;
}
function vGame(){
  const h = cur();
  const board = G.enc ? vArena(h) : `<div class="board">${G.map.map((t, i) => tileView(t, i, h)).join('')}</div>`;
  const legend = G.enc ? '' : `<p class="legend">Click a glowing tile to move. Click a monster on your tile to attack it. Arrow keys move; F fights; E ends the turn.</p>`;
  return `${vTop()}<main class="game"><section class="stage">${board}${legend}</section><aside class="side">${vHero(h)}${vParty(h)}</aside></main><section class="log" aria-live="polite">${G.log.slice(-60).map(l => `<p class="${l[1]}">${esc(l[0])}</p>`).join('')}</section>`;
}
function vArena(h){
  const e = G.enc, b = e.boss;
  const pct = Math.max(0, b.hp / b.max * 100);
  const marks = e.kind === 'floor' ? [50] : e.id === 'lyra' ? [] : [67, 34];
  let mech = '';
  if(e.kind === 'floor'){
    const FB = floorBoss();
    mech += `<p class="job"><b>Phase ${e.phase}.</b> ${esc(e.phase === 1 ? FB.p1 : FB.p2)}</p>`;
    if(e.id === 'marek' && e.phase === 2) mech += `<p class="mtag">Escapes ${e.d.esc}/${G.flags.journal === 'take' ? 3 : 2}${e.d.held ? ' · HELD this round' : ''}</p>`;
    if(e.id === 'sera' && e.phase === 1){ const mh = G.heroes[e.d.mist]; mech += `<p class="mtag warn">Mist on ${esc(mh ? mh.name : '?')}${mh && mh.t.out ? ' (stepped out)' : ''}</p>`; }
    if(e.id === 'colossus' && e.d.charging) mech += `<p class="mtag warn">OVERLOAD CHARGING${e.d.brace != null ? ' · braced by ' + esc(G.heroes[e.d.brace].name) : ' · nobody braced!'}</p>`;
    if(G.flags['weak' + G.floor]) mech += `<p class="mtag">Weak to ${G.fbWeak[G.floor]} (+2)</p>`;
  } else {
    const R = RAIDS[e.id];
    mech += `<p class="job">${esc(R.mech)}</p>`;
    if(e.weak) mech += `<p class="mtag">Weak to <b style="color:${TAGC[e.weak]}">${e.weak}</b>${e.imm ? ` · immune to ${e.imm}` : ''}</p>`;
    if(e.id === 'lyra'){ let s = ''; for(let i=0;i<10;i++) s += `<i class="${i < e.d.sorrow ? 'on' : ''}"></i>`; mech += `<div class="meter wide"><span>Sorrow ${e.d.sorrow}/10${e.phase === 3 ? ` · calm ${e.d.calm}/2` : ''}</span><div class="doom">${s}</div></div>`; }
    if(e.id === 'regent'){ let s = ''; for(let i=0;i<6;i++) s += `<i class="${i < e.d.torch ? 'lit' : ''}"></i>`; mech += `<div class="meter wide"><span>Raid torch ${e.d.torch}/6 · Light tokens ${e.d.tokens}</span><div class="flames">${s}</div></div>`; }
    if(e.id === 'plague') mech += `<p class="mtag">Plague: ${alive().map(x => `${esc(x.name)} ${e.d.st[x.id] || 0}/3`).join(' · ')}</p>`;
    if(e.id === 'forge' && e.d.shield > 0) mech += `<p class="mtag">Heat shield ${e.d.shield}</p>`;
    if(e.id === 'dark') mech += `<p class="mtag">Torches: ${e.d.torches.map(i => esc(G.heroes[i].name)).join(', ') || 'none!'}</p>`;
    if(e.id === 'ysmarith' && e.d.fireAt === G.round) mech += `<p class="mtag warn">DRAGONFIRE this round: take cover!</p>`;
    if(e.id === 'aldric' && e.d.ds) mech += `<p class="mtag warn">DOOM STRIKE: deal 5 this round (${e.dmgRound}/5)</p>`;
    if(e.id === 'warden'){ const pat = e.d.pat; mech += `<div class="pattern">${pat.map((a, i) => `<span class="pstep">${e.phase === 3 && i === 2 && !seesHidden() ? '?' : esc(a)}</span>`).join('<i>→</i>')}</div>`; }
    if(e.card) mech += `<p class="mtag card">Last attack: <b>${esc(e.card[0])}</b></p>`;
  }
  const plates = b.plates && b.plates.length ? `<span class="plates">${b.plates.map(p => `<i title="Iron plate ${p}">${p}</i>`).join('')}</span>` : '';
  const shell = b.shell > 0 ? `<span class="shell">Ice shell ${b.shell}</span>` : '';
  const can = h && !h.acted && !h.down;
  const bossClick = can && !(e.id === 'warden') ? `data-a="hit" data-v="${b.u}"` : '';
  const hpRow = e.id === 'lyra' ? '' : `<div class="bhp"><div style="width:${pct}%"></div>${marks.map(m => `<s style="left:${m}%"></s>`).join('')}<span>${b.hp}/${b.max}</span></div>`;
  return `<div class="arena ${e.kind}"><div class="bossrow"><button class="boss ${can ? 'hit' : ''}" ${bossClick} title="${esc(b.name)}">${e.kind === 'floor' ? intentBadge(b) : ''}${bossPortrait(e.id, b.g)}${b.ct ? `<span class="ctag" style="color:${TAGS[b.ct].c}">${TAGS[b.ct].i}</span>` : ''}</button>
  <div class="binfo"><h2>${esc(b.name)}</h2><p class="ph">Phase ${e.phase}${b.n ? ` · defense ${b.n}${b.guard ? '+2' : ''}` : ''}</p>${hpRow}${plates}${shell}${mech}</div></div>
  <div class="adds">${e.adds.filter(m => !m.dead).map(m => monChip(m, h, true)).join('') || '<p class="muted">No adds.</p>'}</div>
  <div class="party-row">${G.heroes.map(x => `<span class="tok art ${heroArt(x)} lg ${x === h ? 'me' : ''} ${x.down ? 'down' : ''} ${x.f.frozen ? 'frozen' : ''}" style="--hc:${x.color}" title="${esc(x.name)}">${spr(CLASSES[x.cls].g, '#1a1410')}<b>${esc(x.name)}</b>${hpPips(x.hp, maxHp(x))}</span>`).join('')}</div></div>`;
}
function vHero(h){
  if(!h) return '';
  const sk = skillIds(h).map(id => { const st = skillState(h, id); const s = SKILLS[id]; return `<button class="skill ${st ? 'off' : ''}" ${st ? '' : `data-a="skill" data-v="${id}"`} title="${esc(s.desc + (s.combo ? ' (' + s.combo + ')' : '') + (st ? ' — ' + st : ''))}"><b>${esc(s.name)}</b><small>${s.lim === 'passive' ? 'passive' : s.lim === 'room' ? '1/room' : '1/floor'}${st && st !== 'passive' ? ' · ' + esc(st) : ''}</small></button>`; }).join('');
  const acts = [];
  const lf = enemiesLocal(h);
  const ft = fightTargets(h);
  const e = G.enc;
  if(!(e && e.id === 'warden')) acts.push(`<button class="act" data-a="fight" ${h.acted || !ft.length ? 'disabled' : ''}>Fight${ft.length ? ` (${ft.length})` : ''}</button>`);
  const ii = interactInfo(h);
  if(ii) acts.push(`<button class="act" data-a="interact" ${ii.dis || (h.acted && !ii.free) ? 'disabled' : ''}>${esc(ii.label)}</button>`);
  const dt = disarmTargets(h); if(dt.length) acts.push(`<button class="act" data-a="disarm" ${h.acted ? 'disabled' : ''}>Disarm adjacent trap</button>`);
  if(h.pack.length) acts.push(`<button class="act" data-a="items" ${h.acted ? 'disabled' : ''}>Use item (${h.pack.length})</button>`);
  if(h.race === 'dragonborn' && !h.f.breath && lf.length && !(e && e.id === 'warden')) acts.push(`<button class="act" data-a="breath" ${h.acted ? 'disabled' : ''}>Fire Breath</button>`);
  if(helpTargets(h).length) acts.push(`<button class="act" data-a="help" ${h.acted ? 'disabled' : ''}>Help up an ally (4+)</button>`);
  if(h.cap && !h.capUsed && !(e && e.id === 'warden')) acts.push(`<button class="act cap" data-a="cap" ${h.acted ? 'disabled' : ''} title="${esc(CAPS[h.cap].desc)}">Capstone: ${esc(CAPS[h.cap].name)}${!e ? ' (gone for the raid!)' : ''}</button>`);
  arenaActs(h).forEach((a, i) => acts.push(`<button class="act arena" data-a="arena" data-v="${i}" title="${esc(a.hint || '')}">${esc(a.label)}${a.free ? ' (free)' : ''}</button>`));
  let duel = '';
  if(e && e.id === 'warden' && !h.acted){
    const picks = UI.duel[h.id] || [];
    duel = `<div class="duel"><p class="lbl">Read the pattern. Pick a defense for each step.</p>${e.d.pat.map((a, i) => `<div class="drow"><span>${e.phase === 3 && i === 2 && !seesHidden() ? '???' : esc(a)}</span>${['Block','Dodge','Parry','Counter'].map(d => `<button class="chip ${picks[i] === d ? 'on' : ''}" data-a="dpick" data-v="${i}:${d}">${d}</button>`).join('')}</div>`).join('')}
    <button class="act" data-a="dstrike" ${picks.filter(Boolean).length < 3 ? 'disabled' : ''}>Lock in and strike</button><p class="note">Slash, Shield Bash, Kick: Block. Lunge, Sweep: Dodge. Overhead, Feint, Rising Cut: Parry. Counter works on Slash, Lunge, Feint, Rising Cut and Kick, and adds damage.</p></div>`;
  }
  const gear = ['W','A','T'].map(s => { const it = h.gear[s] && item(h.gear[s]); return `<li><span class="slot">${{W:'Weapon',A:'Armor',T:'Trinket'}[s]}</span>${it ? `<span class="r${it.r}" title="${esc(it.perk || '')}">${esc(it.name)}${it.tag ? ` <em style="color:${TAGC[it.tag]}">${it.tag}</em>` : ''}${it.cursed ? ' (cursed)' : ''}</span>` : '<span class="muted">empty</span>'}</li>`; }).join('');
  const mis = h.mishaps.map(m => `<span class="mis ${MISHAPS[m.id].k}" title="${esc(MISHAPS[m.id].desc)}">${esc(MISHAPS[m.id].name)}</span>`).join('') + h.scars.map(s => `<span class="mis scar" title="${esc(SCARS[s].desc)}">${esc(SCARS[s].name)}</span>`).join('');
  return `<div class="hero" style="--hc:${h.color}"><div class="hhead"><span class="tok art ${heroArt(h)}">${spr(CLASSES[h.cls].g, '#1a1410')}</span><div><h3>${esc(h.name)}'s turn</h3><p>${RACES[h.race].name} ${CLASSES[h.cls].name}${h.sub ? ' · ' + SUBS[h.sub].name : ''} · level ${h.lvl}</p></div></div>
  <div class="hstats"><span>Health ${hpPips(h.hp, maxHp(h))} ${h.hp}/${maxHp(h)}</span><span>Attack ${fmtB(atk(h))}</span><span>Defense ${def(h)}</span><span>Moves ${G.enc ? '–' : h.moves}</span><span>XP ${h.xp}${h.lvl < 4 ? '/' + LV[h.lvl + 1] : ''}</span></div>
  <p class="note"><b>Race:</b> ${esc(RACES[h.race].trait)} · <b>Class:</b> ${esc(CLASSES[h.cls].perk)}</p>
  ${h.acted ? '<p class="note">Action used.' + (!G.enc && h.moves ? ' You can still move.' : '') + '</p>' : ''}
  <div class="acts">${acts.join('')}</div>${duel}
  <div class="lbl">Skills</div><div class="skills">${sk}</div>
  <details><summary>Gear, pack, relics${h.mishaps.length + h.scars.length ? ' and Mishaps' : ''}</summary><ul class="gear">${gear}</ul>
  <p class="note">Pack: ${h.pack.map(k => esc(CONSUMABLES[k].name)).join(', ') || 'empty'}</p>
  <p class="note">Relics: ${h.relics.map(r => `<span title="${esc(RELICS[r].desc)}">${esc(RELICS[r].name)}</span>`).join(', ') || 'none'}</p>
  ${G.stash.length ? `<p class="lbl">Party stash (equip is free)</p><div class="stash">${G.stash.map((id, i) => `<button class="mini" data-a="equip" data-v="${i}" title="${esc(item(id).perk || '')}">${esc(item(id).name)}</button>`).join('')}</div>` : ''}</details>
  ${mis ? `<div class="mises">${mis}</div>` : ''}
  <button class="btn end" data-a="end">End turn</button></div>`;
}
function vParty(h){
  return `<div class="party">${G.heroes.map(x => `<div class="prow ${x === h ? 'me' : ''} ${x.down ? 'down' : ''}" style="--hc:${x.color}"><span class="tok art ${heroArt(x)} sm">${spr(CLASSES[x.cls].g, '#1a1410')}</span><b>${esc(x.name)}</b><span>${x.down ? 'DOWNED' : hpPips(x.hp, maxHp(x))}</span><small>L${x.lvl} ${x.mishaps.length ? '· ' + x.mishaps.length + ' mishap' + (x.mishaps.length > 1 ? 's' : '') : ''}</small></div>`).join('')}</div>`;
}
function vCamp(){
  const C = G.camp;
  const heroCard = h => {
    const curable = h.mishaps.map((m, i) => { const M = MISHAPS[m.id]; const need = partyR('ironwill') ? 1 : 2; const warn = M.scar && m.c === need - 1 ? ` <em class="warnt">evolves next Camp into ${SCARS[M.scar].name}</em>` : ''; let btn = ''; if(M.k === 'wound') btn = `<button class="mini" data-a="cure" data-v="${h.id}:${i}" ${G.gold < 1 ? 'disabled' : ''}>Cure (1 gold)</button>`; else if(M.k === 'curse') btn = `<button class="mini" data-a="cure" data-v="${h.id}:${i}" ${h.xp - LV[h.lvl] < 2 ? 'disabled' : ''}>Cleanse (2 XP)</button>`; else btn = `<button class="mini" data-a="cure" data-v="${h.id}:${i}" ${G.gold < 1 ? 'disabled' : ''}>Rest it off (1 gold)</button>`; return `<li><span class="mis ${M.k}">${esc(M.name)}</span> ${esc(M.desc)}${warn} ${btn}</li>`; }).join('');
    const gear = ['W','A','T'].map(s => { const it = h.gear[s] && item(h.gear[s]); return `<li><span class="slot">${{W:'Weapon',A:'Armor',T:'Trinket'}[s]}</span>${it ? `<span class="r${it.r}" title="${esc(it.perk || '')}">${esc(it.name)}${it.atk ? ' +' + it.atk + ' atk' : ''}${it.def ? ' +' + it.def + ' def' : ''}${it.tag ? ' · ' + it.tag : ''}</span> ${it.cursed ? '<em>cursed</em>' : `<button class="mini" data-a="unequip" data-v="${h.id}:${s}">Unequip</button>`}` : '<span class="muted">empty</span>'}</li>`; }).join('');
    return `<div class="ccard" style="--hc:${h.color}"><div class="hhead"><span class="tok art ${heroArt(h)}">${spr(CLASSES[h.cls].g, '#1a1410')}</span><div><h3>${esc(h.name)}</h3><p>${RACES[h.race].name} ${CLASSES[h.cls].name}${h.sub ? ' · ' + SUBS[h.sub].name : ''} · level ${h.lvl} · ${h.hp}/${maxHp(h)} health · ${h.xp} XP</p></div></div>
    ${canLevel(h) ? `<button class="btn lvl" data-a="level" data-v="${h.id}">Level up to ${h.lvl + 1}</button>` : h.lvl < 4 ? `<p class="note">${LV[h.lvl + 1] - h.xp} XP to level ${h.lvl + 1}.</p>` : '<p class="note">Max level.</p>'}
    <ul class="gear">${gear}</ul>${curable ? `<ul class="cures">${curable}</ul>` : ''}${h.scars.length ? `<p class="note">Scars: ${h.scars.map(s => esc(SCARS[s].name)).join(', ')}</p>` : ''}
    <div class="lbl">Shop (1 per Camp, ${price()} gold)</div><div class="chips">${['heal','oil','luck','key','antidote','bomb','smoke'].map(k => `<button class="chip" data-a="buy" data-v="${h.id}:${k}" ${C.bought[h.id] || G.gold < price() || h.pack.length >= 3 ? 'disabled' : ''} title="${esc(CONSUMABLES[k].desc)}">${esc(CONSUMABLES[k].name)}</button>`).join('')}</div>
    <p class="note">Pack: ${h.pack.map(k => esc(CONSUMABLES[k].name)).join(', ') || 'empty'} · Relics: ${h.relics.map(r => esc(RELICS[r].name)).join(', ')}</p></div>`;
  };
  const commons = G.stash.filter(s => item(s).r === 'C').length;
  return `${vTop()}<section class="camp"><div class="campfire">${spr('flame')}</div><h2>Camp · after Floor ${G.floor}</h2><p class="voice">The Voice: <i>${esc(C.voice)}</i></p>
  ${C.notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
  ${!C.drafted ? `<div class="draft"><h3>Spoils of the floor boss: choose one</h3><div class="dopts">${C.draft.map((d, i) => `<button class="dopt" data-a="draft" data-v="${i}"><span class="lbl">${{gear: 'Gear', relic: 'Relic', cons: 'Supplies'}[d.k]}</span><b>${esc(d.k === 'gear' ? item(d.id).name : d.k === 'relic' ? RELICS[d.id].name : '2 × ' + CONSUMABLES[d.id].name)}</b><span>${esc(d.k === 'gear' ? `${item(d.id).atk ? '+' + item(d.id).atk + ' attack ' : ''}${item(d.id).def ? '+' + item(d.id).def + ' defense ' : ''}${item(d.id).tag || ''} ${item(d.id).perk || ''}` : d.k === 'relic' ? RELICS[d.id].desc : CONSUMABLES[d.id].desc)}</span></button>`).join('')}</div></div>` : ''}
  <div class="stashbox"><h3>Party stash · ${G.gold} gold</h3>${G.stash.length ? G.stash.map((id, i) => { const it = item(id); return `<div class="srow2"><span class="r${it.r}" title="${esc(it.perk || '')}">${esc(it.name)} <small>${{W:'weapon',A:'armor',T:'trinket'}[it.s]}${it.atk ? ' +' + it.atk + ' atk' : ''}${it.def ? ' +' + it.def + ' def' : ''}${it.tag ? ' · ' + it.tag : ''}${it.cursed ? ' · CURSED' : ''}</small></span>${G.heroes.map(h => `<button class="mini" data-a="cequip" data-v="${i}:${h.id}" style="--hc:${h.color}">${esc(h.name)}</button>`).join('')}</div>`; }).join('') : '<p class="muted">Empty.</p>'}
  ${commons >= 2 ? '<button class="btn" data-a="craft">Craft: 2 Commons into 1 Rare</button>' : ''}</div>
  <div class="ccards">${G.heroes.map(heroCard).join('')}</div>
  <div class="go"><button class="btn big" data-a="leave">${!G.daily && G.floor >= G.floors ? 'Approach the Rift Gate' : `Descend to Floor ${G.floor + 1}`}</button>${G.daily ? '<button class="btn ghost" data-a="retire">Bank score and end run</button>' : ''}</div></section>`;
}
function vGate(){
  const g = G.gate;
  const dom = domTag(), cursed = G.heroes.reduce((s, h) => s + gearList(h).filter(i => i.cursed).length, 0);
  const facts = [['Ember Fragments', G.frags + '/6'], ['Mishaps drawn', G.stats.mishaps], ['Cursed items', cursed], ['Dominant tag', dom || 'none'], ['Torch outages', G.track.torchOuts], ['Kills', G.stats.kills], ['Unspent gold', G.gold], ['Any hero downed', G.track.downed ? 'yes' : 'no'], ['Time bent', G.track.time ? 'yes' : 'no']];
  let body = '';
  if(G.frags >= 6 && g.asked == null){
    body = `<p class="voice">"At the bottom there is a door. Behind it, someone waits."</p><p class="voice">The Voice: <i>"Will you follow my voice?"</i></p><div class="tbtns"><button class="btn big" data-a="follow" data-v="1">Follow</button><button class="btn big alt" data-a="follow" data-v="0">Refuse</button></div>`;
  } else {
    const id = g.chosen || (g.chosen = gateBoss());
    const R = RAIDS[id];
    body = `<div class="gboss"><span class="bigspr">${bossPortrait(id, R.g)}</span><div><p class="lbl">The Rift Gate opens on</p><h2>${esc(R.name)}</h2><p class="note">Chosen because: ${esc(R.rule)}</p><p>${esc(R.mech)}</p><p class="note">Weakness: ${esc(R.weak === 'rotating' ? 'rotates' : R.weak || 'none')} · Immune: ${esc(R.imm || 'none')}</p></div></div><div class="go"><button class="btn big" data-a="raid">Enter the raid</button></div>`;
  }
  return `${vTop()}<section class="gate"><h1>The Rift Gate</h1><p class="sub">The Gate reads how you played and picks who waits for you.</p><dl class="facts">${facts.map(f => `<div><dt>${f[0]}</dt><dd>${f[1]}</dd></div>`).join('')}</dl>${body}</section>`;
}
function vEnd(){
  const s = G.stats, mins = Math.round((Date.now() - s.start) / 60000);
  return `<section class="endscr ${G.won ? 'won' : 'lost'}"><div class="tcard"><p class="lbl">${G.daily ? 'Daily Endless · ' + esc(G.dailyDate) + ' UTC' : G.won ? 'Ending' : 'Run over'}</p><h1>${esc(G.endTitle)}</h1><p class="blurb">${esc(G.endText)}</p>${G.daily ? `<p class="q">${s.floorsCleared} ${s.floorsCleared === 1 ? 'floor' : 'floors'} cleared · ${s.rounds} rounds</p><p class="note">${esc(UI.dailyStatus || 'Submitting daily score…')}</p>${UI.dailyStatus?.startsWith('Score not submitted') ? '<button class="btn" data-a="retryDaily">Retry submission</button>' : ''}` : ''}
  <dl class="facts">${[['Floors cleared', s.floorsCleared], ['Monsters slain', s.kills], ['Champions', s.champs], ['Combos', s.combos], ['Mishaps', s.mishaps], ['Damage taken', s.dmg], ['Rounds', s.rounds], ['Minutes', mins], ['Fragments', G.frags], ['Ember Shards earned', G.shardsRun + (G.randomMod ? 2 : 0)]].map(f => `<div><dt>${f[0]}</dt><dd>${f[1]}</dd></div>`).join('')}</dl>
  <p class="note">Seed ${esc(G.seed)}${G.stats.raid ? ' · Raid: ' + esc(RAIDS[G.stats.raid].name) : ''}</p>
  <div class="tbtns">${G.daily ? '<button class="btn big" data-a="againDaily">Play daily again</button><button class="btn" data-a="leaderboard">Daily leaderboard</button>' : '<button class="btn big" data-a="again">New run, same party</button><button class="btn" data-a="sameseed">Retry this seed</button>'}<button class="btn ghost" data-a="title">Title</button></div></div></section>`;
}
async function refreshLeaderboard(){
  const day = UI.boardDay;
  UI.board = null; UI.boardError = null; UI.accountError = null; UI.me = null; render();
  const partySize = UI.boardSize;
  try { const result = await dailyRequest('/v1/leaderboard?day=' + encodeURIComponent(day) + '&partySize=' + partySize); if(UI.boardDay === day && UI.boardSize === partySize) UI.board = result; }
  catch(error){ if(UI.boardDay === day && UI.boardSize === partySize) UI.boardError = error.message; }
  if(wardenKey()){
    try { UI.me = (await dailyRequest('/v1/me?partySize=' + partySize)).player; }
    catch(error){ UI.accountError = error.message; }
  }
  if(!G && UI.screen === 'leaderboard' && UI.boardDay === day && UI.boardSize === partySize) render();
}
function vLeaderboard(){
  const day = UI.boardDay || new Date().toISOString().slice(0, 10), rows = UI.board?.entries || [];
  return `<section class="setup leaderboard"><header class="shead"><button class="btn ghost" data-a="title">Back</button><h2>Daily Leaderboard</h2><span></span></header>
  <p class="note">Play as many daily runs as you like. Only your best score in each party size appears. Highest floor wins; ties go to fewer rounds, then more kills. After 00:00 UTC, places 1–3 in each bracket earn 100, 60, and 30 Rift Seals. Cosmetics arrive later.</p>
  <div class="chips"><button class="chip ${day === new Date().toISOString().slice(0,10) ? 'on' : ''}" data-a="boardDay" data-v="today">Today</button><button class="chip ${day !== new Date().toISOString().slice(0,10) ? 'on' : ''}" data-a="boardDay" data-v="yesterday">Yesterday</button><button class="mini" data-a="refreshBoard">Refresh</button></div>
  <div class="chips" aria-label="Party size">${[1,2,3,4].map(n => `<button class="chip ${UI.boardSize === n ? 'on' : ''}" data-a="boardSize" data-v="${n}">${n} ${n === 1 ? 'hero' : 'heroes'}</button>`).join('')}</div>
  <p class="note">${esc(day)} UTC · ${UI.board?.final ? 'Final standings' : 'Live standings'}</p>
  ${UI.boardError ? `<p class="note">${esc(UI.boardError)}</p>` : !UI.board ? '<p class="note">Loading standings…</p>' : rows.length ? `<div class="leaderboard-table" role="table" aria-label="Daily standings"><div class="leaderboard-row head" role="row"><span>Place</span><span>Warden</span><span>Floors</span><span>Rounds</span></div>${rows.map(row => `<div class="leaderboard-row" role="row"><b>${row.rank}</b><span>${esc(row.name)}</span><b>${row.floors}</b><span>${row.rounds}</span></div>`).join('')}</div>` : '<p class="note">No scores yet today. Be the first to descend.</p>'}
  <div class="leaderboard-account"><h3>Rift Seals</h3>${UI.me ? `<p><b>${esc(UI.me.name)}</b> · ${UI.me.seals} Rift Seals</p><button class="mini" data-a="showKey">Show recovery key</button>` : `<p class="note">Start a daily run to create your Warden key and keep earned Seals on this device.</p>${UI.accountError ? `<p class="note">${esc(UI.accountError)}</p>` : ''}`}
  <div class="restore-key"><label class="lbl" for="restore-key">Restore a Warden key</label><input id="restore-key" data-in="restoreKey" value="${esc(UI.restoreKey)}" placeholder="Paste your recovery key" autocomplete="off"><button class="mini" data-a="restoreKey">Restore</button></div></div></section>`;
}
function vCodex(){
  const tabs = [['bosses', 'Boss Gallery'], ['lore', 'Codex'], ['beasts', 'Bestiary']];
  let body = '';
  if(UI.tab === 'bosses') body = `<div class="gallery">${GATE_ORDER.map(id => { const R = RAIDS[id], b = P.beaten.includes(id), seen = (P.seen || []).includes(id); return `<div class="gcard ${b ? 'won' : ''}"><span class="bigspr ${b || seen ? '' : 'sil'}">${bossPortrait(id, R.g)}</span><h3>${b || seen ? esc(R.name) : '???'}</h3><p class="note">${esc(R.rule)}</p>${b ? `<p class="note"><b>${esc(R.end[0])}.</b> ${esc(R.end[1])}</p>` : ''}</div>`; }).join('')}</div>`;
  else if(UI.tab === 'lore') body = `<div class="lore">${Object.entries(CODEX).map(([k, c]) => P.codex.includes(k) ? `<article><h3>${esc(c[0])}</h3><p>${esc(c[1])}</p></article>` : `<article class="locked"><h3>Locked</h3><p>Found in events, on Memory Shrines and from bosses.</p></article>`).join('')}</div>`;
  else body = `<div class="lore"><p>${P.bestiary.length ? P.bestiary.map(esc).join(' · ') : 'Nothing slain yet.'}</p></div>`;
  return `<section class="setup"><header class="shead"><button class="btn ghost" data-a="title">Back</button><h2>Codex &amp; Boss Gallery</h2><span>${P.shards} Ember Shards</span></header><div class="chips tabs">${tabs.map(t => `<button class="chip ${UI.tab === t[0] ? 'on' : ''}" data-a="tab" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>${body}</section>`;
}
function vModal(){
  let m = UI.modal;
  if(G && G.ev && !m){
    const ev = EV[G.ev.id];
    m = {title: ev.t, body: `<p>${esc(ev.x)}</p><p class="note">${esc(G.heroes[G.ev.h].name)} decides.</p>`, ev: 1, opts: ev.o.map((o, i) => ({label: o[0], hint: o[1], dis: o[3] && !o[3](), i}))};
  }
  if(!m) return '';
  return `<div class="scrim"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(m.title)}">${m.big ? `<span class="bigspr">${creature(m.big)}</span>` : ''}<h2>${esc(m.title)}</h2><div class="mbody">${m.body || ''}</div><div class="mopts">${m.opts.map((o, i) => `<button class="mopt" data-a="${m.ev ? 'evopt' : 'mopt'}" data-v="${m.ev ? o.i : i}" ${o.dis ? 'disabled' : ''}><b>${esc(o.label)}</b>${o.hint ? `<span>${esc(o.hint)}</span>` : ''}</button>`).join('')}</div></div></div>`;
}
const HOWTO = `<p><b>Goal.</b> Clear three floors (two in a Quick Run), beat each floor boss, then survive whichever raid boss the Rift Gate picks.</p>
<p><b>Your turn.</b> Move up to 3 tiles (Rangers 4), then take ONE action: Fight, a skill, Search, Disarm or Use Item. Stepping onto a face-down tile reveals it. Entering a monster's tile stops you. Leaving a fight costs 2 Doom.</p>
<p><b>Combat.</b> Roll d6 + your attack against the monster's number. A hit deals your damage; a miss costs you 1 health. A natural 1 always misses and draws a Mishap.</p>
<p><b>Intents.</b> The icon above every monster shows what it will do at the end of the round: ⚔ attack, ⛨ guard (+2), ♪ call help, ☠ curse, » roam, ✹ charge (next attack doubles), ? hidden.</p>
<p><b>Combos.</b> Some skills apply a tag (Chilled, Burning, Marked, Staggered, Hallowed, Shadowed). Others trigger it for a big bonus. Set up a friend.</p>
<p><b>Torch and Doom.</b> The torch loses a flame every round. At 0 it is dark: monsters get +1, every failed roll draws a Mishap, and Doom rises every 3 rounds in the dark. Doom also rises from retreats, torch outages and some events. Doom 12 ends the run.</p>
<p><b>Mishaps.</b> Wounds and Curses stick until cured at Camp or by skills. One that survives two Camps evolves into a Scar, a permanent trait with an upside and a downside.</p>
<p><b>Camp.</b> Heal, level up (5, 15 and 25 XP), equip gear, craft, cure, shop, and pick a reward.</p>
<p><b>Bosses.</b> Floor bosses fight in two phases, each with a job for your party. The final raid boss depends on how you played: Fragments, Mishaps, cursed gear, your dominant element, torch outages, gold and more.</p>`;

// ---------- input ----------
function newSetup(){
  const rels = Object.keys(RELICS).filter(k => RELICS[k].start);
  const offers = () => { const a = rels.slice().sort(() => Math.random() - .5).slice(0, 3); return a; };
  const races = ['human','dwarf','elf','orc'], cls = ['warrior','ranger','mage','rogue'];
  UI.setup = {n: 1, mod: 'standard', quick: false, seed: '', daily: false, heroes: [0,1,2,3].map(i => { const o = offers(); return {name: ['Bram','Ilsa','Corvin','Nessa'][i], race: races[i], gender: ['male','female','male','female'][i], cls: cls[i], offers: o, relic: o[0]}; })};
}
const ACT = {
  newsetup(){ newSetup(); UI.screen = 'setup'; G = null; window.scrollTo(0, 0); },
  setup(){ if(!UI.setup) newSetup(); UI.screen = 'setup'; G = null; window.scrollTo(0, 0); },
  characters(){ UI.screen = 'characters'; window.scrollTo(0, 0); },
  title(){ G = null; UI.screen = 'title'; UI.modal = null; },
  continue(){ try { G = JSON.parse(localStorage.getItem('rw_run')); UI.modal = null; if(G.daily && !G.dailyRunId) G.daily = false; if(G.screen === 'end') G.screen = 'map'; } catch(e){ G = null; } },
  daily(){ const day = new Date().toISOString().slice(0, 10); newSetup(); const S = UI.setup, mods = ['torchbearer','glass','pacifist','hoard','champnight','standard']; S.daily = true; S.day = day; S.seed = 'DAILY-' + day; S.mod = mods[hashSeed(day) % mods.length]; S.playerName = P.leaderboardName || 'Warden'; const rels = Object.keys(RELICS).filter(k => RELICS[k].start); S.heroes.forEach((hero, i) => { hero.offers = rels.slice().sort((a, b) => hashSeed(day + i + a) - hashSeed(day + i + b)).slice(0, 3); hero.relic = hero.offers[0]; }); UI.screen = 'setup'; window.scrollTo(0, 0); UI.modal = {title: 'Daily Endless Run', body: `<p>Choose 1 to 4 heroes. Each party size has its own daily standings and top-three rewards for <b>${esc(day)} UTC</b>. Descend as far as you can and bank your score at Camp.</p>`, opts: [{label: 'OK', fn: () => {}}]}; },
  againDaily(){ G = null; ACT.daily(); },
  leaderboard(){ G = null; UI.screen = 'leaderboard'; UI.boardDay = new Date().toISOString().slice(0,10); window.scrollTo(0, 0); refreshLeaderboard(); return 1; },
  boardDay(v){ UI.boardDay = v === 'yesterday' ? new Date(Date.now() - 86400000).toISOString().slice(0,10) : new Date().toISOString().slice(0,10); refreshLeaderboard(); return 1; },
  boardSize(v){ UI.boardSize = Math.max(1, Math.min(4, Number(v) || 1)); refreshLeaderboard(); return 1; },
  refreshBoard(){ refreshLeaderboard(); return 1; },
  showKey(){ const key = wardenKey(); if(!key) return; UI.modal = {title:'Your Warden Key', body:`<p>Save this key to keep your Rift Seals if you switch devices or clear browser data. Anyone with it can use your account.</p><code class="warden-key">${esc(key)}</code>`, opts:[{label:'Close', fn:() => {}}]}; },
  restoreKey(){ const key = UI.restoreKey.trim(); if(!/^[A-Za-z0-9_-]{43}$/.test(key)){ UI.modal = {title:'Invalid key', body:'Paste the full Warden key.', opts:[{label:'OK', fn:() => {}}]}; return; } dailyRequest('/v1/me', undefined, key).then(result => { localStorage.setItem('rw_warden_key', key); UI.me = result.player; UI.restoreKey = ''; UI.accountError = null; refreshLeaderboard(); }).catch(error => { UI.modal = {title:'Could not restore key', body:esc(error.message), opts:[{label:'OK', fn:() => {}}]}; render(); }); return 1; },
  codex(){ UI.screen = 'codex'; },
  tab(v){ UI.tab = v; },
  howto(){ UI.modal = {title: 'How to Play', body: HOWTO, opts: [{label: 'Got it', fn: () => {}}]}; },
  mute(){ P.mute = P.mute ? 0 : 1; saveProfile(); },
  menu(){ UI.modal = {title: 'Menu', body: `<p>Seed <b>${esc(G.seed)}</b>. Your run saves after every action.</p>`, opts: [{label: 'How to Play', fn: () => ACT.howto()}, {label: 'Save and quit to title', fn: () => { save(); G = null; UI.screen = 'title'; }}, {label: 'Abandon this run', fn: () => { UI.modal = {title: 'Abandon the run?', body: 'This counts as a loss.', opts: [{label: 'Abandon', fn: () => lose('The Wardens turned back.')}, {label: 'Keep playing', fn: () => {}}]}; }}, {label: 'Resume', fn: () => {}}]}; },
  sn(v){ UI.setup.n = +v; }, smod(v){ UI.setup.mod = v; }, squick(v){ UI.setup.quick = v === '1'; },
  srace(v){ const [i, k] = v.split(':'); UI.setup.heroes[+i].race = k; },
  sgender(v){ const [i, k] = v.split(':'); UI.setup.heroes[+i].gender = k; },
  scls(v){ const [i, k] = v.split(':'); UI.setup.heroes[+i].cls = k; },
  srelic(v){ const [i, k] = v.split(':'); UI.setup.heroes[+i].relic = k; },
  reroll(v){ if(UI.setup.daily || P.shards < 1) return; P.shards--; saveProfile(); const rels = Object.keys(RELICS).filter(k => RELICS[k].start); const o = rels.sort(() => Math.random() - .5).slice(0, 3); UI.setup.heroes[+v].offers = o; UI.setup.heroes[+v].relic = o[0]; },
  begin(){ const S = UI.setup; if(S.daily && (!S.playerName || S.playerName.trim().length < 2)){ UI.modal = {title:'Choose a leaderboard name', body:'Enter at least two characters on the daily setup page.', opts:[{label:'OK', fn:() => {}}]}; return; } if(S.daily){ P.leaderboardName = S.playerName.trim(); saveProfile(); } const cfg = {seed: S.seed.trim(), mod: S.mod, quick: S.daily ? false : S.quick, daily: S.daily, day: S.daily ? S.day : null, playerName:S.playerName, heroes: S.heroes.slice(0, S.n)}; if(!P.introSeen){ UI.pending = cfg; UI.intro = 0; UI.screen = 'intro'; return; } return startConfiguredRun(cfg); },
  inext(){ if(UI.intro + 1 < INTRO.length) UI.intro++; else ACT.iskip(); },
  iskip(){ P.introSeen = 1; saveProfile(); return startConfiguredRun(UI.pending); },
  retryDaily(){ try { const result = JSON.parse(localStorage.getItem('rw_daily_pending') || 'null'); if(result) queueDailySync(result, true); } catch(e){} },
  tile(v){ tryMove(G.map[+v]); return 1; },
  hit(v){ const h = cur(); const m = findMon(+v); if(!m || h.acted || h.down || !fightTargets(h).includes(m)) return; doFight(h, m); return 1; },
  fight(){ const h = cur(); const l = fightTargets(h); if(!l.length || h.acted) return; if(l.length === 1){ doFight(h, l[0]); return 1; } UI.modal = {title: 'Attack whom?', opts: l.map(m => ({label: tgtLabel(m, h), hint: `number ${m.n}${m.guard ? '+2' : ''}${weakOf(m) ? ', weak to ' + weakOf(m) : ''}`, fn: () => doFight(h, m)})).concat([{label: 'Cancel', fn: () => {}}])}; },
  skill(v){ const h = cur(); if(skillState(h, v)) return; chooseSkill(h, v); return UI.modal ? 0 : 1; },
  cap(){ useCap(cur()); return 1; },
  interact(){ const h = cur(), ii = interactInfo(h); if(!ii || ii.dis) return; if(h.acted && !ii.free) return; const rr = ii.fn(); if(!ii.free && rr !== false) h.acted = true; if(G.screen === 'map' && !G.enc && !G.over) after(); return 1; },
  disarm(){ const h = cur(), l = disarmTargets(h); if(l.length === 1){ disarm(h, l[0]); return 1; } UI.modal = {title: 'Disarm which trap?', opts: l.map(t => ({label: `Tile ${String.fromCharCode(65 + t.x)}${t.y + 1}`, fn: () => disarm(h, t)})).concat([{label: 'Cancel', fn: () => {}}])}; },
  items(){ const h = cur(); UI.modal = {title: `${h.name}'s pack`, opts: [...new Set(h.pack)].map(k => ({label: CONSUMABLES[k].name, hint: CONSUMABLES[k].desc, fn: () => useItem(h, k)})).concat([{label: 'Cancel', fn: () => {}}])}; },
  breath(){ breath(cur()); return 1; },
  help(){ const h = cur(), l = helpTargets(h); if(l.length === 1){ helpUp(h, l[0]); return 1; } UI.modal = {title: 'Help whom?', opts: l.map(a => ({label: a.name, fn: () => helpUp(h, a)})).concat([{label: 'Cancel', fn: () => {}}])}; },
  arena(v){ const h = cur(), a = arenaActs(h)[+v]; if(a) doArena(h, a); return 1; },
  dpick(v){ const [i, d] = v.split(':'); const h = cur(); UI.duel[h.id] = UI.duel[h.id] || []; UI.duel[h.id][+i] = d; },
  dstrike(){ duelStrike(cur()); return 1; },
  equip(v){ const h = cur(); equipItem(h, +v); save(); },
  cequip(v){ const [i, hid] = v.split(':').map(Number); equipItem(G.heroes[hid], i); save(); },
  unequip(v){ const [hid, s] = v.split(':'); const h = G.heroes[+hid]; const it = item(h.gear[s]); if(it.cursed) return; G.stash.push(h.gear[s]); h.gear[s] = null; h.hp = Math.min(h.hp, maxHp(h)); save(); },
  end(){ endTurn(); return 1; },
  mopt(v){ const m = UI.modal; UI.modal = null; const o = m.opts[+v]; if(o && !o.dis && o.fn) o.fn(); if(G && G.screen === 'map' && !G.over && m.after !== false && (cur() && cur().acted)) { after(); return 1; } if(G) save(); },
  evopt(v){ chooseEvent(+v); return 1; },
  level(v){ levelUp(G.heroes[+v]); },
  cure(v){ const [hid, i] = v.split(':').map(Number); const h = G.heroes[hid], m = h.mishaps[i], M = MISHAPS[m.id]; if(M.k === 'curse'){ if(h.xp - LV[h.lvl] < 2) return; h.xp -= 2; } else { if(G.gold < 1) return; G.gold--; } h.mishaps.splice(i, 1); h.hp = Math.min(maxHp(h), h.hp + (m.id === 'ribs' ? 1 : 0)); log(`${h.name} is cured of ${M.name}.`, 'good'); save(); },
  buy(v){ const [hid, k] = v.split(':'); const h = G.heroes[+hid]; if(G.camp.bought[h.id] || G.gold < price() || h.pack.length >= 3) return; G.gold -= price(); G.camp.bought[h.id] = 1; h.pack.push(k); save(); },
  craft(){ const c = G.stash.map((s, i) => [s, i]).filter(x => item(x[0]).r === 'C').slice(0, 2); if(c.length < 2) return; const tag = item(c[0][0]).tag; G.stash = G.stash.filter((s, i) => i !== c[0][1] && i !== c[1][1]); const r = randItem('R', tag ? [tag] : null); G.stash.push(r); log(`Crafted ${item(r).name}.`, 'loot'); save(); },
  draft(v){ const d = G.camp.draft[+v]; G.camp.drafted = true; if(d.k === 'gear') giveItem(d.id); else if(d.k === 'cons'){ giveCons(G.heroes[0], d.id); giveCons(G.heroes[0], d.id); } else { UI.modal = {title: `Who carries ${RELICS[d.id].name}?`, body: esc(RELICS[d.id].desc), opts: G.heroes.map(h => ({label: h.name, fn: () => { giveRelic(h, d.id); save(); }}))}; } save(); },
  leave(){ leaveCamp(); },
  retire(){ if(!G.daily || G.over) return; UI.modal = {title: 'Bank this daily score?', body: `<p>Your run ends with <b>${G.stats.floorsCleared} floors cleared</b>.</p>`, opts: [{label: 'Keep descending', fn: () => {}}, {label: 'Bank score', fn: () => { G.over = true; G.retired = true; finishRun('Run Banked', `${G.heroes[0].name} returns after clearing ${G.stats.floorsCleared} floors.`); }}]}; },
  follow(v){ G.gate.asked = +v; if(+v) G.flags.follow = 1; else G.flags.refused = 1; save(); },
  raid(){ startRaid(G.gate.chosen); return 1; },
  again(){ const S = UI.setup || (newSetup(), UI.setup); S.seed = ''; G = null; UI.screen = 'setup'; },
  sameseed(){ const S = UI.setup || (newSetup(), UI.setup); S.seed = G.seed; G = null; UI.screen = 'setup'; }
};
function equipItem(h, i){
  const id = G.stash[i]; if(!id) return; const it = item(id);
  const old = h.gear[it.s];
  if(old && item(old).cursed){ log(`${h.name}'s ${item(old).name} is cursed and will not come off.`, 'warn'); return; }
  if(it.s === 'W' && hasM(h,'cursedgear') && old){ log(`${h.name}'s weapon is locked by a curse.`, 'warn'); return; }
  G.stash.splice(i, 1); if(old) G.stash.push(old);
  h.gear[it.s] = id; h.hp = Math.min(h.hp, maxHp(h));
  if(id === 'yetihide') h.hp = Math.min(maxHp(h), h.hp + 1);
  log(`${h.name} equips ${it.name}${it.cursed ? '. It bites into their hand. Cursed!' : '.'}`, it.cursed ? 'bad' : '');
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-a]'); if(!b || b.disabled) return;
  const f = ACT[b.dataset.a]; if(!f) return;
  try { AC && AC.state === 'suspended' && AC.resume(); } catch(e){}
  const handled = f(b.dataset.v, b);
  if(!handled) render();
});
document.addEventListener('input', ev => {
  const el = ev.target; if(!el.dataset.in) return;
  if(el.dataset.in === 'restoreKey'){ UI.restoreKey = el.value; return; }
  if(!UI.setup) return;
  if(el.dataset.in === 'name') UI.setup.heroes[+el.dataset.i].name = el.value;
  if(el.dataset.in === 'seed') UI.setup.seed = el.value.toUpperCase();
  if(el.dataset.in === 'leaderboardName') UI.setup.playerName = el.value;
});
document.addEventListener('keydown', ev => {
  if(ev.target.tagName === 'INPUT') return;
  if(ev.key === 'Escape' && UI.modal && UI.modal.opts.some(o => /Cancel|OK|Got it|Resume|Not yet/.test(o.label))){ UI.modal = null; render(); return; }
  if(!G || G.screen !== 'map' || UI.modal || G.ev || G.over) return;
  const h = cur(); if(!h) return;
  const dirs = {ArrowUp: [0,-1], ArrowDown: [0,1], ArrowLeft: [-1,0], ArrowRight: [1,0]};
  if(dirs[ev.key] && !G.enc){ ev.preventDefault(); const t = tileAt(h.x + dirs[ev.key][0], h.y + dirs[ev.key][1]); if(t) tryMove(t); return; }
  if(ev.key === 'e' || ev.key === 'E'){ endTurn(); return; }
  if(ev.key === 'f' || ev.key === 'F'){ if(!ACT.fight()) render(); }
});
render();
