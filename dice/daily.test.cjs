const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function game(){
  const html = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const storage = new Map();
  const context = vm.createContext({__HEADLESS:true, console, setTimeout, localStorage:{getItem:k => storage.get(k) || null, setItem:(k,v) => storage.set(k,v), removeItem:k => storage.delete(k)}});
  vm.runInContext(script, context);
  return code => vm.runInContext(code, context);
}

test('Dice daily seed reproduces the ring and keeps daily saves separate', () => {
  const run = game();
  const cfg = `{seed:'DAILY-2026-12-07',day:'2026-12-07',runId:'00000000-0000-0000-0000-000000000001'}`;
  run(`newRun('warrior',${cfg})`);
  const board = run('JSON.stringify(R.board)');
  const roll = run('rnd(6)');
  run(`newRun('warrior',${cfg})`);
  assert.equal(run('JSON.stringify(R.board)'), board);
  assert.equal(run('rnd(6)'), roll);
  run('saveRun()');
  assert.equal(run("!!localStorage.getItem('rwdice.daily.run.v1')"), true);
  assert.equal(run("!!localStorage.getItem('rwdice.run.v1')"), false);
  run("newRun('warrior'); saveRun()");
  assert.equal(run("!!localStorage.getItem('rwdice.daily.run.v1')"), true);
  assert.equal(run("!!localStorage.getItem('rwdice.run.v1')"), true);
});

test('Dice daily continues after the fifth boss', async () => {
  const run = game();
  run("newRun('warrior',{seed:'DAILY-2026-12-07',day:'2026-12-07',runId:'00000000-0000-0000-0000-000000000001'})");
  run('R.stage=5; R.floorsCleared=4; BOT=()=>0; queueDailySync=()=>{}');
  await run('stageClear()');
  assert.equal(run('R.stage'), 1);
  assert.equal(run('R.cycle'), 1);
  assert.equal(run('R.floorsCleared'), 5);
  assert.equal(run('R.over'), false);
});

test('starting a daily run renders an enabled Roll action', async () => {
  const run = game();
  run("UI.dailyIntent=true; UI.playerName='Tester'; dailyAccount=async name=>{UI.nameSent=name; return null}; dailyRequest=async()=>({mode:'dice',day:new Date().toISOString().slice(0,10),seed:'DAILY-TEST',runId:'00000000-0000-0000-0000-000000000001'}); render=()=>{if(UI.screen==='run'){UI.renderedBusy=busy; UI.rollControl=runHTML().includes('data-a=\"roll\"')}}");
  await run("ACT.start('warrior')");
  assert.equal(run('UI.screen'), 'run');
  assert.equal(run('UI.renderedBusy'), false);
  assert.equal(run('UI.rollControl'), true);
  assert.equal(run('UI.nameSent'), 'Tester');
});

test('Cleric daily start shows progress and enters a playable run', async () => {
  const run = game();
  run("M.cls.cleric=1; UI.screen='pick'; UI.dailyIntent=true; UI.playerName='Cleric QA'; M.seen=1; let release; dailyAccount=()=>new Promise(resolve=>{release=resolve}); dailyRequest=async()=>({mode:'dice',day:new Date().toISOString().slice(0,10),seed:'DAILY-TEST',runId:'00000000-0000-0000-0000-000000000001'})");
  const start = run("ACT.start('cleric')");
  assert.equal(run('UI.startingDaily'), true);
  assert.match(run('pickHTML()'), /Starting your daily run/);
  run('release(null)');
  await start;
  assert.equal(run('UI.screen'), 'run');
  assert.equal(run('R.cls'), 'cleric');
  assert.match(run('runHTML()'), /data-a="roll"/);
});

test('daily start failure stays visible and can be retried', async () => {
  const run = game();
  run("M.cls.cleric=1; UI.screen='pick'; UI.dailyIntent=true; UI.playerName='Cleric QA'; dailyAccount=async()=>{throw Error('Connection failed')}");
  await run("ACT.start('cleric')");
  assert.equal(run('UI.startingDaily'), false);
  assert.match(run('pickHTML()'), /Daily run could not start: Connection failed/);
  assert.match(run('pickHTML()'), /data-a="start:cleric"/);
});

test('start menu name is saved and used for the warden and leaderboard', async () => {
  const run = game();
  assert.match(run('titleHTML()'), /id="warden-name"[^>]*data-in="playerName"/);
  run("UI.playerName='  Alice  '; M.seen=1; ACT.pick()");
  assert.equal(run('UI.screen'), 'pick');
  assert.doesNotMatch(run('pickHTML()'), /data-in="playerName"/);
  await run("ACT.start('warrior')");
  assert.equal(run('R.name'), 'Alice');
  assert.match(run('runHTML()'), /Alice · Warrior/);
  assert.equal(run("JSON.parse(localStorage.getItem('rwdice.meta.v1')).leaderboardName"), 'Alice');
  run("UI.screen='title'; UI.playerName='Bob'; ACT.daily()");
  assert.match(run('pickHTML()'), /Playing as <b>Bob<\/b>/);
});

