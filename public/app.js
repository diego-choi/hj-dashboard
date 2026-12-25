(function () {
  'use strict';

  var SPRITES = 'sprites-v1', PIN_LENGTH = 4;
  var L = window.Logic, A = window.Art, Dex = window.Dex, Net = window.Net, Play = window.Play, UI = window.UI, $ = UI.$, esc = UI.esc, img = UI.img, toast = UI.toast;

  /* 포켓몬 이미지를 미리 받아 두어 오프라인에서도 보이게 한다. */
  function warm(urls) {
    if (!window.caches) return;
    caches.open(SPRITES).then(function (c) {
      urls.reduce(function (p, u) {
        return p.then(function () { return c.match(u); }).then(function (hit) { return hit || c.add(u); }).catch(function () { /* 다음 실행 때 다시 시도 */ });
      }, Promise.resolve());
    }).catch(function () { /* 캐시를 못 쓰면 온라인으로만 표시 */ });
  }
  var warmed = '';
  function warmAll(state) {
    var ids = Object.keys(state.owned).concat(state.tasks.map(function (t) { return t.poke; }), Dex.STARTERS, 143);
    if (warmed === ids.join()) return;
    warmed = ids.join();
    warm([A.moving(state.partner || 25)].concat(ids.map(A.big), Dex.all.map(function (p) { return A.small(p.id); }), ['normal', 'super', 'master'].map(A.ball)));
  }

  /* 아이 화면 */
  var last = {};
  function changed(name, value) {
    if (last[name] === value) return false;
    last[name] = value;
    return true;
  }
  // 서버 상태에 아직 보내지 못한 오늘 체크를 얹은 화면용 상태
  function current(now) {
    var s = Net.state(), day = L.dateKey(now), checks = {};
    checks[day] = Net.checks(day);
    return { tasks: s.tasks, settings: s.settings, partner: s.partner, balls: s.balls, pending: s.pending, recent: s.recent, notes: (s.notes || []).filter(function (n) { return n.date === day; }), checks: checks };
  }

  function render() {
    var now = new Date();
    var hhmm = (now.getHours() % 12 || 12) + ':' + L.pad(now.getMinutes());
    var ampm = now.getHours() < 12 ? '오전' : '오후';
    if (changed('clock', ampm + hhmm)) {
      $('clock').innerHTML = A.clock(hhmm);
      $('clock').setAttribute('aria-label', ampm + ' ' + hhmm);
      $('ampm').textContent = ampm;
    }
    if (changed('date', L.dateKey(now))) {
      $('date').textContent = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + L.DAY_NAMES[now.getDay()] + '요일';
      renderSky(L.season(now.getMonth() + 1));
      closeParty();
      window.Weather.render();
    }
    if (!Net.state()) return;
    var state = current(now);
    window.Weather.setSpot(state.settings.spot);
    if (changed('partner', state.partner)) $('walkerImg').src = A.moving(state.partner || 25);
    $('dexCount').textContent = Object.keys(Net.state().owned).length;
    renderTrip(state, now);
    renderNotes(state.notes);
    renderReward(state, now);
    renderCards(state, now);
  }

  function countdown(s, p, now) {
    var min = L.minutesLeft(s.depart, now);
    if (!p.total) return [s.place + ' 준비', '오늘은 쉬는 날!', ''];
    if (min > 0) return [s.place + ' 출발까지', '<b>' + L.duration(min) + '</b> 남았어요', min <= 10 ? 'hurry' : ''];
    if (min > -60) return [s.place + ' 출발', '<b>지금 출발해요!</b>', p.left ? 'hurry' : ''];
    return [s.place + ' 준비', '오늘도 수고했어요', ''];
  }

  function renderTrip(state, now) {
    var p = L.progress(state, now), c = countdown(state.settings, p, now);
    if (!changed('trip', JSON.stringify([p, c, state.settings]))) return;
    $('countLabel').textContent = c[0];
    $('countText').innerHTML = c[1];
    $('count').className = c[2];
    var pct = p.total ? Math.round(p.done / p.total * 100) : 0;
    $('fill').style.width = pct + '%';
    $('walker').style.left = Math.max(6, pct) + '%';
    $('walker').className = pct > 50 ? 'flip' : '';
    $('cheer').textContent = !p.total ? '푹 쉬자!' : !p.left ? '준비 끝!' : !p.done ? '하나씩 해보자!' : p.left === 1 ? '마지막 하나!' : p.left + '개 남았어! 힘내!';
    $('departText').textContent = p.total ? '출발 ' + L.timeLabel(state.settings.depart) : '';
  }

  function renderNotes(notes) {
    if (!changed('notes', JSON.stringify(notes))) return;
    $('notes').innerHTML = '<span class="horn" aria-hidden="true">📢</span><div>' + notes.map(function (n) { return '<p>' + esc(n.text) + '</p>'; }).join('') + '</div>';
    $('notes').hidden = !notes.length;
  }

  function renderReward(state, now) {
    var today = L.dateKey(now), p = L.progress(state, now);
    var confirmed = state.recent.some(function (r) { return r.date === today && r.status === 'confirmed'; });
    // 오프라인에서 마친 오늘도 바로 확인 대기로 보여 준다.
    var wait = state.pending.filter(function (d) { return d !== today; });
    if (p.total && !p.left && !confirmed) wait.push(today);
    if (!changed('reward', JSON.stringify([wait, state.balls, !state.partner]))) return;
    var html = '';
    if (!state.partner) html += '<button type="button" id="useBall" class="go">🎁 첫 파트너 고르기</button>';
    else if (state.balls.length) html += '<button type="button" id="useBall" class="go">' + img(A.ball(state.balls[0].type)) + Play.BALL[state.balls[0].type] + ' 쓰기' + (state.balls.length > 1 ? ' (' + state.balls.length + '개)' : '') + '</button>';
    if (wait.length) {
      var d = wait[0].split('-');
      html += '<span>' + (wait[0] === today ? '다 했어요!' : (+d[1]) + '월 ' + (+d[2]) + '일') + ' 부모님 확인을 기다려요</span><button type="button" class="holdable" data-confirm="' + wait[0] + '">부모님 확인 (꾹 2초)</button>';
    }
    $('reward').innerHTML = html; $('reward').hidden = !html;
  }

  function renderCards(state, now) {
    var list = L.tasksFor(state, now), ids = state.checks[L.dateKey(now)] || [], n = list.length;
    if (!changed('cards', JSON.stringify([list, ids]))) return;
    var box = $('cards');
    if (!n) { box.className = ''; box.style.gridTemplateColumns = ''; box.innerHTML = '<div class="empty">' + img(A.big(143), '😴') + '오늘은 할 일이 없어요</div>'; return; }
    var wide = window.innerWidth > window.innerHeight;
    var cols = wide ? (n <= 4 ? Math.max(n, 2) : n <= 6 ? 3 : n <= 8 ? 4 : 5) : (n <= 8 ? 2 : 3);
    box.className = n > cols * (wide ? 1 : 2) ? 'dense' : '';
    box.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    var next = list.filter(function (t) { return ids.indexOf(t.id) === -1; })[0];
    box.innerHTML = list.map(function (t, i) {
      var done = ids.indexOf(t.id) !== -1, turn = t === next;
      return '<button type="button" class="card' + (done ? ' done' : turn ? ' now' : '') + '" data-id="' + esc(t.id) + '" aria-pressed="' + done + '">' +
        '<span class="num">' + (i + 1) + '</span>' + (turn ? '<span class="turn">지금 할 차례!</span>' : '') +
        '<span class="pic">' + img(A.big(t.poke), esc(t.emoji)) + '</span>' +
        '<span class="name">' + esc(t.emoji) + ' ' + esc(t.title) + '</span>' + (done ? '<span class="check"></span>' : '') + '</button>';
    }).join('');
  }

  $('cards').addEventListener('click', function (e) {
    var card = e.target.closest('.card');
    if (!card) return;
    var now = new Date(), id = card.getAttribute('data-id'), day = L.dateKey(now), on = Net.checks(day).indexOf(id) === -1;
    Net.check(day, id, on); render();
    if (!on) return;
    $('walkerImg').classList.remove('joy'); void $('walkerImg').offsetWidth; $('walkerImg').classList.add('joy');
    if (!L.progress(current(now), now).left) party();
  });
  $('reward').addEventListener('click', function (e) { if (e.target.closest('#useBall')) Play.start(); });
  $('openDex').addEventListener('click', Play.openDex);

  var partyTimer;
  function party() {
    var now = new Date(), min = L.minutesLeft(Net.state().settings.depart, now), colors = ['#ffc940', '#ff7d7d', '#5bb8f0', '#7ccf8a', '#c79bf0'], bits = '';
    for (var i = 0; i < 22; i++) {
      bits += '<i style="left:' + Math.round(Math.random() * 100) + '%;background:' + colors[i % 5] + ';animation-delay:-' + (Math.random() * 3).toFixed(2) + 's"></i>';
    }
    $('confetti').innerHTML = bits;
    $('partyPokes').innerHTML = L.tasksFor(Net.state(), now).slice(0, 4).map(function (t) { return img(A.big(t.poke), esc(t.emoji)); }).join('');
    $('partyText').textContent = '부모님께 보여 드리고 확인받아요!' + (min > 0 ? ' 출발까지 ' + L.duration(min) + ' 남았어요' : '');
    $('party').hidden = false;
    clearTimeout(partyTimer);
    partyTimer = setTimeout(closeParty, 12000);
  }
  function closeParty() { clearTimeout(partyTimer); $('party').hidden = true; $('confetti').innerHTML = ''; }
  $('partyClose').addEventListener('click', closeParty);

  function renderSky(season) {
    document.body.className = season;
    var bit = { winter: '❄️', spring: '🌸', summer: '💧', autumn: '🍂' }[season], html = '';
    for (var i = 0; i < 9; i++) {
      html += '<i style="left:' + (i * 11 + 3) + '%;font-size:' + (12 + i * 7 % 12) + 'px;animation-duration:' + (13 + i * 5 % 9) + 's;animation-delay:-' + (i * 4) + 's">' + bit + '</i>';
    }
    $('sky').innerHTML = html;
  }

  /* 부모 확인: 2초 누른 뒤, 로그인하지 않은 기기에서는 PIN을 받는다. */
  var pin = '', pinDay = '', pinBusy = false;
  UI.hold('[data-confirm]', function (b) {
    pinDay = b.getAttribute('data-confirm');
    if (Net.state().role === 'parent') { confirmDay(); return; }
    pin = ''; $('pinError').hidden = true; $('pin').hidden = false; paintPin();
  });
  $('pinPad').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9, '취소', 0, '지움'].map(function (k) { return '<button type="button" data-key="' + k + '">' + k + '</button>'; }).join('');
  function paintPin() { $('pinDots').textContent = '●●●●'.slice(0, pin.length) + '○○○○'.slice(pin.length); }
  function confirmDay(code) {
    if (pinBusy) return;
    pinBusy = true;
    // 아직 보내지 못한 체크가 있으면 먼저 보낸다.
    Net.refresh().then(function () { return Net.act({ type: 'confirm', date: pinDay }, code); }).then(function () {
      pinBusy = false; $('pin').hidden = true; closeParty();
      if (Net.state().balls.length) Play.start(); else toast('확인했어요!');
    }, function (e) {
      pinBusy = false; pin = ''; paintPin();
      if ($('pin').hidden) toast(e.message); else { $('pinError').textContent = e.message; $('pinError').hidden = false; }
    });
  }
  $('pinPad').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || pinBusy) return;
    var k = b.getAttribute('data-key');
    if (k === '취소') { $('pin').hidden = true; return; }
    if (k === '지움') pin = pin.slice(0, -1);
    else if (pin.length < PIN_LENGTH) pin += k;
    paintPin();
    if (pin.length === PIN_LENGTH) confirmDay(pin);
  });

  /* 기기 등록 */
  UI.hold('#gear', function () { location.href = 'parent.html'; });
  function showLogin(ok) {
    var installed = navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
    $('login').hidden = false; $('loginStep').hidden = !!ok; $('deviceStep').hidden = !ok;
    $('installNote').hidden = !!installed;
  }
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    Net.post('/api/login', { password: $('password').value }).then(function () { $('password').value = ''; $('loginError').hidden = true; showLogin(true); },
      function (err) { $('loginError').textContent = err.message; $('loginError').hidden = false; });
  });
  $('asKid').addEventListener('click', function () {
    Net.post('/api/device').then(function () { Net.forget(); $('login').hidden = true; sync(); }, function (e) { toast(e.message); });
  });

  /* 시작 */
  function sync() {
    return Net.refresh().then(function (s) { warmAll(s); }, function (e) { if (e.status === 401 && $('login').hidden) showLogin(false); });
  }
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  Net.onChange(function () { render(); Play.refreshDex(); });
  render(); sync();
  setInterval(render, 1000);
  setInterval(function () { if (!document.hidden && $('login').hidden) sync(); }, 10000);
  setInterval(function () { window.Weather.update(); window.Weather.render(); }, 300000);
  window.addEventListener('resize', function () { last.cards = null; render(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    render(); window.Weather.update();
    if ($('login').hidden) sync();
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* 온라인으로는 계속 동작 */ });
})();
