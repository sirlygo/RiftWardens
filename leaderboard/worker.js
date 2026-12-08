const REWARDS = [100, 60, 30];
const MODS = ['torchbearer', 'glass', 'pacifist', 'hoard', 'champnight', 'standard'];

export function hashSeed(s){
  let h = 1779033703 ^ s.length;
  for(let i = 0; i < s.length; i++){
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = h << 13 | h >>> 19;
  }
  return h >>> 0;
}

export function dailyConfig(day){
  return {day, seed: `DAILY-${day}`, mod: MODS[hashSeed(day) % MODS.length], rewards: REWARDS};
}

export function validDay(day){
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;
}

export function cleanName(value){
  if(typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length >= 2 && name.length <= 20 && !/[\u0000-\u001f\u007f<>]/.test(name) ? name : null;
}

const today = () => new Date().toISOString().slice(0, 10);
const yesterday = () => new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const tables = {hollow:{runs:'daily_runs', awards:'daily_awards'}, dice:{runs:'daily_dice_runs', awards:'daily_dice_awards'}};
const modeOf = value => value === undefined || value === null ? 'hollow' : Object.hasOwn(tables, value) ? value : null;
const rankSql = runs => `SELECT r.player_id, p.name, r.floors, r.rounds, r.kills, r.updated_at
  FROM (
    SELECT player_id, floors, rounds, kills, updated_at,
      ROW_NUMBER() OVER (PARTITION BY player_id
        ORDER BY floors DESC, rounds ASC, kills DESC, updated_at ASC, id ASC) AS best_rank
    FROM ${runs} WHERE day = ? AND party_size = ? AND floors > 0
  ) r JOIN players p ON p.id = r.player_id
  WHERE r.best_rank = 1
  ORDER BY r.floors DESC, r.rounds ASC, r.kills DESC, r.updated_at ASC, r.player_id ASC`;

function json(data, status = 200, origin = ''){
  const headers = {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'Origin'};
  if(origin) headers['Access-Control-Allow-Origin'] = origin;
  return new Response(JSON.stringify(data), {status, headers});
}

function error(message, status, origin){ return json({error: message}, status, origin); }

async function bodyOf(request){
  const raw = await request.text();
  if(raw.length > 4096) return null;
  try { const body = JSON.parse(raw); return body && typeof body === 'object' && !Array.isArray(body) ? body : null; }
  catch { return null; }
}

function tokenBytes(){
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function tokenHash(token){
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

async function playerOf(request, db){
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') || '');
  if(!match) return null;
  return db.prepare('SELECT id, name, seals FROM players WHERE token_hash = ?').bind(await tokenHash(match[1])).first();
}

async function finalizeDay(db, day){
  if(!validDay(day) || day >= today()) return;
  const statements = [];
  for(const {runs, awards} of Object.values(tables)) for(let partySize = 1; partySize <= 4; partySize++){
    const top = (await db.prepare(`${rankSql(runs)} LIMIT 3`).bind(day, partySize).all()).results;
    top.forEach((row, index) => {
      const place = index + 1, amount = REWARDS[index];
      statements.push(db.prepare(`INSERT OR IGNORE INTO ${awards} (day, party_size, player_id, place, seals, credited) VALUES (?, ?, ?, ?, ?, 0)`).bind(day, partySize, row.player_id, place, amount));
      statements.push(db.prepare(`UPDATE players SET seals = seals + (SELECT seals FROM ${awards} WHERE day = ? AND party_size = ? AND player_id = ?) WHERE id = ? AND EXISTS (SELECT 1 FROM ${awards} WHERE day = ? AND party_size = ? AND player_id = ? AND credited = 0)`).bind(day, partySize, row.player_id, row.player_id, day, partySize, row.player_id));
      statements.push(db.prepare(`UPDATE ${awards} SET credited = 1 WHERE day = ? AND party_size = ? AND player_id = ? AND credited = 0`).bind(day, partySize, row.player_id));
    });
  }
  if(statements.length) await db.batch(statements);
}

async function route(request, env, origin){
  const db = env.DB, url = new URL(request.url), path = url.pathname, method = request.method;
  if(path === '/v1/config' && method === 'GET') return json(dailyConfig(today()), 200, origin);

  if(path === '/v1/leaderboard' && method === 'GET'){
    const day = url.searchParams.get('day') || today();
    const partySize = Number(url.searchParams.get('partySize') || 1);
    const mode = modeOf(url.searchParams.get('mode'));
    if(!mode || !validDay(day) || day > today() || !Number.isInteger(partySize) || partySize < 1 || partySize > 4) return error('Invalid day, mode, or party size.', 400, origin);
    if(day < today()) await finalizeDay(db, day);
    const rows = (await db.prepare(`${rankSql(tables[mode].runs)} LIMIT 100`).bind(day, partySize).all()).results;
    return json({day, mode, partySize, final: day < today(), rewards: REWARDS, entries: rows.map((row, index) => ({rank:index + 1, name:row.name, floors:row.floors, rounds:row.rounds, kills:row.kills, playerId:row.player_id}))}, 200, origin);
  }

  if(path === '/v1/player' && method === 'POST'){
    const body = await bodyOf(request), name = cleanName(body?.name);
    if(!name) return error('Choose a name of 2 to 20 characters.', 400, origin);
    const id = crypto.randomUUID(), token = tokenBytes();
    await db.prepare('INSERT INTO players (id, token_hash, name, created_at) VALUES (?, ?, ?, ?)').bind(id, await tokenHash(token), name, Date.now()).run();
    return json({id, name, seals:0, token}, 201, origin);
  }

  const player = await playerOf(request, db);
  if(!player) return error('Warden key missing or invalid.', 401, origin);

  if(path === '/v1/player/name' && method === 'POST'){
    const body = await bodyOf(request), name = cleanName(body?.name);
    if(!name) return error('Choose a name of 2 to 20 characters.', 400, origin);
    await db.prepare('UPDATE players SET name = ? WHERE id = ?').bind(name, player.id).run();
    return json({id:player.id, name, seals:player.seals}, 200, origin);
  }

  if(path === '/v1/me' && method === 'GET'){
    const partySize = Number(url.searchParams.get('partySize') || 1);
    const mode = modeOf(url.searchParams.get('mode'));
    if(!mode || !Number.isInteger(partySize) || partySize < 1 || partySize > 4) return error('Invalid mode or party size.', 400, origin);
    const runId = url.searchParams.get('runId');
    if(runId && !/^[0-9a-f-]{36}$/.test(runId)) return error('Invalid run ID.', 400, origin);
    await finalizeDay(db, yesterday());
    const fresh = await db.prepare('SELECT id, name, seals FROM players WHERE id = ?').bind(player.id).first();
    const run = runId
      ? await db.prepare(`SELECT id, day, party_size, floors, status FROM ${tables[mode].runs} WHERE id = ? AND player_id = ? AND day = ? AND party_size = ?`).bind(runId, player.id, today(), partySize).first()
      : await db.prepare(`SELECT id, day, party_size, floors, status FROM ${tables[mode].runs} WHERE player_id = ? AND day = ? AND party_size = ? ORDER BY started_at DESC, id DESC LIMIT 1`).bind(player.id, today(), partySize).first();
    return json({player: fresh, run}, 200, origin);
  }

  if(path === '/v1/runs/start' && method === 'POST'){
    const body = await bodyOf(request), partySize = body?.partySize, mode = modeOf(body?.mode);
    if(!mode || !Number.isInteger(partySize) || partySize < 1 || partySize > 4) return error('Choose a valid mode and 1 to 4 heroes.', 400, origin);
    const day = today(), now = Date.now(), id = crypto.randomUUID();
    await db.prepare(`INSERT INTO ${tables[mode].runs} (id, player_id, day, party_size, started_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, player.id, day, partySize, now, now).run();
    return json({...dailyConfig(day), mode, partySize, runId:id}, 200, origin);
  }

  if((path === '/v1/runs/progress' || path === '/v1/runs/finish') && method === 'POST'){
    const body = await bodyOf(request);
    const mode = modeOf(body?.mode);
    const valid = body && mode && typeof body.runId === 'string' && /^[0-9a-f-]{36}$/.test(body.runId)
      && Number.isInteger(body.partySize) && body.partySize >= 1 && body.partySize <= 4
      && Number.isInteger(body.floors) && body.floors >= 0 && body.floors <= 999
      && Number.isInteger(body.rounds) && body.rounds >= 0 && body.rounds <= 1000000
      && Number.isInteger(body.kills) && body.kills >= 0 && body.kills <= 1000000;
    if(!valid) return error('Invalid run result.', 400, origin);
    const run = await db.prepare(`SELECT id, day, party_size, floors, rounds, kills, status FROM ${tables[mode].runs} WHERE id = ? AND player_id = ?`).bind(body.runId, player.id).first();
    if(!run) return error('Ranked run not found.', 404, origin);
    if(run.party_size !== body.partySize) return error('Wrong party-size bracket.', 409, origin);
    if(run.day !== today()) return error('This daily leaderboard has closed.', 409, origin);
    if(run.status === 'finished') return json({accepted:true, final:true, floors:run.floors}, 200, origin);
    if(body.floors < run.floors || body.floors > run.floors + 1 || body.rounds < run.rounds || body.kills < run.kills)
      return error('Run progress is out of order.', 409, origin);
    if(path === '/v1/runs/finish' && body.floors !== run.floors)
      return error('Sync the cleared floor before finishing.', 409, origin);
    const finished = path === '/v1/runs/finish', now = Date.now();
    await db.prepare(`UPDATE ${tables[mode].runs} SET floors = ?, rounds = ?, kills = ?, updated_at = ?, status = ?, finished_at = ? WHERE id = ? AND player_id = ? AND status = 'active' AND floors = ?`)
      .bind(body.floors, body.rounds, body.kills, now, finished ? 'finished' : 'active', finished ? now : null, run.id, player.id, run.floors).run();
    return json({accepted:true, final:finished, floors:body.floors}, 200, origin);
  }

  return error('Not found.', 404, origin);
}

export default {
  async fetch(request, env){
    const incoming = request.headers.get('Origin') || '';
    const origin = incoming === env.ALLOWED_ORIGIN ? incoming : '';
    if(incoming && !origin) return error('Origin not allowed.', 403, '');
    if(request.method === 'OPTIONS') return new Response(null, {status:204, headers:{'Access-Control-Allow-Origin':origin, 'Access-Control-Allow-Methods':'GET, POST, OPTIONS', 'Access-Control-Allow-Headers':'Authorization, Content-Type', 'Access-Control-Max-Age':'3600', 'Vary':'Origin'}});
    try { return await route(request, env, origin); }
    catch(error){ console.error(error); return json({error:'Leaderboard service unavailable.'}, 503, origin); }
  },
  async scheduled(controller, env){
    const day = new Date(controller.scheduledTime - 86400000).toISOString().slice(0, 10);
    await finalizeDay(env.DB, day);
  }
};
