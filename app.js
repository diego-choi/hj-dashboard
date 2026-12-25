(function () {
  'use strict';

  var KEY = 'morning-dashboard', WEATHER_KEY = KEY + '-weather', SPRITES = 'sprites-v1';
  var CITIES = [['서울', 37.6, 127.0], ['인천', 37.5, 126.7], ['수원', 37.3, 127.0], ['성남', 37.4, 127.1], ['용인', 37.2, 127.2],
    ['고양', 37.7, 126.8], ['춘천', 37.9, 127.7], ['강릉', 37.8, 128.9], ['청주', 36.6, 127.5], ['세종', 36.5, 127.3], ['대전', 36.4, 127.4],
    ['전주', 35.8, 127.1], ['광주', 35.2, 126.9], ['대구', 35.9, 128.6], ['울산', 35.5, 129.3], ['부산', 35.2, 129.1], ['창원', 35.2, 128.7], ['제주', 33.5, 126.5]];
  var L = window.Logic, A = window.Art;
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }

  /* 저장 */
  var state = load();
  function load() {
    var text = null;
    try {
      text = localStorage.getItem(KEY);
      return L.normalize(text ? JSON.parse(text) : null);
    } catch (e) {
      // 읽을 수 없는 값은 덮어쓰기 전에 따로 남겨 둔다.
      try { if (text) localStorage.setItem(KEY + '-broken', text); } catch (e2) { /* 저장 불가 */ }
      return L.defaults();
    }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) { toast('저장하지 못했어요. Safari 개인정보 보호 모드인지 확인해 주세요.'); return false; }
  }
  var toastTimer;
  function toast(msg) {
    $('toast').textContent = msg; $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $('toast').hidden = true; }, 3500);
  }

  /* 포켓몬 이미지를 미리 받아 두어 오프라인에서도 보이게 한다. */
  function warm(urls) {
    if (!window.caches) return;
    caches.open(SPRITES).then(function (c) {
      urls.reduce(function (p, u) {
        return p.then(function () { return c.match(u); }).then(function (hit) { return hit || c.add(u); }).catch(function () { /* 다음 실행 때 다시 시도 */ });
      }, Promise.resolve());
    }).catch(function () { /* 캐시를 못 쓰면 온라인으로만 표시 */ });
  }
  function warmAll() {
    var urls = [A.moving(25), A.big(143)]; // 막대 위 피카츄, 쉬는 날 잠만보
    state.tasks.forEach(function (t) { urls.push(A.big(t.poke)); });
    A.POKEMON.forEach(function (p) { urls.push(A.small(p[0])); });
    warm(urls);
  }

  /* 아이 화면 */
  var last = {};
  function changed(name, value) {
    if (last[name] === value) return false;
    last[name] = value;
    return true;
  }

  function render() {
    var now = new Date();
    if (L.rollOver(state, now)) { save(); $('party').hidden = true; if (!$('parent').hidden) renderParent(); }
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
      renderWeather();
    }
    renderTrip(now);
    renderCards(now);
  }

  function countdown(p, now) {
    var s = state.settings, min = L.minutesLeft(s.depart, now);
    if (!p.total) return [s.place + ' 준비', '오늘은 쉬는 날!', ''];
    if (min > 0) return [s.place + ' 출발까지', '<b>' + L.duration(min) + '</b> 남았어요', min <= 10 ? 'hurry' : ''];
    if (min > -60) return [s.place + ' 출발', '<b>지금 출발해요!</b>', p.left ? 'hurry' : ''];
    return [s.place + ' 준비', '오늘도 수고했어요', ''];
  }

  function renderTrip(now) {
    var p = L.progress(state, now), c = countdown(p, now);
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

  function img(url, fallback) {
    return '<img src="' + url + '" alt="" crossorigin="anonymous" draggable="false" data-fallback="' + fallback + '">';
  }
  // 이미지를 못 받으면 작은 그림(이모지)을 크게 보여 준다. error 이벤트는 버블링되지 않아 캡처로 잡는다.
  document.addEventListener('error', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'IMG') return;
    if (!el.getAttribute('data-fallback')) { el.style.visibility = 'hidden'; return; }
    var span = document.createElement('span');
    span.className = 'fallback'; span.textContent = el.getAttribute('data-fallback');
    if (el.parentNode) el.parentNode.replaceChild(span, el);
  }, true);

  function renderCards(now) {
    var list = L.tasksFor(state, now), ids = state.checks.ids, n = list.length;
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
    var on = L.toggle(state, card.getAttribute('data-id'));
    save(); render();
    if (on && !L.progress(state, new Date()).left) party();
  });

  var partyTimer;
  function party() {
    var now = new Date(), min = L.minutesLeft(state.settings.depart, now), colors = ['#ffc940', '#ff7d7d', '#5bb8f0', '#7ccf8a', '#c79bf0'], bits = '';
    for (var i = 0; i < 22; i++) {
      bits += '<i style="left:' + Math.round(Math.random() * 100) + '%;background:' + colors[i % 5] + ';animation-delay:-' + (Math.random() * 3).toFixed(2) + 's"></i>';
    }
    $('confetti').innerHTML = bits;
    $('partyPokes').innerHTML = L.tasksFor(state, now).slice(0, 4).map(function (t) { return img(A.big(t.poke), esc(t.emoji)); }).join('');
    $('partyText').textContent = min > 0 ? '출발까지 ' + L.duration(min) + ' 남았어요' : '이제 출발해요!';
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

  /* 날씨: 부모가 도시를 고른 경우에만 요청한다. */
  var weatherBusy = false;
  function readWeather() {
    try { return JSON.parse(localStorage.getItem(WEATHER_KEY)); } catch (e) { return null; }
  }
  function getJSON(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function updateWeather() {
    var city = CITIES.filter(function (c) { return c[0] === state.settings.city; })[0], old = readWeather();
    if (!city || weatherBusy || (old && old.city === city[0] && Date.now() - old.at < 3600000 && old.at <= Date.now())) return;
    weatherBusy = true;
    var q = '?latitude=' + city[1] + '&longitude=' + city[2] + '&timezone=Asia%2FSeoul';
    Promise.all([
      getJSON('https://api.open-meteo.com/v1/forecast' + q + '&forecast_days=6&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'),
      getJSON('https://air-quality-api.open-meteo.com/v1/air-quality' + q + '&current=pm10,pm2_5').catch(function () { return {}; })
    ]).then(function (r) {
      localStorage.setItem(WEATHER_KEY, JSON.stringify({ city: city[0], at: Date.now(), daily: r[0].daily, air: r[1].current || {} }));
      renderWeather();
    }).catch(function () { /* 오프라인이면 마지막 값을 유지 */ }).then(function () { weatherBusy = false; });
  }
  function renderWeather() {
    var w = readWeather(), box = $('weather'), today = L.dateKey(new Date());
    var start = w && w.daily && w.city === state.settings.city ? w.daily.time.indexOf(today) : -1;
    box.hidden = start === -1;
    if (start === -1) return;
    var d = w.daily, fresh = Date.now() - w.at < 3 * 3600000;
    var dust = fresh ? L.dust(w.air.pm10, w.air.pm2_5) : null;
    var html = dust ? '<div class="dust d' + dust.level + '"><small>미세먼지</small>' + dust.label + '</div>' : '';
    for (var i = start; i < Math.min(start + 5, d.time.length); i++) {
      var p = d.time[i].split('-'), day = new Date(+p[0], +p[1] - 1, +p[2]).getDay();
      html += '<div class="day">' + (i === start ? '오늘' : L.DAY_NAMES[day]) + '<span class="ico">' + L.weatherIcon(d.weather_code[i]) + '</span>' +
        Math.round(d.temperature_2m_max[i]) + '° / ' + Math.round(d.temperature_2m_min[i]) + '°<small>비·눈 ' + (Math.round(+d.precipitation_probability_max[i]) || 0) + '%</small></div>';
    }
    html += '<div class="tip">' + L.outfit(Math.round(d.temperature_2m_min[start]), Math.round(+d.precipitation_probability_max[start]) || 0, dust ? dust.level : 0) + '</div>';
    box.innerHTML = html;
  }

  /* 부모 화면 진입: 2초 길게 누르기 */
  var holdTimer, gear = $('gear');
  function release() { clearTimeout(holdTimer); holdTimer = null; gear.className = ''; }
  gear.addEventListener('pointerdown', function () {
    gear.className = 'hold';
    clearTimeout(holdTimer);
    holdTimer = setTimeout(function () { release(); openParent(); }, 2000);
  });
  gear.addEventListener('pointerup', function () { if (holdTimer) toast('부모님은 2초 동안 꾹 눌러 주세요'); release(); });
  ['pointerleave', 'pointercancel'].forEach(function (n) { gear.addEventListener(n, release); });
  document.addEventListener('contextmenu', function (e) { if (!$('kid').hidden) e.preventDefault(); });

  function openParent() { $('kid').hidden = true; $('parent').hidden = false; renderParent(); }
  $('back').addEventListener('click', function () { $('parent').hidden = true; $('kid').hidden = false; render(); });

  function renderParent() {
    var now = new Date(), s = state.settings;
    $('installNote').hidden = !!(navigator.standalone || window.matchMedia('(display-mode: standalone)').matches);
    $('sDepart').value = s.depart; $('sPlace').value = s.place; $('sCity').value = s.city;
    $('list').innerHTML = state.tasks.map(function (t, i) {
      return '<li data-id="' + esc(t.id) + '"><img src="' + A.small(t.poke) + '" alt="" crossorigin="anonymous"><div class="txt">' + esc(t.emoji) + ' ' + esc(t.title) + '<small>' + esc(L.whenLabel(t, now)) + '</small></div>' +
        '<button type="button" data-act="up" aria-label="위로"' + (i ? '' : ' disabled') + '>▲</button>' +
        '<button type="button" data-act="down" aria-label="아래로"' + (i < state.tasks.length - 1 ? '' : ' disabled') + '>▼</button>' +
        '<button type="button" data-act="edit">수정</button><button type="button" data-act="del" class="del">삭제</button></li>';
    }).join('') || '<li>할 일이 없어요. ‘추가’를 눌러 주세요.</li>';
  }

  $('list').addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    var id = btn.closest('li').getAttribute('data-id'), act = btn.getAttribute('data-act');
    var i = state.tasks.map(function (t) { return t.id; }).indexOf(id);
    if (i === -1) return;
    if (act === 'edit') { openForm(state.tasks[i]); return; }
    if (act === 'del') {
      if (btn.className.indexOf('sure') === -1) { btn.className = 'del sure'; btn.textContent = '정말 삭제'; return; }
      state.tasks.splice(i, 1);
    } else {
      state.tasks.splice(act === 'up' ? i - 1 : i + 1, 0, state.tasks.splice(i, 1)[0]);
    }
    save(); renderParent();
  });

  $('sCity').innerHTML = '<option value="">끄기</option>' + CITIES.map(function (c) { return '<option>' + c[0] + '</option>'; }).join('');
  $('sDepart').addEventListener('change', function () { if (L.isTime(this.value)) { state.settings.depart = this.value; save(); } else this.value = state.settings.depart; });
  $('sPlace').addEventListener('change', function () { state.settings.place = this.value; save(); });
  $('sCity').addEventListener('change', function () { state.settings.city = this.value; save(); renderWeather(); updateWeather(); });
  $('reset').addEventListener('click', function () { state.checks.ids = []; save(); toast('오늘 체크를 모두 지웠어요'); });

  /* 할 일 입력 */
  var draft = null;
  function openForm(task) {
    var now = new Date();
    draft = task
      ? { id: task.id, once: !!task.date, days: task.days.slice(), emoji: task.emoji, poke: task.poke }
      : { id: null, once: false, days: [1, 2, 3, 4, 5], emoji: '⭐️', poke: 25 };
    $('formTitle').textContent = task ? '할 일 수정' : '할 일 추가';
    $('fTitle').value = task ? task.title : '';
    $('fDate').min = L.dateKey(now);
    $('fDate').value = task && task.date ? task.date : L.dateKey(L.addDays(now, 1));
    $('fDays').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(function (d) { return '<button type="button" data-day="' + d + '">' + L.DAY_NAMES[d] + '</button>'; }).join('');
    $('fEmoji').innerHTML = A.EMOJI.map(function (x) { return '<button type="button" data-emoji="' + x + '">' + x + '</button>'; }).join('');
    $('fPoke').innerHTML = A.POKEMON.map(function (p) {
      return '<button type="button" data-poke="' + p[0] + '"><img src="' + A.small(p[0]) + '" alt="" crossorigin="anonymous">' + p[1] + '</button>';
    }).join('');
    $('error').hidden = true; $('sheet').hidden = false; $('sheet').scrollTop = 0;
    paintForm();
  }
  function paintForm() {
    function mark(attr, test) {
      Array.prototype.forEach.call(document.querySelectorAll('#form [' + attr + ']'), function (b) {
        var on = test(b.getAttribute(attr));
        b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on);
      });
    }
    mark('data-mode', function (v) { return (v === 'once') === draft.once; });
    mark('data-day', function (v) { return draft.days.indexOf(+v) !== -1; });
    mark('data-emoji', function (v) { return v === draft.emoji; });
    mark('data-poke', function (v) { return +v === draft.poke; });
    $('fDays').hidden = draft.once; $('fDate').hidden = !draft.once;
  }
  $('form').addEventListener('click', function (e) {
    var b = e.target.closest('button'), v;
    if (!b) return;
    if ((v = b.getAttribute('data-mode'))) draft.once = v === 'once';
    else if ((v = b.getAttribute('data-day'))) {
      var i = draft.days.indexOf(+v);
      if (i === -1) draft.days.push(+v); else draft.days.splice(i, 1);
    } else if ((v = b.getAttribute('data-emoji'))) draft.emoji = v;
    else if ((v = b.getAttribute('data-poke'))) draft.poke = +v;
    else return;
    paintForm();
  });
  $('add').addEventListener('click', function () { openForm(null); });
  function closeForm() { $('sheet').hidden = true; if (document.activeElement) document.activeElement.blur(); }
  $('cancel').addEventListener('click', closeForm);
  $('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var title = $('fTitle').value.trim(), date = $('fDate').value, error = '';
    if (!title) error = '할 일을 적어 주세요.';
    else if (draft.once && (!date || date < L.dateKey(new Date()))) error = '오늘이나 그 이후 날짜를 골라 주세요.';
    else if (!draft.once && !draft.days.length) error = '요일을 하나 이상 골라 주세요.';
    if (error) { $('error').textContent = error; $('error').hidden = false; $('sheet').scrollTop = 0; return; }
    var task = { id: draft.id || 't' + Date.now(), title: title, poke: draft.poke, emoji: draft.emoji, days: draft.once ? [] : draft.days, date: draft.once ? date : null };
    var at = state.tasks.map(function (t) { return t.id; }).indexOf(task.id);
    if (at === -1) state.tasks.push(task); else state.tasks[at] = task;
    if (save()) { closeForm(); warm([A.big(task.poke)]); }
    renderParent();
  });

  /* 시작 */
  $('walkerImg').src = A.moving(25);
  render(); updateWeather(); warmAll();
  setInterval(render, 1000);
  setInterval(updateWeather, 600000);
  window.addEventListener('resize', function () { last.cards = null; render(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    render(); updateWeather();
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* 온라인으로는 계속 동작 */ });
})();
