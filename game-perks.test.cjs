const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function game(){
  const root = {innerHTML:'', style:{}, scrollHeight:0, scrollTop:0};
  const storage = new Map();
  const context = vm.createContext({
    console,
    document:{querySelector:selector => selector === '#app' ? root : null, addEventListener(){}},
    window:{scrollTo(){}},
    localStorage:{getItem:key => storage.get(key) || null, setItem:(key,value) => storage.set(key,value), removeItem:key => storage.delete(key)}
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,'data.js'),'utf8') + '\n' + fs.readFileSync(path.join(__dirname,'game.js'),'utf8'), context);
  const run = code => vm.runInContext(code, context);
  const hero = (race, cls) => {
    run(`newRun({seed:'PERK-CHECK',mod:'standard',quick:true,heroes:[{name:'Test',race:'${race}',gender:'male',cls:'${cls}',relic:'lantern'}]})`);
    return run('G.heroes[0]');
  };
  return {run, hero, root};
}

test('class perks affect their core actions', () => {
  const {run, hero, root} = game();
  hero('human','warrior');
  assert.match(root.innerHTML, /Class:<\/b> \+1 defense/);
  assert.equal(run('def(G.heroes[0])'), 1);
  run("G.enc={d:{}}; FX.shove(G.heroes[0],{guard:true})");
  assert.equal(run('G.heroes[0].t.shield'), 1);

  hero('human','ranger');
  run("G.map.find(t=>t.x===1&&t.y===0).rev=true; G.map.find(t=>t.x===1&&t.y===0).mons=[{x:1,y:0,hp:2,max:2,dead:false}]");
  assert.equal(run('fightTargets(G.heroes[0]).length'), 1);
  hero('human','warrior');
  run("G.map.find(t=>t.x===1&&t.y===0).rev=true; G.map.find(t=>t.x===1&&t.y===0).mons=[{x:1,y:0,hp:2,max:2,dead:false}]");
  assert.equal(run('fightTargets(G.heroes[0]).length'), 0);

  hero('human','mage');
  assert.equal(run("spellDmg(G.heroes[0],2,'Fire')"), 3);
  hero('human','rogue');
  assert.equal(run('baseDmg(G.heroes[0],{hp:2,max:2})'), 3);
  hero('human','cleric');
  assert.equal(run('G.heroes[0].hp=4; heal(G.heroes[0],1,{from:G.heroes[0]})'), 2);
});

test('race perks change exploration, survival and attack', () => {
  const {run, hero} = game();
  hero('dwarf','mage');
  assert.equal(run('def(G.heroes[0])'), 1);
  hero('elf','mage');
  assert.equal(run('maxHp(G.heroes[0])'), 7);
  assert.equal(run('G.map.filter(t=>t.rev).length'), 4);
  hero('orc','mage');
  assert.equal(run('maxHp(G.heroes[0])'), 9);
  assert.equal(run('G.heroes[0].hp=maxHp(G.heroes[0])-1; baseDmg(G.heroes[0],{hp:2,max:2})'), 3);
  hero('tiefling','mage');
  assert.equal(run('G.torch=0; atk(G.heroes[0])'), 3);
  hero('halfling','mage');
  let luckSeed = 0;
  for(;luckSeed<10000;luckSeed++){
    run(`G.rs=${luckSeed}`);
    if(run('d6()') === 1 && run('d6()') !== 1) break;
  }
  assert.ok(luckSeed < 10000);
  run(`G.rs=${luckSeed}`);
  assert.ok(run('roll(G.heroes[0]).n') > 1);
  assert.equal(run('G.heroes[0].f.halfling'), 1);
  hero('dragonborn','mage');
  assert.equal(run("G.biomes[0]='foundry'; G.heroes[0].hp=5; hazard(G.heroes[0]); G.heroes[0].hp"), 5);
  hero('human','mage');
  run("roll = (h,o) => ({n:3,tot:3+(o.bonus||0)}); searchTile(G.heroes[0],{searched:false})");
  assert.ok(run('G.gold') > 0);
  hero('goblin','mage');
  run("G.map[0].type='chest'; interactInfo(G.heroes[0]).fn()");
  assert.ok(run('G.gold') >= 3);
});
