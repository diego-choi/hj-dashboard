'use strict';
/* 놀이 규칙. 모든 상태 변경은 apply()를 거친다. 입출력이나 시계를 직접 쓰지 않는다. */
const L = require('../public/logic.js');
const Dex = require('../public/dex.js');

const KEEP_DAYS = 7;
const MAX_TASKS = 30;
const MAX_NOTES_A_DAY = 3;
const MAX_PLANS = 40, MAX_OFFS = 20, MAX_OFF_DAYS = 100;

class GameError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const fail = (message, status) => { throw new GameError(message, status); };

const create = () => Object.assign(L.defaults(), { rev: 1, checks: {}, days: {}, balls: [], owned: {}, partner: 0, exp: L.GAME.DAY, grow: {} });
const parseDay = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const isDay = (key) => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && L.dateKey(parseDay(key)) === key;
const inWindow = (key, now) => isDay(key) && key <= L.dateKey(now) && key >= L.dateKey(L.addDays(now, -KEEP_DAYS));
const confirmedCount = (s) => Object.values(s.days).filter((v) => v === 'confirmed').length;
const count = (v) => Number.isInteger(v) && v >= 0;

/* 예전에 저장한 상태에 새 항목을 채운다. */
function upgrade(s) {
  for (const key of ['notes', 'offs', 'plans']) s[key] = s[key] || [];
  s.edits = s.edits || {};
  if (!s.grow) {
    // 볼을 바로 주던 때의 상태: 시작 선물을 주고, 진화한 포켓몬은 그 모습에 맞는 레벨로 옮긴다.
    s.exp = L.GAME.DAY; s.grow = {};
    for (const id of Object.keys(s.owned)) s.grow[id] = Math.max(Dex.startExp(id), 10 * ((s.bond || {})[id] || 0));
  }
  delete s.bond;
  return s;
}

function recompute(s, key) {
  if (s.days[key] === 'confirmed') return;
  const list = L.tasksFor(s, parseDay(key));
  const checked = s.checks[key] || [];
  if (list.length && list.every((t) => checked.includes(t.id))) s.days[key] = 'pending';
  else delete s.days[key];
}

function confirmDay(s, key) {
  s.days[key] = 'confirmed';
  s.exp += L.GAME.DAY + (confirmedCount(s) % L.GAME.BONUS_EVERY ? 0 : L.GAME.BONUS);
}

// 아직 만나지 못한 포켓몬. rank: 0 보통, 1 희귀, 2 전설
const unmet = (s, rank) => Dex.base(rank).filter((id) => !s.owned[id]);
// 예전에 받아 둔 볼은 그 무리를 다 만났으면 다른 무리에서 나온다.
const meetPool = (s, type) => ({ master: [2, 1, 0], super: [1, 0, 2], normal: [0, 1, 2] })[type].map((rank) => unmet(s, rank)).find((ids) => ids.length) || [];
function pay(s, price) {
  if (s.exp < price) fail('EXP가 모자라요. 미션을 더 하고 모아요!', 409);
  s.exp -= price;
}

function draw(pool, count, rand) {
  const rest = pool.slice(), out = [];
  while (rest.length && out.length < count) out.push(rest.splice(Math.floor(rand() * rest.length), 1)[0]);
  return out;
}

// 지방을 돌아다니는 볼에서는 가끔 후보 하나가 특별한 모습으로 바뀐다. 꽝은 없다.
function lucky(s, offer, rand) {
  const pool = Dex.pool(s.owned, 'hyper').concat(Dex.pool(s.owned, 'mega'));
  if (!pool.length || rand() >= L.GAME.LUCK) return offer;
  const at = offer.length < 3 ? offer.length : Math.floor(rand() * 3);
  offer[at] = draw(pool, 1, rand)[0];
  return offer;
}

function cleanEmoji(v) {
  if (typeof v !== 'string' || !v || v.length > 8) fail('작은 그림을 골라 주세요.');
  return v;
}
function cleanTask(input, now) {
  const t = input || {};
  const title = typeof t.title === 'string' ? t.title.trim() : '';
  if (!title || title.length > 14) fail('할 일을 1~14자로 적어 주세요.');
  return { title, emoji: cleanEmoji(t.emoji), daily: t.daily === true, ...cleanWhen(t, now) };
}

