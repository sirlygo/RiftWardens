import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker, {cleanName, dailyConfig, validDay} from './worker.js';

class D1TestDatabase {
  constructor(){
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(readFileSync(new URL('./migrations/0001_init.sql', import.meta.url), 'utf8'));
    this.sqlite.exec(readFileSync(new URL('./migrations/0002_replayable_daily.sql', import.meta.url), 'utf8'));
    this.sqlite.exec(readFileSync(new URL('./migrations/0003_dice_daily.sql', import.meta.url), 'utf8'));
  }
  prepare(sql){
    const database = this;
    return {bind(...values){
      const statement = database.sqlite.prepare(sql);
      return {
        first: async () => statement.get(...values) || null,
        all: async () => ({results: statement.all(...values)}),
        run: async () => statement.run(...values)
      };
    }};
  }
  async batch(statements){
    this.sqlite.exec('BEGIN');
    try {
      const results = [];
      for(const statement of statements) results.push(await statement.run());
      this.sqlite.exec('COMMIT');
      return results;
    } catch(error){ this.sqlite.exec('ROLLBACK'); throw error; }
  }
}

const origin = 'https://sirlygo.github.io';
const env = () => ({DB:new D1TestDatabase(), ALLOWED_ORIGIN:origin});
async function call(server, path, {method='GET', token, data} = {}){
  const headers = {Origin:origin};
  if(token) headers.Authorization = `Bearer ${token}`;
  if(data) headers['Content-Type'] = 'application/json';
  const response = await worker.fetch(new Request(`https://example.workers.dev${path}`, {method, headers, body:data ? JSON.stringify(data) : undefined}), server);
  return {status:response.status, body:await response.json()};
}

test('daily config is fixed and input names are bounded', () => {
  const day = new Date().toISOString().slice(0,10);
  assert.equal(dailyConfig(day).seed, `DAILY-${day}`);
  assert.equal(dailyConfig(day).mod, dailyConfig(day).mod);
  assert.deepEqual(dailyConfig(day).rewards, [100,60,30]);
  assert.equal(validDay('2026-02-30'), false);
  assert.equal(cleanName('  Dwarf   Queen '), 'Dwarf Queen');
  assert.equal(cleanName('<script>'), null);
});

