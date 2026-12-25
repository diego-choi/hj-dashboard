'use strict';
const test = require('node:test'), assert = require('node:assert');
const G = require('../server/game.js'), L = require('../public/logic.js'), Dex = require('../public/dex.js');
const MON = new Date(2026, 11, 28, 8, 9), day = (n) => new Date(2026, 11, 28 + n, 8, 0);
const run = (s, a, now = MON, parent = true, rand) => G.apply(s, a, { now, parent, rand });
const checkAll = (s, now = MON, at = now) => L.tasksFor(s, now).reduce((x, t) => run(x, { type: 'check', date: L.dateKey(now), id: t.id, on: true }, at), s);
const everyDay = () => { let s = G.create(); s.tasks.forEach((t) => { t.days = [0, 1, 2, 3, 4, 5, 6]; }); return s; };

test('도감은 1,025종과 특별한 모습 268개', () => {
  assert.equal(Dex.all.length, 1025); assert.ok(Dex.all.every((p, i) => p.id === i + 1)); assert.equal(Dex.forms.length, 268);
  assert.equal(Dex.regions.reduce((n, r) => n + r.list.length, 0), 1025);
  assert.ok([...Dex.all, ...Dex.forms].every((p) => p.name && (p.kind ? Dex.get(p.base) : !p.from || Dex.get(p.from))));
  // 관동은 예전 도감과 같아야 이미 모은 기록과 값이 이어진다.
  assert.equal(Dex.base(0, 1).length + Dex.base(1, 1).length + Dex.base(2, 1).length, 79);
  assert.deepEqual(Dex.base(2, 1), [144, 145, 146, 150, 151]); assert.equal(Dex.base(1, 1).length, 27); assert.equal(Dex.get(25).from, 0);
  for (const r of Dex.regions) for (const rank of [0, 1, 2]) assert.ok(Dex.base(rank, r.id).length > 3, r.name + rank);
  assert.equal(Dex.evolutions({ 133: 1 }).length, 8); assert.deepEqual(Dex.evolutions({ 172: 1 }), [{ from: 172, to: 25 }]);
});
test('모두 체크해야 확인 대기가 되고, 풀면 취소된다', () => {
  let s = checkAll(G.create());
  assert.deepEqual(G.view(s, MON).pending, ['2026-12-28']); assert.equal(s.exp, 100);
  s = run(s, { type: 'check', date: '2026-12-28', id: 't1', on: false });
  assert.deepEqual(G.view(s, MON).pending, []);
  assert.throws(() => run(s, { type: 'confirm', date: '2026-12-28' }), /준비/);
});
test('아이는 확인할 수 없고, 확인은 하루 한 번만 EXP를 준다', () => {
  let s = checkAll(G.create());
  assert.throws(() => run(s, { type: 'confirm', date: '2026-12-28' }, MON, false), (e) => e.status === 403);
  s = run(s, { type: 'confirm', date: '2026-12-28' });
  assert.equal(s.exp, 200);
  assert.throws(() => run(s, { type: 'confirm', date: '2026-12-28' }));
  s = run(s, { type: 'check', date: '2026-12-28', id: 't1', on: false }); s = checkAll(s);
  assert.equal(G.view(s, MON).pending.length, 0); assert.equal(s.exp, 200);
});
test('밀린 날은 나중에 확인하고, 깜빡한 날은 완료로 바꾼다', () => {
  let s = checkAll(G.create());
  s = run(s, { type: 'confirm', date: '2026-12-28' }, day(20));
  s = run(s, { type: 'grant', date: '2026-12-29' }, day(3));
  assert.equal(s.exp, 300);
  assert.throws(() => run(s, { type: 'grant', date: '2026-12-29' }, day(3)));
  assert.throws(() => run(s, { type: 'grant', date: '2027-01-02' }, day(6)), /없던/);
  assert.throws(() => run(s, { type: 'grant', date: '2027-01-05' }, day(3)));
});
test('자정을 넘겨 도착한 체크는 전날 기록으로 들어간다', () => {
  const s = checkAll(G.create(), MON, day(1));
  assert.deepEqual(G.view(s, day(1)).pending, ['2026-12-28']);
});
test('오래되거나 없는 할 일의 체크는 조용히 무시한다', () => {
  const s = G.create();
  for (const a of [{ date: '2026-12-01', id: 't1' }, { date: '2026-12-29', id: 't1' }, { date: '2026-12-28', id: 'zz' }, { date: 'x', id: 't1' }]) assert.deepEqual(run(s, { type: 'check', on: true, ...a }).checks, {});
});
const rich = (id, exp) => { const s = run(G.create(), { type: 'starter', id }); s.exp = exp; return s; };
test('볼을 사면 후보 셋이 정해지고 한 볼로 한 마리만 얻는다', () => {
  assert.throws(() => run(G.create(), { type: 'buy', ball: 'normal' }), /파트너/);
  let s = rich(25, 250); assert.throws(() => run(s, { type: 'starter', id: 4 }));
  for (const ball of ['master', 'x', 'constructor', undefined]) assert.throws(() => run(s, { type: 'buy', ball }));
  s = run(s, { type: 'buy', ball: 'super' }, MON, false); assert.equal(s.exp, 50);
  const offer = s.balls[0].offer; assert.equal(new Set(offer).size, 3); assert.ok(offer.every((id) => Dex.base(1).includes(id)));
  s.exp = 900; assert.throws(() => run(s, { type: 'buy', ball: 'normal' }), (e) => e.status === 409);
  assert.deepEqual(run(s, { type: 'meet' }).balls[0].offer, offer);
  assert.throws(() => run(s, { type: 'pick', id: 150 }));
  s = run(s, { type: 'pick', id: offer[0] }); assert.equal(s.grow[offer[0]], 0); assert.equal(Object.keys(s.owned).length, 2);
  assert.throws(() => run(s, { type: 'pick', id: offer[1] }));
  // 다 만난 무리의 볼은 EXP를 받기 전에 막는다.
  for (const id of Dex.base(2)) { s.owned[id] = 'x'; s.grow[id] = 0; }
  assert.equal(G.view(s, MON).stock.master, 0); assert.throws(() => run(s, { type: 'buy', ball: 'master' }), /모두 만났/);
});
test('파트너에게 EXP를 주면 자라고, Lv. 15와 Lv. 30에 진화한다', () => {
  let s = rich(4, 1200); const feed = (x, amount, had = x.exp) => run(x, { type: 'feed', amount, had }, MON, false);
  for (const bad of [0, -10, 5, 1.5, '10', 1210]) assert.throws(() => feed(s, bad));
  assert.equal(L.levelOf(s.grow[4]), 5); s = feed(s, 90); assert.throws(() => run(s, { type: 'evolve', to: 5 }), /자라야/);
  assert.throws(() => feed(s, 10, 1200), (e) => e.status === 409); // 두 번 눌러 온 요청
  s = feed(s, 10); assert.equal(L.levelOf(s.grow[4]), 15); assert.throws(() => run(s, { type: 'evolve', to: 6 }));
  s = run(s, { type: 'evolve', to: 5 }, MON, false); assert.equal(s.partner, 5); assert.ok(s.owned[4]); assert.deepEqual(s.grow, { 4: 0, 5: 100 });
  s = feed(s, 150); assert.equal(L.levelOf(s.grow[5]), 30); s = run(s, { type: 'evolve', to: 6 }); assert.throws(() => run(s, { type: 'evolve', to: 5 }));
  s = feed(s, 700); assert.equal(L.levelOf(s.grow[6]), 100); assert.equal(s.exp, 250); assert.throws(() => feed(s, 10), /더 자랄/);
});
test('이브이는 다시 키워 세 갈래로 모두 진화한다', () => {
  let s = rich(1, 300); s.owned[133] = 'x'; s.grow[133] = 0;
  for (const to of [134, 135, 136]) { s = run(run(s, { type: 'partner', id: 133 }), { type: 'feed', amount: 100, had: s.exp }); s = run(s, { type: 'evolve', to }); }
  assert.equal(s.exp, 0); assert.equal(Object.keys(s.owned).length, 5);
});
test('관동 도감은 어떻게 써도 170일 안팎에 완성되고, 날마다 할 일이 있다', () => {
  for (const mode of ['meet', 'evolve', 'mix']) for (const id of Dex.STARTERS) {
    let s = run(everyDay(), { type: 'starter', id }), n = 0;
    const spend = (now) => {
      for (;;) {
        const v = G.view(s, now), evo = Dex.evolutions(s.owned).filter((e) => e.to <= 151), ball = ['normal', 'super', 'master'].find((b) => v.stock[b]);
        if (!evo.length && !ball) return;
        const grow = evo.length && (!ball || mode === 'evolve' || (mode === 'mix' && n % 2));
        if (grow) {
          const e = evo.find((x) => x.from === s.partner) || evo[0]; if (s.partner !== e.from) s = run(s, { type: 'partner', id: e.from }, now);
          const amount = Math.min(s.exp, Dex.evolveExp(e.from) - s.grow[e.from]); if (amount > 0) s = run(s, { type: 'feed', amount, had: s.exp }, now);
          if (s.grow[e.from] < Dex.evolveExp(e.from)) return; s = run(s, { type: 'evolve', to: e.to }, now);
        } else {
          if (s.exp < L.GAME.PRICE[ball]) return;
          s = run(s, { type: 'buy', ball }, now); s = run(s, { type: 'pick', id: s.balls[0].offer[0] }, now);
        }
      }
    };
    spend(day(0));
    while (Object.keys(s.owned).length < 151) { const now = day(n++); assert.ok(n <= 175, '너무 오래 걸림'); s = run(checkAll(s, now), { type: 'confirm', date: L.dateKey(now) }, now); assert.ok(s.exp >= 100); spend(now); }
    assert.ok(n >= 165, n + '일은 너무 짧음');
    assert.equal(L.earned(n) + 100, (id === 25 ? 46 * 100 + 27 * 200 : 47 * 100 + 26 * 200) + 5 * 500 + 56 * 100 + 16 * 150 + s.exp);
  }
});
test('할 일 입력을 검사하고 오늘 상태를 다시 계산한다', () => {
  let s = checkAll(G.create()); const ok = { title: ' 물통 ', emoji: '💧', daily: false, days: [1, 1, 9], date: null };
  s = run(s, { type: 'saveTask', task: ok });
  assert.deepEqual(s.tasks[4], { id: 'n1', title: '물통', emoji: '💧', daily: false, days: [1], date: null });
  assert.equal(G.view(s, MON).pending.length, 0);
  assert.equal(G.view(run(s, { type: 'deleteTask', id: 'n1' }), MON).pending.length, 1);
  for (const bad of [{ title: '' }, { title: 'a'.repeat(15) }, { days: [] }, { date: '2026-12-27' }, { date: '2026-02-31' }, { emoji: '' }]) assert.throws(() => run(s, { type: 'saveTask', task: { ...ok, ...bad } }));
  for (const type of ['', 'constructor', '__proto__', 'toString']) assert.throws(() => run(s, { type }), /알 수 없는/);
  assert.throws(() => run(run(s, { type: 'starter', id: 1 }), { type: 'partner', id: 'constructor' }));
});
test('앱을 쓰기 전 날짜에는 EXP를 줄 수 없다', () => {
  const s = run(G.create(), { type: 'starter', id: 1 });
  assert.deepEqual(G.view(s, MON).recent.map((r) => r.date), ['2026-12-28']);
  assert.deepEqual(G.view(G.create(), MON).recent.map((r) => r.date), ['2026-12-28']);
  assert.throws(() => run(s, { type: 'grant', date: '2026-12-25' }), (e) => e.status === 409);
});
test('알림은 날짜별로 세 개까지, 지난 것은 지워진다', () => {
  const old = G.create(); assert.deepEqual(G.view(old, MON).notes, []);
  const add = (s, text, date = '2026-12-28', now = MON, parent = true) => run(s, { type: 'addNote', text, date }, now, parent);
  assert.throws(() => add(old, 'a', '2026-12-28', MON, false), (e) => e.status === 403);
  for (const bad of [['  '], ['a'.repeat(61)], [3], ['a', '2026-12-27'], ['a', 'x']]) assert.throws(() => add(old, ...bad));
  let s = add(add(add(old, ' 오늘은\n 4교시 '), 'b'), 'c');
  assert.equal(s.notes[0].text, '오늘은 4교시');
  assert.throws(() => add(s, 'd'), /3개/);
  s = add(s, '내일', '2026-12-29');
  s = run(s, { type: 'deleteNote', id: s.notes[1].id }); assert.deepEqual(s.notes.map((n) => n.text), ['오늘은 4교시', 'c', '내일']);
  assert.deepEqual(add(s, '새 알림', '2026-12-29', day(1)).notes.map((n) => n.text), ['내일', '새 알림']);
});
test('동네 위치는 우리나라 안에서 약 1km 단위로만 저장한다', () => {
  const set = (spot) => run(G.create(), { type: 'settings', value: { depart: '08:20', place: '학교', spot } }).settings.spot;
  assert.deepEqual(set({ name: '우리 동네', lat: 37.123456, lon: 127.98765 }), { name: '우리 동네', lat: 37.12, lon: 127.99 });
  assert.equal(set(null), null); assert.equal(set(undefined), null);
  for (const bad of [{ name: 'a', lat: 51, lon: 0 }, { name: '', lat: 37, lon: 127 }, { name: 'a', lat: '37', lon: 127 }, { name: 'a' }, 'x']) assert.throws(() => set(bad));
});
test('5일째마다 보너스 EXP를 준다', () => {
  let s = everyDay(); const seen = [];
  for (let n = 0; n < 10; n++) { const now = day(n); s = run(checkAll(s, now), { type: 'confirm', date: L.dateKey(now) }, now); seen.push(s.exp - 100); assert.equal(s.exp - 100, L.earned(n + 1)); }
  assert.deepEqual(seen.slice(3, 6), [400, 600, 700]); assert.equal(seen[9], 1200);
});
test('볼을 바로 주던 때의 기록을 이어 쓴다', () => {
  const old = G.create(); delete old.exp; delete old.grow;
  Object.assign(old, { owned: { 25: '2026-12-25', 26: '2026-12-25' }, partner: 26, days: { '2026-12-25': 'confirmed' } });
  let v = G.view(old, MON); assert.equal(v.exp, 100); assert.deepEqual(v.grow, { 25: 0, 26: 100 }); assert.ok(G.isState(old)); assert.equal(old.grow, undefined);
  // 쓰지 않은 볼과 고르던 후보도 그대로 쓴다.
  old.bond = { 26: 3, 25: 2 }; old.balls = [{ type: 'normal', date: 'x', offer: [10, 13, 16] }, { type: 'master', date: 'x' }];
  let s = run(old, { type: 'pick', id: 13 }); assert.equal(s.bond, undefined); assert.deepEqual(s.grow, { 13: 0, 25: 20, 26: 100 }); assert.equal(s.exp, 100);
  s = run(s, { type: 'meet' }); assert.ok(s.balls[0].offer.every((id) => Dex.base(2).includes(id)));
  assert.ok(G.isState(s)); for (const bad of [{ exp: -1 }, { exp: 'a' }, { grow: null }, { grow: {} }]) assert.equal(G.isState({ ...s, ...bad }), false);
});
test('쉬는 날에는 할 일이 없고, 다시 켜면 체크가 돌아온다', () => {
  const off = (s, from, to = from, reason = '', now = MON, parent = true) => run(s, { type: 'addOff', from, to, reason }, now, parent);
  let s = checkAll(everyDay());
  assert.throws(() => off(s, '2026-12-28', '2026-12-28', '', MON, false), (e) => e.status === 403);
  for (const bad of [['2026-12-27'], ['2026-12-29', '2026-12-28'], ['x'], ['2026-12-28', '2027-04-07'], ['2026-12-28', '2026-12-28', 'a'.repeat(11)]]) assert.throws(() => off(s, ...bad));
  off(s, '2026-12-28', '2027-04-06'); // 딱 100일
  s = off(s, '2026-12-28', '2026-12-30', ' 겨울  방학 ');
  assert.equal(s.offs[0].reason, '겨울 방학'); assert.deepEqual(L.tasksFor(s, day(2)), []); assert.equal(L.tasksFor(s, day(3)).length, 4);
  assert.deepEqual(G.view(s, MON).pending, []); assert.throws(() => run(s, { type: 'grant', date: '2026-12-28' }), /할 일이 없던/);
  assert.throws(() => off(s, '2026-12-30', '2027-01-02'), (e) => e.status === 409);
  const on = run(s, { type: 'deleteOff', id: s.offs[0].id });
  assert.deepEqual(on.offs, []); assert.deepEqual(G.view(on, MON).pending, ['2026-12-28']);
  // 기간 중간에 다시 켜면 지난 쉬는 날은 그대로 남는다.
  const mid = run(s, { type: 'deleteOff', id: s.offs[0].id }, day(1));
  assert.equal(mid.offs[0].to, '2026-12-28'); assert.deepEqual(G.view(mid, day(1)).recent.map((r) => r.date), ['2026-12-29']);
  // 확인받은 날은 쉬는 날로 바꿔도 그대로다.
  const done = off(run(checkAll(everyDay()), { type: 'confirm', date: '2026-12-28' }), '2026-12-28');
  assert.equal(G.view(done, MON).confirmed, 1); assert.equal(done.exp, 200);
  // 기능이 없던 때의 상태
  const old = G.create(); delete old.offs; assert.deepEqual(G.view(old, MON).offs, []);
});
test('일정은 매주 반복되고, 그날만 쉬거나 바꿀 수 있다', () => {
  const at = (s, n) => L.eventsFor(s, day(n)).map((e) => e.time + e.title + (e.off ? '(쉼)' : '') + (e.memo ? '/' + e.memo : ''));
  const save = (s, p, now = MON, parent = true) => run(s, { type: 'savePlan', plan: { title: '태권도', time: '14:00', memo: '도복', emoji: '🥋', days: [1, 3], ...p } }, now, parent);
  assert.deepEqual(L.eventsFor({}, MON), []);
  let s = G.create(); assert.throws(() => save(s, {}, MON, false), (e) => e.status === 403);
  for (const bad of [{ title: ' ' }, { title: 'a'.repeat(15) }, { time: '25:00' }, { time: 9 }, { memo: 'a'.repeat(21) }, { days: [] }, { emoji: '' }, { date: '2026-12-27' }]) assert.throws(() => save(s, bad));
  s = save(s, {}); s = save(s, { title: '학교', time: '09:00', memo: '', days: [1, 2, 3, 4, 5], school: true }); s = save(s, { title: '치과', time: '16:30', memo: '엄마랑', date: '2026-12-28' });
  assert.deepEqual(at(s, 0), ['09:00학교', '14:00태권도/도복', '16:30치과/엄마랑']); assert.deepEqual(at(s, 7), ['09:00학교', '14:00태권도/도복']);
  const [tkd, school, dentist] = s.plans.map((p) => p.id), edit = (x, date, change, id = tkd, now = MON) => run(x, { type: 'editPlan', id, date, change }, now);
  // 휴원, 변경, 원래대로
  let e = edit(s, '2026-12-28', { off: true }); assert.deepEqual(at(e, 0)[1], '14:00태권도(쉼)/도복'); assert.equal(at(e, 2)[1], '14:00태권도/도복');
  e = edit(e, '2026-12-28', { title: '승급 심사', time: '08:30', memo: '' }); assert.equal(at(e, 0)[0], '08:30승급 심사');
  assert.deepEqual(edit(e, '2026-12-28', null).edits, {});
  for (const bad of [['2026-12-29', { off: true }], ['2026-12-21', { off: true }], ['2026-12-28', { title: '' }], ['2026-12-28', { off: true }, dentist], ['2026-12-28', { off: true }, 'x']]) assert.throws(() => edit(s, ...bad));
  // 끝나는 시각은 안 적어도 되고, 그날만 바꾸면 그날 적은 값만 쓴다.
  const ends = (x, n) => L.eventsFor(x, day(n)).filter((v) => v.title === '태권도').map((v) => v.time + '~' + v.end).join();
  for (const end of ['14:00', '13:00', '24:00', 5]) assert.throws(() => save(s, { end }));
  const t = save(s, { id: tkd, end: '15:30' }); assert.equal(ends(s, 0), '14:00~'); assert.equal(ends(t, 0), '14:00~15:30');
  const moved = edit(t, '2026-12-28', { title: '태권도', time: '16:00', end: '17:00' }); assert.equal(ends(moved, 0), '16:00~17:00'); assert.equal(ends(moved, 2), '14:00~15:30');
  assert.equal(ends(edit(t, '2026-12-28', { title: '태권도', time: '13:00' }), 0), '13:00~');
  // 가리키는 일정이 없어지면 기록도 없어진다.
  e = edit(edit(s, '2026-12-30', { off: true }), '2026-12-28', { off: true });
  assert.deepEqual(Object.keys(save(e, { id: tkd, days: [3] }).edits), ['2026-12-30']);
  assert.deepEqual(run(e, { type: 'deletePlan', id: tkd }).edits, {});
  // 하루가 지나면 지난 기록과 하루 일정을 지운다.
  const next = run(e, { type: 'check' }, day(1)); assert.deepEqual(Object.keys(next.edits), ['2026-12-30']); assert.equal(next.plans.length, 2);
  // 쉬는 날에는 학교 일정만 숨는다.
  assert.deepEqual(at(run(s, { type: 'addOff', from: '2026-12-28', to: '2026-12-28' }), 0), ['14:00태권도/도복', '16:30치과/엄마랑']);
  assert.equal(G.view(s, MON).plans.length, 3); assert.equal(school, 'p2');
});
test('등교 준비와 매일 할 일을 따로 끈다', () => {
  const ALL = [0, 1, 2, 3, 4, 5, 6], ids = (s, n, area) => L.tasksFor(s, day(n), area).map((t) => t.id).join();
  const off = (s, from, to, all) => run(s, { type: 'addOff', from, to, reason: '', all });
  let s = run(G.create(), { type: 'saveTask', task: { title: '책 읽기', emoji: '📚', days: ALL, daily: true } });
  s = run(s, { type: 'saveTask', task: { title: '숙제', emoji: '✏️', days: [1], daily: 'yes' } }); assert.equal(s.tasks[5].daily, false);
  s = run(s, { type: 'deleteTask', id: 'n2' });
  // 예전 할 일은 등교 준비로 본다. 주말에는 매일 할 일만 나온다.
  assert.equal(ids(s, 0), 't1,t2,t3,t4,n1'); assert.equal(ids(s, 0, 'school'), 't1,t2,t3,t4'); assert.equal(ids(s, 5), 'n1'); assert.equal(ids(s, 5, 'school'), '');
  // 등교 준비만 마치면 확인할 수 없고, 모두 마치면 하루 한 번 100 EXP
  let x = ['t1', 't2', 't3', 't4'].reduce((a, id) => run(a, { type: 'check', date: '2026-12-28', id, on: true }), s);
  assert.deepEqual(G.view(x, MON).pending, []);
  x = run(x, { type: 'check', date: '2026-12-28', id: 'n1', on: true }); assert.deepEqual(G.view(x, MON).pending, ['2026-12-28']);
  x = run(x, { type: 'confirm', date: '2026-12-28' }); assert.equal(x.exp, 200);
  // 방학에는 매일 할 일만으로 100 EXP. 그 안의 하루는 모두 끌 수 있다.
  let v = off(s, '2026-12-28', '2027-01-20', false); assert.equal(ids(v, 0), 'n1');
  assert.throws(() => off(v, '2027-01-02', '2027-01-02', false), (e) => e.status === 409);
  const sick = off(v, '2026-12-29', '2026-12-29', true); assert.equal(ids(sick, 1), ''); assert.equal(ids(sick, 2), 'n1'); assert.equal(L.offOn(sick, '2026-12-29').all, true);
  assert.throws(() => off(sick, '2026-12-29', '2026-12-30', true), (e) => e.status === 409);
  assert.equal(ids(run(sick, { type: 'deleteOff', id: L.offOn(sick, '2026-12-29').id }), 1), 'n1');
  v = run(run(v, { type: 'check', date: '2026-12-28', id: 'n1', on: true }), { type: 'confirm', date: '2026-12-28' }); assert.equal(v.exp, 200);
  // 화면 유지는 등교 준비가 있는 날에만
  const at = new Date(2026, 11, 28, 8, 40), view = (y) => ({ ...y, checks: {} }); assert.equal(L.awakeTime(view(s), at), true); assert.equal(L.awakeTime(view(off(s, '2026-12-28', '2026-12-28', false)), at), false);
  // 순서는 같은 영역 안에서만 바뀐다.
  assert.equal(run(s, { type: 'moveTask', id: 't4', dir: 'down' }).tasks.map((t) => t.id).join(), 't1,t2,t3,t4,n1');
  assert.equal(run(s, { type: 'moveTask', id: 't4', dir: 'up' }).tasks.map((t) => t.id).join(), 't1,t2,t4,t3,n1'); run(s, { type: 'moveTask', id: 'zz', dir: 'up' });
});
test('도장은 확인한 날에만 찍히고, 오래된 도장과 쉬는 날도 달력에 남는다', () => {
  let s = checkAll(G.create()); assert.deepEqual(G.view(s, MON).stamps, []);
  s = run(s, { type: 'confirm', date: '2026-12-28' }); s = run(s, { type: 'addOff', from: '2026-12-29', to: '2026-12-29', reason: '체험' });
  s = run(s, { type: 'addNote', date: L.dateKey(day(90)), text: '봄' }, day(90));
  const v = G.view(s, day(90)); assert.deepEqual(v.stamps, ['2026-12-28']); assert.equal(v.since, '2026-12-28'); assert.equal(v.offs[0].reason, '체험');
  // 지난 쉬는 날은 20개 제한에 들어가지 않는다.
  for (let i = 0; i < 20; i++) s = run(s, { type: 'addOff', from: L.dateKey(day(100 + i)), to: L.dateKey(day(100 + i)) }, day(90));
  assert.throws(() => run(s, { type: 'addOff', from: L.dateKey(day(130)), to: L.dateKey(day(130)) }, day(90)), /20개/);
});
test('볼을 살 때 지방을 고르고, 가끔 특별한 모습이 섞인다', () => {
  const buy = (s, ball, region, rand = () => 0.5) => run(s, { type: 'buy', ball, region }, MON, false, rand), s = rich(4, 1000);
  for (const r of Dex.regions) assert.ok(buy(s, 'normal', r.id).balls[0].offer.every((id) => Dex.get(id).region === r.id && Dex.get(id).rank === 0));
  for (const bad of [0, 10, '1', null, 1.5]) assert.throws(() => buy(s, 'normal', bad), /지방/);
  // 5% 행운: 후보 하나만 특별한 모습이 된다.
  const luck = buy(s, 'super', 3, () => 0.01).balls[0].offer; assert.equal(luck.length, 3); assert.equal(luck.filter((id) => Dex.get(id).kind).length, 1);
  assert.ok(buy(s, 'super', 3, () => 0.05).balls[0].offer.every((id) => !Dex.get(id).kind));
  let n = 0, seed = 1; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) n += buy(s, 'normal', 1, rand).balls[0].offer.some((id) => Dex.get(id).kind); assert.ok(n > 60 && n < 140, n + '번');
});
test('하이퍼볼은 다른 모습, 메가볼은 가진 포켓몬의 메가진화만 준다', () => {
  let s = rich(4, 2000);
  assert.ok(run(s, { type: 'buy', ball: 'hyper' }).balls[0].offer.every((id) => ['region', 'form'].includes(Dex.get(id).kind)));
  assert.throws(() => run(s, { type: 'buy', ball: 'mega' }), (e) => e.status === 409 && /먼저 키워/.test(e.message));
  s.owned[6] = 'x'; s.grow[6] = 0; s = run(s, { type: 'buy', ball: 'mega' }); assert.equal(s.exp, 1200);
  assert.deepEqual(s.balls[0].offer.map((id) => Dex.get(id).name).sort(), ['거다이맥스 리자몽', '메가리자몽X', '메가리자몽Y']);
  s = run(s, { type: 'pick', id: 10034 }); s = run(s, { type: 'partner', id: 10034 }); s = run(s, { type: 'feed', amount: 100, had: 1200 });
  assert.equal(s.grow[10034], 100); assert.throws(() => run(s, { type: 'evolve', to: 5 })); assert.ok(G.isState(s));
});
test('모든 포켓몬과 특별한 모습을 끝까지 모을 수 있다', () => {
  const owned = { 1: 'x' }; let more = true;
  while (more) {
    more = false;
    for (const e of Dex.evolutions(owned)) { owned[e.to] = 'x'; more = true; }
    for (const ball of ['normal', 'super', 'master', 'hyper', 'mega']) for (const id of Dex.pool(owned, ball)) { owned[id] = 'x'; more = true; }
  }
  assert.equal(Object.keys(owned).length, 1293);
});