// 할 일과 일정이 함께 쓰는 '언제' 검사
function cleanWhen(t, now) {
  if (t.date) {
    if (!isDay(t.date) || t.date < L.dateKey(now)) fail('오늘이나 그 이후 날짜를 골라 주세요.');
    return { days: [], date: t.date };
  }
  const days = Array.isArray(t.days) ? [0, 1, 2, 3, 4, 5, 6].filter((d) => t.days.includes(d)) : [];
  if (!days.length) fail('요일을 하나 이상 골라 주세요.');
  return { days, date: null };
}
function cleanEvent(input) {
  const e = input || {}, tidy = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
  const title = tidy(e.title), memo = tidy(e.memo);
  if (!title || title.length > 14) fail('일정 이름을 1~14자로 적어 주세요.');
  if (!L.isTime(e.time)) fail('시각을 골라 주세요.');
  const end = e.end || '';
  if (end && (!L.isTime(end) || end <= e.time)) fail('끝나는 시각은 시작 시각보다 늦어야 해요.');
  if (memo.length > 20) fail('준비물이나 메모는 20자까지 적을 수 있어요.');
  return { title, time: e.time, end, memo };
}
const occurs = (p, key) => (p.date ? p.date === key : p.days.includes(parseDay(key).getDay()));

function useBall(s) {
  if (!Object.keys(s.owned).length) fail('첫 파트너를 먼저 골라 주세요.', 409);
  if (!s.balls.length) fail('쓸 수 있는 볼이 없어요.', 409);
  return s.balls[0];
}

const ACTIONS = {
  // 오프라인 대기열이 막히지 않도록, 지난 할 일이나 오래된 날짜의 체크는 오류 없이 무시한다.
  check(s, a, ctx) {
    if (!inWindow(a.date, ctx.now) || !L.tasksFor(s, parseDay(a.date)).some((t) => t.id === a.id)) return;
    const ids = (s.checks[a.date] || []).filter((id) => id !== a.id);
    if (a.on === true) ids.push(a.id);
    s.checks[a.date] = ids;
    recompute(s, a.date);
  },
  starter(s, a, ctx) {
    if (Object.keys(s.owned).length) fail('이미 파트너가 있어요.', 409);
    if (!Dex.STARTERS.includes(a.id)) fail('고를 수 없는 포켓몬이에요.');
    s.owned[a.id] = L.dateKey(ctx.now); s.partner = a.id;
    s.grow[a.id] = 0;
  },
  // 볼을 사면 바로 만날 후보가 정해진다. 쓰지 않은 볼이 있으면 더 살 수 없어 두 번 눌러도 한 번만 산다.
  buy(s, a, ctx) {
    if (!s.partner) fail('첫 파트너를 먼저 골라 주세요.', 409);
    if (!Object.prototype.hasOwnProperty.call(L.GAME.PRICE, a.ball)) fail('살 수 없는 볼이에요.');
    // 지방을 보내지 않는 예전 화면에서는 관동에서만 만난다.
    const region = Dex.roams(a.ball) ? (a.region === undefined ? 1 : a.region) : 0;
    if (Dex.roams(a.ball) && !Dex.regions.some((r) => r.id === region)) fail('지방을 골라 주세요.');
    if (s.balls.length) fail('가지고 있는 볼을 먼저 써 주세요.', 409);
    const pool = Dex.pool(s.owned, a.ball, region);
    if (!pool.length) fail(a.ball === 'mega' ? '메가진화할 수 있는 포켓몬을 먼저 키워 주세요.' : '이 볼로 만날 포켓몬은 모두 만났어요.', 409);
    pay(s, L.GAME.PRICE[a.ball]);
    s.balls.push({ type: a.ball, date: L.dateKey(ctx.now), offer: a.region ? lucky(s, draw(pool, 3, ctx.rand), ctx.rand) : draw(pool, 3, ctx.rand) });
  },
  // had: 누를 때 화면에 보이던 EXP. 두 번 눌러 두 번 쓰는 일을 막는다.
  feed(s, a) {
    if (!s.partner) fail('첫 파트너를 먼저 골라 주세요.', 409);
    if (!count(a.amount) || !a.amount || a.amount % L.GAME.FEED) fail('줄 수 없는 양이에요.');
    if (a.had !== s.exp) fail('모은 EXP가 바뀌었어요. 다시 눌러 주세요.', 409);
    if (s.grow[s.partner] + a.amount > L.GAME.MAX) fail('더 자랄 수 없어요.', 409);
    pay(s, a.amount);
    s.grow[s.partner] += a.amount;
  },
  // 예전에 받아 둔 볼
  meet(s, a, ctx) {
    const ball = useBall(s);
    if (ball.offer) return; // 다시 불러와도 후보를 바꾸지 않는다.
    const pool = meetPool(s, ball.type);
    if (!pool.length) fail('새로 만날 포켓몬이 없어요. 진화시켜 주세요.', 409);
    ball.offer = draw(pool, 3, ctx.rand);
  },
  pick(s, a, ctx) {
    const ball = useBall(s);
    if (!ball.offer || !ball.offer.includes(a.id)) fail('만날 수 없는 포켓몬이에요.', 409);
    s.balls.shift(); s.owned[a.id] = L.dateKey(ctx.now); s.grow[a.id] = 0;
  },
  // 파트너가 충분히 자라면 진화한다. 성장은 새 모습으로 이어지고, 이전 모습은 처음부터 다시 키울 수 있다(이브이의 세 갈래).
  evolve(s, a, ctx) {
    const from = s.partner;
    if (!Dex.evolutions(s.owned).some((e) => e.from === from && e.to === a.to)) fail('진화할 수 없어요.', 409);
    if (s.grow[from] < Dex.evolveExp(from)) fail('조금 더 자라야 진화할 수 있어요.', 409);
    s.owned[a.to] = L.dateKey(ctx.now);
    s.grow[a.to] = s.grow[from]; s.grow[from] = 0; s.partner = a.to;
  },
  partner(s, a) {
    if (!Object.prototype.hasOwnProperty.call(s.owned, a.id)) fail('아직 만나지 못한 포켓몬이에요.');
    s.partner = Number(a.id);
  }
};