test('replays keep each best score and podium awards are credited once', async () => {
  const server = env();
  const players = [];
  for(const name of ['Bram','Ilsa','Corvin']){
    const registered = await call(server, '/v1/player', {method:'POST', data:{name}});
    assert.equal(registered.status, 201);
    const token = registered.body.token;
    const start = await call(server, '/v1/runs/start', {method:'POST', token, data:{partySize:1}});
    assert.equal(start.status, 200);
    players.push({name,token,runId:start.body.runId});
  }
  const scores = [3,2,1];
  for(let i=0;i<players.length;i++){
    const player=players[i];
    for(let floor=1;floor<=scores[i];floor++){
      const result = await call(server, '/v1/runs/progress', {method:'POST', token:player.token, data:{runId:player.runId,partySize:1,floors:floor,rounds:floor*10,kills:floor*4}});
      assert.equal(result.status, 200);
    }
    const finish = await call(server, '/v1/runs/finish', {method:'POST', token:player.token, data:{runId:player.runId,partySize:1,floors:scores[i],rounds:scores[i]*10,kills:scores[i]*4}});
    assert.equal(finish.status, 200);
  }
  const today = new Date().toISOString().slice(0,10);
  const leaderboard = await call(server, `/v1/leaderboard?day=${today}&partySize=1`);
  assert.deepEqual(leaderboard.body.entries.map(row=>row.name), ['Bram','Ilsa','Corvin']);
  const replay = await call(server, '/v1/runs/start', {method:'POST',token:players[0].token,data:{partySize:1}});
  assert.equal(replay.status, 200);
  assert.notEqual(replay.body.runId, players[0].runId);
  assert.equal((await call(server, `/v1/me?partySize=1&runId=${players[0].runId}`, {token:players[0].token})).body.run.id, players[0].runId);
  assert.equal((await call(server, `/v1/me?partySize=1&runId=${replay.body.runId}`, {token:players[0].token})).body.run.id, replay.body.runId);
  assert.equal((await call(server, '/v1/runs/progress', {method:'POST',token:players[0].token,data:{runId:replay.body.runId,partySize:1,floors:1,rounds:12,kills:3}})).status, 200);
  assert.equal((await call(server, '/v1/runs/finish', {method:'POST',token:players[0].token,data:{runId:replay.body.runId,partySize:1,floors:1,rounds:12,kills:3}})).status, 200);
  const afterWeakReplay = await call(server, `/v1/leaderboard?day=${today}&partySize=1`);
  assert.deepEqual(afterWeakReplay.body.entries.map(row=>row.name), ['Bram','Ilsa','Corvin']);
  assert.equal(afterWeakReplay.body.entries[0].floors, 3);
  const improvement = await call(server, '/v1/runs/start', {method:'POST',token:players[0].token,data:{partySize:1}});
  assert.equal(improvement.status, 200);
  for(let floor=1;floor<=4;floor++) assert.equal((await call(server, '/v1/runs/progress', {method:'POST',token:players[0].token,data:{runId:improvement.body.runId,partySize:1,floors:floor,rounds:floor*8,kills:floor*4}})).status, 200);
  assert.equal((await call(server, '/v1/runs/finish', {method:'POST',token:players[0].token,data:{runId:improvement.body.runId,partySize:1,floors:4,rounds:32,kills:16}})).status, 200);
  const afterImprovement = await call(server, `/v1/leaderboard?day=${today}&partySize=1`);
  assert.deepEqual(afterImprovement.body.entries.map(row=>row.name), ['Bram','Ilsa','Corvin']);
  assert.equal(afterImprovement.body.entries[0].floors, 4);
  for(const partySize of [2,3,4]){
    const extra = await call(server, '/v1/runs/start', {method:'POST',token:players[0].token,data:{partySize}});
    assert.equal(extra.status, 200);
    assert.equal(extra.body.partySize, partySize);
    assert.equal((await call(server, '/v1/runs/progress', {method:'POST',token:players[0].token,data:{runId:extra.body.runId,partySize:1,floors:1,rounds:9,kills:4}})).status, 409);
    assert.equal((await call(server, '/v1/runs/progress', {method:'POST',token:players[0].token,data:{runId:extra.body.runId,partySize,floors:1,rounds:9,kills:4}})).status, 200);
    assert.equal((await call(server, '/v1/runs/finish', {method:'POST',token:players[0].token,data:{runId:extra.body.runId,partySize,floors:1,rounds:9,kills:4}})).status, 200);
    const board = await call(server, `/v1/leaderboard?day=${today}&partySize=${partySize}`);
    assert.deepEqual(board.body.entries.map(row=>row.name), ['Bram']);
  }
  const past = new Date(Date.now()-86400000).toISOString().slice(0,10);
  server.DB.sqlite.prepare('UPDATE daily_runs SET day = ?').run(past);
  const final = await call(server, `/v1/leaderboard?day=${past}&partySize=1`);
  assert.equal(final.body.final, true);
  for(const partySize of [2,3,4]) await call(server, `/v1/leaderboard?day=${past}&partySize=${partySize}`);
  const balances=[];
  for(const player of players) balances.push((await call(server,'/v1/me',{token:player.token})).body.player.seals);
  assert.deepEqual(balances,[400,60,30]);
});

test('Dice daily scores and awards stay separate from Hollow Deep', async () => {
  const server = env();
  const {body:player} = await call(server, '/v1/player', {method:'POST', data:{name:'Ring Warden'}});
  const hollow = await call(server, '/v1/runs/start', {method:'POST', token:player.token, data:{partySize:1}});
  const dice = await call(server, '/v1/runs/start', {method:'POST', token:player.token, data:{mode:'dice',partySize:1}});
  assert.equal(dice.body.mode, 'dice');
  assert.equal((await call(server, '/v1/runs/progress', {method:'POST', token:player.token, data:{mode:'dice',runId:dice.body.runId,partySize:1,floors:1,rounds:12,kills:4}})).status, 200);
  assert.equal((await call(server, '/v1/runs/progress', {method:'POST', token:player.token, data:{runId:dice.body.runId,partySize:1,floors:2,rounds:22,kills:8}})).status, 404);
  assert.equal((await call(server, '/v1/runs/progress', {method:'POST', token:player.token, data:{runId:hollow.body.runId,partySize:1,floors:1,rounds:10,kills:3}})).status, 200);
  const day = new Date().toISOString().slice(0,10);
  assert.equal((await call(server, `/v1/leaderboard?day=${day}&partySize=1&mode=dice`)).body.entries[0].rounds, 12);
  assert.equal((await call(server, `/v1/leaderboard?day=${day}&partySize=1`)).body.entries[0].rounds, 10);
  const past = new Date(Date.now()-86400000).toISOString().slice(0,10);
  server.DB.sqlite.prepare('UPDATE daily_dice_runs SET day = ?').run(past);
  server.DB.sqlite.prepare('UPDATE daily_runs SET day = ?').run(past);
  await call(server, `/v1/leaderboard?day=${past}&partySize=1&mode=dice`);
  await call(server, `/v1/leaderboard?day=${past}&partySize=1`);
  assert.equal((await call(server, '/v1/me', {token:player.token})).body.player.seals, 200);
});