test('Stop Auto stays available while rolling and in battle', () => {
  const run = game();
  const html = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
  assert.match(html, /<button id="auto-stop"[^>]*data-a="auto"[^>]*hidden>/);
  run("newRun('warrior'); UI.screen='run'; UI.auto=true; busy=true; UI.rolling=true");
  assert.equal(run('autoStopVisible()'), true);
  run("UI.rolling=false; B={foe:{boss:false,elite:false,hp:1,max:1,name:'Foe',icon:'👹'},st:stats(),msg:''}");
  assert.equal(run('autoStopVisible()'), true);
  run('B=null; busy=false');
  assert.doesNotMatch(run('centerHTML()'), /data-a="auto"/);
  run('ACT.auto()');
  assert.equal(run('UI.auto'), false);
  assert.equal(run('autoStopVisible()'), false);
  assert.match(run('centerHTML()'), /data-a="auto"/);
});

test('Fast Forward has a persistent Normal Speed control', () => {
  const run = game();
  const html = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
  assert.match(html, /<button id="speed-stop"[^>]*data-a="normalSpeed"[^>]*hidden>/);
  run("newRun('warrior'); UI.screen='run'; UI.speed=2");
  assert.equal(run('speedStopVisible()'), true);
  run('ACT.normalSpeed()');
  assert.equal(run('UI.speed'), 1);
  assert.equal(run('speedStopVisible()'), false);
});

test('battle uses the selected class sprite for every class', () => {
  const run = game();
  for(const cls of ['warrior','rogue','mage','ranger','cleric']){
    assert.equal(fs.existsSync(path.join(__dirname,'..','assets','battle',`${cls}.webp`)), true);
    run(`newRun('${cls}'); B={foe:{name:'Foe',icon:'👹',hp:10,max:10,shield:0},st:stats(),anim:'',poison:0,block:0,enraged:false,tide:false}`);
    assert.match(run('fightersHTML()'), new RegExp(`class="big hero-sprite sprite-${cls}"`));
  }
});

test('every stage enemy and boss has a battle sprite asset', () => {
  const run = game();
  run("newRun('warrior')");
  for(let stage=1; stage<=5; stage++){
    run(`R.stage=${stage}; R.lap=3`);
    for(let foe=0; foe<3; foe++){
      const slug = run(`mkFoe({type:'foe',foe:${foe}}).sprite`);
      assert.equal(fs.existsSync(path.join(__dirname,'..','assets','enemies',`${slug}.webp`)), true);
      run(`B={foe:mkFoe({type:'foe',foe:${foe}}),st:stats(),anim:'',poison:0,block:0,enraged:false,tide:false}`);
      assert.match(run('fightersHTML()'), new RegExp(`background-image:var\\(--enemy-${slug}\\)`));
      assert.match(run(`tileHTML({type:'foe',foe:${foe}},1,-1,[])`), /class="ti enemy-art"/);
    }
    const boss = run("mkFoe({type:'boss'}).sprite");
    assert.equal(fs.existsSync(path.join(__dirname,'..','assets','enemies',`${boss}.webp`)), true);
    run("B={foe:mkFoe({type:'boss'}),st:stats(),anim:'',poison:0,block:0,enraged:false,tide:false}");
    assert.match(run('fightersHTML()'), /class="big enemy-sprite  boss"/);
  }
});

test('Auto resolves choices and equips stronger gear', async () => {
  const run = game();
  run("newRun('warrior'); UI.screen='run'; UI.auto=true");
  const bossChoice = run("ask('Boss Gate','', [{label:'Fight'}])");
  assert.equal(run('UI.modal.title'), 'Boss Gate');
  await Promise.resolve();
  assert.equal(run('UI.modal.autoPick'), 0);
  assert.equal(await bossChoice, 0);
  assert.equal(run('UI.modal'), null);
  assert.equal(await run("ask('Chest','', [{label:'Equip',rec:true},{label:'Sell'}])"), 0);
  assert.equal(await run("ask('Chest','', [{label:'Equip'},{label:'Sell',rec:true}])"), 1);
  assert.equal(await run("ask('Event','', [{label:'Unavailable',dis:true},{label:'Available'}])"), 1);
  await run("offerGear({slot:'w',rar:0,name:'Test Sword',atk:20},'Chest')");
  assert.equal(run("R.gear.w.name"), 'Test Sword');
  await run("offerGear({slot:'w',rar:0,name:'Weak Sword',atk:1},'Chest')");
  assert.equal(run("R.gear.w.name"), 'Test Sword');
});

test('stopping Auto during a choice returns control to the player', async () => {
  const run = game();
  run("newRun('warrior'); UI.screen='run'; UI.auto=true; busy=true");
  const choice = run("ask('Event','', [{label:'First'},{label:'Second'}])");
  run('ACT.auto()');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(run('UI.modal.title'), 'Event');
  run("ACT.opt('1')");
  assert.equal(await choice, 1);
});

test('Auto completes shop and stage choices without waiting for input', async () => {
  const run = game();
  run("newRun('warrior'); UI.screen='run'; UI.auto=true; R.gold=1000");
  await run('shop()');
  assert.equal(run('UI.modal'), null);
  await run('stageClear()');
  assert.equal(run('R.stage'), 2);
  assert.equal(run('UI.modal'), null);
});
