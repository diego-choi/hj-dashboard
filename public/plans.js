/* 부모 페이지의 일정: 매주 시간표와 그날만 바꾸기 */
(function (root) {
  'use strict';
  var L = root.Logic, Net = root.Net, UI = root.UI, $ = UI.$, esc = UI.esc, toast = UI.toast;
  var EMOJI = ['🏫', '🥋', '🎹', '🎨', '📚', '🏊', '⚽️', '💃', '🧮', '🔤', '🎻', '🦷', '🎂', '🚌', '👵', '⭐️'], WEEK = [1, 2, 3, 4, 5, 6, 0];
  var picked = '', draft = null, busy = false;

  function parse(key) { var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function find(id) { return Net.state().plans.filter(function (p) { return p.id === id; })[0]; }
  function send(action, done) {
    if (busy) return;
    busy = true;
    Net.act(action).then(function () { busy = false; if (done) done(); }, function (e) {
      busy = false;
      if ($('planSheet').hidden) toast(e.message); else fail(e.message);
    });
  }
  function fail(text) { $('planError').textContent = text; $('planError').hidden = false; $('planSheet').scrollTop = 0; }

  function render() {
    var s = Net.state(), plans = s.plans || [], now = parse(s.today), keys = [];
    for (var i = 0; i < 7; i++) keys.push(L.dateKey(L.addDays(now, i)));
    if (keys.indexOf(picked) === -1) picked = s.today;
    $('planDays').innerHTML = keys.map(function (k, i) {
      var d = parse(k);
      return '<button type="button" data-day="' + k + '" class="' + (k === picked ? 'on' : '') + '">' + (i ? i === 1 ? '내일' : L.DAY_NAMES[d.getDay()] + ' ' + d.getDate() : '오늘') + '</button>';
    }).join('');
    var list = L.eventsFor(s, parse(picked)), rest = L.offOn(s, picked);
    $('planList').innerHTML = (rest ? '<p class="hint">쉬는 날이라 학교 일정은 숨겼어요.</p>' : '') + (list.map(function (e) {
      return '<div class="row' + (e.off ? ' gone' : '') + '" data-id="' + esc(e.id) + '"><span><b>' + e.time + (e.end ? '~' + e.end : '') + '</b> ' + esc(e.emoji + ' ' + e.title) + (e.off ? ' <i>쉼</i>' : e.edited ? ' <i>변경</i>' : e.once ? ' <i>하루만</i>' : '') + (e.memo ? '<small>' + esc(e.memo) + '</small>' : '') + '</span><span class="acts">' +
        (e.once ? '<button type="button" data-act="plan">수정</button>' : (e.edited ? '<button type="button" data-act="back">원래대로</button>' : '<button type="button" data-act="off">이날 쉼</button>') + (e.off ? '' : '<button type="button" data-act="day">이날만 수정</button>')) + '</span></div>';
    }).join('') || '<p class="hint">이날은 일정이 없어요.</p>');
    var weekly = plans.filter(function (p) { return !p.date; });
    $('weekList').innerHTML = weekly.length ? WEEK.map(function (d) {
      var items = weekly.filter(function (p) { return p.days.indexOf(d) !== -1; }).sort(function (a, b) { return a.time < b.time ? -1 : 1; });
      return '<div class="week"><b>' + L.DAY_NAMES[d] + '</b><span>' + (items.map(function (p) { return '<button type="button" data-id="' + esc(p.id) + '">' + p.time + (p.end ? '~' + p.end : '') + ' ' + esc(p.emoji + ' ' + p.title) + '</button>'; }).join('') || '<small>없음</small>') + '</span></div>';
    }).join('') : '<p class="hint">학교와 학원을 요일과 함께 한 번만 넣으면 매주 나와요.</p>';
    var later = plans.filter(function (p) { return p.date > keys[6]; });
    if (later.length) $('weekList').innerHTML += '<div class="week"><b>이후</b><span>' + later.map(function (p) { return '<button type="button" data-id="' + esc(p.id) + '">' + esc(L.whenLabel(p, now).replace('만', '') + ' ' + p.emoji + ' ' + p.title) + '</button>'; }).join('') + '</span></div>';
  }

  // only: 그날만 바꾸는 경우의 날짜
  function open(plan, only) {
    var base = plan || { title: '', time: '', memo: '', emoji: '📚', days: [parse(picked).getDay()], date: null, school: false };
    draft = { id: base.id || null, only: only || '', once: !!base.date, days: (base.days || []).slice(), emoji: base.emoji, school: !!base.school };
    $('planTitle').textContent = only ? L.whenLabel({ date: only }, parse(Net.state().today)) + ' 바꾸기' : plan ? '일정 수정' : '일정 추가';
    $('pTitle').value = base.title; $('pTime').value = base.time; $('pEnd').value = base.end || ''; $('pMemo').value = base.memo || '';
    $('pDate').min = Net.state().today; $('pDate').value = base.date || picked;
    $('pMore').hidden = !!only; $('planDelete').hidden = !plan; $('planDelete').className = 'del'; $('planDelete').textContent = '이 일정 삭제';
    $('pDays').innerHTML = WEEK.map(function (d) { return '<button type="button" data-pday="' + d + '">' + L.DAY_NAMES[d] + '</button>'; }).join('');
    $('pEmoji').innerHTML = EMOJI.map(function (x) { return '<button type="button" data-pemoji="' + x + '">' + x + '</button>'; }).join('');
    $('planError').hidden = true; $('planSheet').hidden = false; $('planSheet').scrollTop = 0;
    paint();
  }
  function paint() {
    function mark(attr, test) {
      Array.prototype.forEach.call($('planForm').querySelectorAll('[' + attr + ']'), function (b) { var on = test(b.getAttribute(attr)); b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on); });
    }
    mark('data-pmode', function (v) { return (v === 'once') === draft.once; });
    mark('data-pday', function (v) { return draft.days.indexOf(+v) !== -1; });
    mark('data-pemoji', function (v) { return v === draft.emoji; });
    mark('data-pschool', function (v) { return (v === '1') === draft.school; });
    $('pDays').hidden = draft.once; $('pDate').hidden = !draft.once;
  }
  function close() { $('planSheet').hidden = true; if (document.activeElement) document.activeElement.blur(); }

  $('addPlan').addEventListener('click', function () { open(null); });
  $('planCancel').addEventListener('click', close);
  $('planDays').addEventListener('click', function (e) { var b = e.target.closest('[data-day]'); if (b) { picked = b.getAttribute('data-day'); render(); } });
  $('weekList').addEventListener('click', function (e) { var b = e.target.closest('[data-id]'); if (b) open(find(b.getAttribute('data-id'))); });
  $('planList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var id = b.closest('[data-id]').getAttribute('data-id'), act = b.getAttribute('data-act');
    if (act === 'plan') open(find(id));
    else if (act === 'day') open(L.eventsFor(Net.state(), parse(picked)).filter(function (x) { return x.id === id; })[0], picked);
    else send({ type: 'editPlan', id: id, date: picked, change: act === 'off' ? { off: true } : null }, function () { toast(act === 'off' ? '이날만 쉬는 것으로 표시했어요' : '원래 시간표로 돌렸어요'); });
  });
  $('planForm').addEventListener('click', function (e) {
    var b = e.target.closest('button'), v;
    if (!b) return;
    if (b.id === 'planDelete') {
      if (b.classList.contains('sure')) send({ type: 'deletePlan', id: draft.id }, close); else { b.classList.add('sure'); b.textContent = draft.once ? '한 번 더 눌러 삭제' : '매주 일정을 정말 삭제'; }
      return;
    }
    if ((v = b.getAttribute('data-pmode'))) draft.once = v === 'once';
    else if ((v = b.getAttribute('data-pday'))) { var i = draft.days.indexOf(+v); if (i === -1) draft.days.push(+v); else draft.days.splice(i, 1); }
    else if ((v = b.getAttribute('data-pemoji'))) draft.emoji = v;
    else if ((v = b.getAttribute('data-pschool'))) draft.school = v === '1';
    else return;
    paint();
  });
  $('planForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = { title: $('pTitle').value, time: $('pTime').value, end: $('pEnd').value, memo: $('pMemo').value };
    function done() { close(); toast('저장했어요'); }
    if (draft.only) { send({ type: 'editPlan', id: draft.id, date: draft.only, change: v }, done); return; }
    v.id = draft.id; v.emoji = draft.emoji; v.school = draft.school; v.days = draft.once ? [] : draft.days; v.date = draft.once ? $('pDate').value : null;
    if (draft.once && !v.date) { fail('날짜를 골라 주세요.'); return; }
    send({ type: 'savePlan', plan: v }, done);
  });

  root.Plans = { render: render };
  if (Net.state() && Net.state().role === 'parent') render();
})(this);