const PARENT_ACTIONS = {
  confirm(s, a) {
    if (!isDay(a.date) || s.days[a.date] !== 'pending') fail('확인할 준비가 되지 않은 날이에요.', 409);
    confirmDay(s, a.date);
  },
  // 체크를 깜빡한 날을 완료로 바꾸고 바로 볼을 준다.
  grant(s, a, ctx) {
    if (!inWindow(a.date, ctx.now) || a.date < s.since || s.days[a.date] === 'confirmed') fail('이미 확인했거나 바꿀 수 없는 날이에요.', 409);
    const list = L.tasksFor(s, parseDay(a.date));
    if (!list.length) fail('할 일이 없던 날이에요.', 409);
    s.checks[a.date] = list.map((t) => t.id);
    confirmDay(s, a.date);
  },
  saveTask(s, a, ctx) {
    const task = cleanTask(a.task, ctx.now);
    const i = s.tasks.findIndex((t) => t.id === a.task.id);
    if (i === -1) {
      if (s.tasks.length >= MAX_TASKS) fail('할 일은 30개까지 넣을 수 있어요.');
      s.seq = (s.seq || 0) + 1;
      s.tasks.push({ id: 'n' + s.seq, ...task });
    } else s.tasks[i] = { id: s.tasks[i].id, ...task };
    recompute(s, L.dateKey(ctx.now));
  },
  deleteTask(s, a, ctx) {
    s.tasks = s.tasks.filter((t) => t.id !== a.id);
    recompute(s, L.dateKey(ctx.now));
  },
  moveTask(s, a, ctx) {
    // 지난 하루짜리 할 일은 화면에 없으므로 건너뛰고, 같은 영역에서 보이는 것끼리 바꾼다.
    const task = s.tasks.find((t) => t.id === a.id);
    if (!task) return;
    const seen = s.tasks.filter((t) => (!t.date || t.date >= L.dateKey(ctx.now)) && L.areaOf(t) === L.areaOf(task));
    const i = seen.findIndex((t) => t.id === a.id), other = seen[i + (a.dir === 'up' ? -1 : 1)];
    if (i === -1 || !other) return;
    const x = s.tasks.indexOf(seen[i]), y = s.tasks.indexOf(other);
    [s.tasks[x], s.tasks[y]] = [s.tasks[y], s.tasks[x]];
  },
  addNote(s, a, ctx) {
    const text = typeof a.text === 'string' ? a.text.trim().replace(/\s+/g, ' ') : '';
    if (!text || text.length > 60) fail('알림을 1~60자로 적어 주세요.');
    if (!isDay(a.date) || a.date < L.dateKey(ctx.now)) fail('오늘이나 그 이후 날짜를 골라 주세요.');
    if (s.notes.filter((n) => n.date === a.date).length >= MAX_NOTES_A_DAY) fail('알림은 하루에 3개까지 넣을 수 있어요.');
    s.seq = (s.seq || 0) + 1;
    s.notes.push({ id: 'm' + s.seq, date: a.date, text });
  },
  deleteNote(s, a) { s.notes = s.notes.filter((n) => n.id !== a.id); },
  // 쉬는 날. 등교 준비만 끄거나(공휴일, 방학), all이면 매일 할 일까지 끈다(여행, 아픈 날).
  // 방학 중 하루만 모두 끌 수 있게, 끄는 범위가 다르면 겹쳐도 된다.
  addOff(s, a, ctx) {
    const all = a.all === true, reason = typeof a.reason === 'string' ? a.reason.trim().replace(/\s+/g, ' ') : '';
    if (reason.length > 10) fail('이유는 10자까지 적을 수 있어요.');
    if (!isDay(a.from) || !isDay(a.to) || a.from < L.dateKey(ctx.now)) fail('오늘이나 그 이후 날짜를 골라 주세요.');
    if (a.to < a.from) fail('끝나는 날이 시작하는 날보다 빨라요.');
    if (a.to > L.dateKey(L.addDays(parseDay(a.from), MAX_OFF_DAYS - 1))) fail('한 번에 100일까지 정할 수 있어요.');
    if (s.offs.some((o) => !!o.all === all && o.from <= a.to && a.from <= o.to)) fail('이미 쉬는 날로 정한 날이 들어 있어요.', 409);
    if (s.offs.filter((o) => o.to >= L.dateKey(ctx.now)).length >= MAX_OFFS) fail('쉬는 날은 20개까지 정할 수 있어요.');
    s.seq = (s.seq || 0) + 1;
    s.offs.push({ id: 'o' + s.seq, from: a.from, to: a.to, reason, all });
    s.offs.sort((x, y) => (x.from < y.from ? -1 : 1));
    recompute(s, L.dateKey(ctx.now));
  },
  // 이미 시작한 기간은 어제까지로 줄여, 쉬었던 날이 '깜빡한 날'로 나오지 않게 한다.
  deleteOff(s, a, ctx) {
    const today = L.dateKey(ctx.now), off = s.offs.find((o) => o.id === a.id);
    if (!off) return;
    if (off.from < today) { if (off.to >= today) off.to = L.dateKey(L.addDays(ctx.now, -1)); }
    else s.offs = s.offs.filter((o) => o !== off);
    recompute(s, today);
  },
  savePlan(s, a, ctx) {
    const p = a.plan || {}, plan = { ...cleanEvent(p), ...cleanWhen(p, ctx.now), emoji: cleanEmoji(p.emoji), school: p.school === true };
    const i = s.plans.findIndex((x) => x.id === p.id);
    if (i === -1) {
      if (s.plans.length >= MAX_PLANS) fail('일정은 40개까지 넣을 수 있어요.');
      s.seq = (s.seq || 0) + 1;
      s.plans.push({ id: 'p' + s.seq, ...plan });
    } else s.plans[i] = { id: s.plans[i].id, ...plan };
  },
  deletePlan(s, a) { s.plans = s.plans.filter((p) => p.id !== a.id); },
  // 매주 일정을 그날만 바꾼다. change: {off: true} 휴원, {title, time, end, memo} 변경, null 원래대로
  editPlan(s, a, ctx) {
    const plan = s.plans.find((p) => p.id === a.id);
    if (!plan || plan.date) fail('매주 반복하는 일정만 그날만 바꿀 수 있어요.');
    if (!isDay(a.date) || a.date < L.dateKey(ctx.now) || !occurs(plan, a.date)) fail('그날에는 이 일정이 없어요.');
    const day = s.edits[a.date] || (s.edits[a.date] = {});
    if (!a.change) delete day[a.id];
    else day[a.id] = a.change.off === true ? { off: true } : cleanEvent(a.change);
  },
  settings(s, a) {
    const v = a.value || {};
    if (!L.isTime(v.depart)) fail('출발 시각을 확인해 주세요.');
    if (!['학교', '돌봄센터', '학원', '유치원', '어린이집'].includes(v.place)) fail('가는 곳을 확인해 주세요.');
    let spot = null;
    if (v.spot) {
      const { name, lat, lon } = v.spot;
      const ok = typeof name === 'string' && name.trim() && name.length <= 20 && lat >= 33 && lat <= 39 && lon >= 124 && lon <= 132 && typeof lat === 'number' && typeof lon === 'number';
      if (!ok) fail('우리나라 안의 동네를 골라 주세요.');
      // 약 1km 단위로 줄여 정확한 집 위치를 남기지 않는다.
      spot = { name: name.trim(), lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
    }
    s.settings = { depart: v.depart, place: v.place, spot };
  }
};

// 지난 일정과, 가리키는 일정이 없어졌거나 요일이 바뀐 '그날만' 기록을 지운다.
function pruneEdits(s, today) {
  s.plans = s.plans.filter((p) => !p.date || p.date >= today);
  for (const key of Object.keys(s.edits)) {
    for (const id of Object.keys(s.edits[key])) {
      const plan = s.plans.find((p) => p.id === id);
      if (!plan || plan.date || !occurs(plan, key)) delete s.edits[key][id];
    }
    if (key < today || !Object.keys(s.edits[key]).length) delete s.edits[key];
  }
}

function apply(state, action, { now, parent = false, rand = Math.random }) {
  const type = action && typeof action.type === 'string' ? action.type : '';
  const own = (o) => Object.prototype.hasOwnProperty.call(o, type);
  if (!own(ACTIONS) && !own(PARENT_ACTIONS)) fail('알 수 없는 요청이에요.');
  if (own(PARENT_ACTIONS) && !parent) fail('부모님만 할 수 있어요.', 403);
  const s = upgrade(structuredClone(state));
  if (!s.since) s.since = L.dateKey(now); // 앱을 쓰기 시작한 날. 그 전날에는 볼을 주지 않는다.
  (ACTIONS[type] || PARENT_ACTIONS[type])(s, action, { now, rand });
  const oldest = L.dateKey(L.addDays(now, -KEEP_DAYS));
  for (const key of Object.keys(s.checks)) if (key < oldest) delete s.checks[key];
  s.tasks = s.tasks.filter((t) => !t.date || t.date >= oldest);
  s.notes = s.notes.filter((n) => n.date >= L.dateKey(now));
  // 지난 쉬는 날은 달력에 보여 주려고 남긴다.
  pruneEdits(s, L.dateKey(now));
  s.rev = state.rev + 1;
  return s;
}

/* 화면에 보낼 내용 */
function view(state, now) {
  const s = upgrade(structuredClone(state));
  const recent = [];
  for (let i = 0; i <= KEEP_DAYS; i++) {
    const key = L.dateKey(L.addDays(now, -i));
    if (key < (s.since || L.dateKey(now)) && !s.days[key]) continue;
    if (L.tasksFor(s, parseDay(key)).length || s.days[key]) recent.push({ date: key, status: s.days[key] || 'open' });
  }
  return {
    rev: s.rev, today: L.dateKey(now), tasks: s.tasks, settings: s.settings, checks: s.checks, notes: s.notes, offs: s.offs, plans: s.plans, edits: s.edits,
    since: s.since || L.dateKey(now), stamps: Object.keys(s.days).filter((k) => s.days[k] === 'confirmed').sort(),
    pending: Object.keys(s.days).filter((k) => s.days[k] === 'pending').sort(), recent,
    confirmed: confirmedCount(s), balls: s.balls, owned: s.owned, partner: s.partner, exp: s.exp, grow: s.grow,
    // 지방을 모르는 예전 화면이 쓰는 관동의 남은 수
    stock: { normal: Dex.pool(s.owned, 'normal', 1).length, super: Dex.pool(s.owned, 'super', 1).length, master: Dex.pool(s.owned, 'master', 1).length }
  };
}

/* 백업 파일이 이 앱의 상태인지 확인한다. */
function isState(s) {
  return !!s && Array.isArray(s.tasks) && Array.isArray(s.balls) && Number.isInteger(s.rev) &&
    [s.settings, s.checks, s.days, s.owned].every((x) => x && typeof x === 'object' && !Array.isArray(x)) &&
    Object.keys(s.owned).every((id) => Dex.get(id)) && (s.grow === undefined ||
      (count(s.exp) && !!s.grow && typeof s.grow === 'object' && Object.keys(s.owned).every((id) => count(s.grow[id]))));
}

module.exports = { create, apply, view, isState, GameError };
