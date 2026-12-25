(function () {
  'use strict';
  var L = window.Logic, A = window.Art, Dex = window.Dex, Net = window.Net, $ = window.UI.$, esc = window.UI.esc, toast = window.UI.toast;

  function failed(e) { if (e.status === 401) showLogin(); else toast(e.message); }
  function showLogin() { $('parent').hidden = true; $('sheet').hidden = true; $('loginForm').hidden = false; }
  function refresh() {
    return Net.refresh().then(function (s) { if (s.role !== 'parent') showLogin(); }, failed);
  }
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    Net.post('/api/login', { password: $('password').value }).then(function () { $('password').value = ''; $('loginError').hidden = true; return refresh(); })
      .catch(function (err) { $('loginError').textContent = err.message; $('loginError').hidden = false; });
  });

  function dayName(key) {
    var p = key.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
    return (+p[1]) + '월 ' + (+p[2]) + '일 (' + L.DAY_NAMES[d.getDay()] + ')';
  }
  // 오후에는 보통 다음 날 알림을 적으므로 내일을 먼저 고른다.
  function noteDay(now) { return L.dateKey(L.addDays(now, now.getHours() >= 14 ? 1 : 0)); }
  var shown = '', devicesAt = 0, offAll = false, AREA = { school: '🎒 등교 준비', daily: '🏠 매일 할 일' };
  function render() {
    var s = Net.state();
    if (!s || s.role !== 'parent') return;
    $('loginForm').hidden = true; $('parent').hidden = false;
    if (Date.now() - devicesAt > 60000) loadDevices();
    var sig = JSON.stringify([s.rev, s.today, !!s.plans]);
    if (sig === shown) return;
    shown = sig;
    var now = new Date(), list = L.tasksFor(s, now), done = s.checks[s.today] || [];
    var off = L.offOn(s, s.today);
    function chips(area) {
      var part = list.filter(function (t) { return L.areaOf(t) === area; });
      return part.length ? '<p class="chipsline"><b>' + AREA[area] + '</b> ' + part.map(function (t) {
      return '<span class="mini' + (done.indexOf(t.id) !== -1 ? ' ok' : '') + '">' + (done.indexOf(t.id) !== -1 ? '✓ ' : '') + esc(t.emoji + ' ' + t.title) + '</span>';
      }).join('') + '</p>' : '';
    }
    var html = '<h2>오늘</h2>' + (off ? '<p class="chipsline">오늘은 쉬는 날이에요. ' + (off.all ? '할 일을 모두' : '등교 준비를') + ' 껐어요.</p>' : list.length ? '' : '<p class="chipsline">오늘은 할 일이 없어요.</p>') + chips('school') + chips('daily');
    s.pending.forEach(function (d) {
      html += '<div class="row wait"><span><b>' + (d === s.today ? '오늘' : dayName(d)) + '</b> 할 일을 모두 마쳤어요</span><button type="button" class="holdable primary" data-confirm="' + d + '">확인 (꾹 2초)</button></div>';
    });
    var open = s.recent.filter(function (r) { return r.status === 'open'; });
    if (open.length) {
      html += '<details><summary>체크를 깜빡한 날 (' + open.length + ')</summary>' + open.map(function (r) {
        return '<div class="row"><span>' + (r.date === s.today ? '오늘' : dayName(r.date)) + '</span><button type="button" data-grant="' + r.date + '">완료로 바꾸고 EXP 주기</button></div>';
      }).join('') + '</details>';
    }
    if (!s.settings.spot) html += '<div class="row wait"><span>아이 화면에 보여 줄 <b>동네 날씨</b>를 정해 주세요</span><button type="button" id="goSpot">정하기</button></div>';
    html += '<p class="hint">도감 ' + Dex.all.filter(function (p) { return s.owned[p.id]; }).length + ' / ' + Dex.all.length + ' · 특별한 모습 ' + Dex.forms.filter(function (p) { return s.owned[p.id]; }).length + ' / ' + Dex.forms.length + ' · 모은 EXP ' + (s.exp || 0) + ' · 확인한 날 ' + s.confirmed + '일</p>';
    $('today').innerHTML = html;
    var tomorrow = L.dateKey(L.addDays(now, 1));
    Array.prototype.forEach.call(document.querySelectorAll('[data-scope]'), function (b) { var on = (b.getAttribute('data-scope') === 'all') === offAll; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-off]'), function (b) {
      var o = L.offOn(s, b.getAttribute('data-off') === '0' ? s.today : tomorrow);
      b.disabled = !!o && (o.all || !offAll);
    });
    $('offFrom').min = $('offTo').min = s.today;
    $('offList').innerHTML = (s.offs || []).filter(function (o) { return o.to >= s.today; }).map(function (o) {
      return '<div class="row"><span><b>' + (o.from === s.today && o.to === o.from ? '오늘' : dayName(o.from) + (o.to === o.from ? '' : ' ~ ' + dayName(o.to))) + '</b> <i>' + (o.all ? '모두' : '등교 준비만') + '</i>' + (o.reason ? '<br>' + esc(o.reason) : '') +
        '</span><button type="button" data-unoff="' + esc(o.id) + '">' + (o.from <= s.today ? '오늘부터 다시 켜기' : '취소') + '</button></div>';
    }).join('');
    if (window.Plans) window.Plans.render();
    $('noteDate').min = s.today;
    if (!$('noteDate').value || $('noteDate').value < s.today) $('noteDate').value = noteDay(now);
    $('noteList').innerHTML = (s.notes || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).map(function (n) {
      return '<div class="row"><span><b>' + (n.date === s.today ? '오늘' : dayName(n.date)) + '</b><br>' + esc(n.text) + '</span><button type="button" class="del" data-note="' + esc(n.id) + '">삭제</button></div>';
    }).join('');
    $('sDepart').value = s.settings.depart; $('sPlace').value = s.settings.place;
    var spot = s.settings.spot;
    $('spotNow').textContent = spot ? '✓ ' + spot.name + ' 날씨를 보여 주고 있어요' : '아직 정하지 않았어요. 동네를 고르면 아이 화면에 날씨와 챙길 것이 나와요.';
    $('sOff').hidden = !spot;
    var tasks = s.tasks.filter(function (t) { return !t.date || t.date >= s.today; });
    $('list').innerHTML = ['school', 'daily'].map(function (area) {
      var part = tasks.filter(function (t) { return L.areaOf(t) === area; });
      return '<li class="area">' + AREA[area] + '</li>' + (part.map(function (t, i) {
      return '<li data-id="' + esc(t.id) + '"><span class="emo" aria-hidden="true">' + esc(t.emoji) + '</span><div class="txt">' + esc(t.title) + '<small>' + esc(L.whenLabel(t, now)) + '</small></div><span class="acts">' +
        '<button type="button" data-act="up" aria-label="위로"' + (i ? '' : ' disabled') + '>▲</button>' +
        '<button type="button" data-act="down" aria-label="아래로"' + (i < part.length - 1 ? '' : ' disabled') + '>▼</button>' +
        '<button type="button" data-act="edit">수정</button><button type="button" data-act="del" class="del">삭제</button></span></li>';
      }).join('') || '<li class="none">아직 없어요. ‘추가’를 눌러 주세요.</li>');
    }).join('');
  }

  window.UI.hold('[data-confirm]', function (b) {
    Net.act({ type: 'confirm', date: b.getAttribute('data-confirm') }).then(function () { toast('확인했어요. EXP를 선물했어요!'); }, failed);
  });
  // 되돌릴 수 없는 버튼은 한 번 더 눌러야 실행한다.
  function sure(b, text) {
    if (b.classList.contains('sure')) return true;
    b.classList.add('sure'); b.textContent = text;
    return false;
  }
  $('today').addEventListener('click', function (e) {
    if (e.target.id === 'goSpot') { $('spotTitle').scrollIntoView(); return; }
    var b = e.target.closest('[data-grant]');
    if (b && sure(b, '한 번 더 눌러 주기')) Net.act({ type: 'grant', date: b.getAttribute('data-grant') }).then(function () { toast('EXP를 선물했어요!'); }, failed);
  });
  /* 쉬는 날 */
  var offing = false;
  function addOff(from, to, reason) {
    if (offing) return;
    offing = true;
    Net.act({ type: 'addOff', from: from, to: to, reason: reason, all: offAll }).then(function () { offing = false; offAll = false; shown = ''; render(); $('offForm').reset(); toast('쉬는 날로 정했어요'); }, function (e) { offing = false; failed(e); });
  }
  $('offScope').addEventListener('click', function (e) { var b = e.target.closest('[data-scope]'); if (b) { offAll = b.getAttribute('data-scope') === 'all'; shown = ''; render(); } });
  $('offQuick').addEventListener('click', function (e) {
    var b = e.target.closest('[data-off]');
    if (!b) return;
    var key = L.dateKey(L.addDays(new Date(), +b.getAttribute('data-off')));
    addOff(key, key, '');
  });
  $('offFrom').addEventListener('change', function () { if (!$('offTo').value || $('offTo').value < this.value) $('offTo').value = this.value; });
  $('offForm').addEventListener('submit', function (e) { e.preventDefault(); addOff($('offFrom').value, $('offTo').value || $('offFrom').value, $('offReason').value); });
  $('offList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-unoff]');
    if (b) Net.act({ type: 'deleteOff', id: b.getAttribute('data-unoff') }).then(function () { toast('다시 켰어요'); }, failed);
  });
  var noting = false;
  $('noteForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (noting) return;
    noting = true;
    Net.act({ type: 'addNote', text: $('noteText').value, date: $('noteDate').value }).then(function () { noting = false; $('noteText').value = ''; toast('알림을 추가했어요'); }, function (err) { noting = false; failed(err); });
  });
  $('noteList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-note]');
    if (b) Net.act({ type: 'deleteNote', id: b.getAttribute('data-note') }).catch(failed);
  });
  $('list').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var id = b.closest('li').getAttribute('data-id'), act = b.getAttribute('data-act');
    if (act === 'edit') openForm(Net.state().tasks.filter(function (t) { return t.id === id; })[0]);
    else if (act !== 'del') Net.act({ type: 'moveTask', id: id, dir: act }).catch(failed);
    else if (sure(b, '정말 삭제')) Net.act({ type: 'deleteTask', id: id }).catch(failed);
  });
  function saveSettings(spot) {
    return Net.act({ type: 'settings', value: { depart: $('sDepart').value, place: $('sPlace').value, spot: spot } }).then(function () { toast('저장했어요'); }, function (err) { shown = ''; render(); failed(err); });
  }
  ['sDepart', 'sPlace'].forEach(function (id) { $(id).addEventListener('change', function () { saveSettings(Net.state().settings.spot); }); });

  /* 날씨를 보여 줄 동네 */
  var Places = window.Places;
  function options(first, names) { return '<option value="">' + first + '</option>' + names.map(function (n, i) { return '<option value="' + i + '">' + n + '</option>'; }).join(''); }
  $('sRegion').innerHTML = options('고르기', Places.map(function (p) { return p[0]; }));
  $('sRegion').addEventListener('change', function () {
    $('districtLabel').hidden = this.value === '';
    if (this.value !== '') $('sDistrict').innerHTML = options('고르기', Places[+this.value][1].map(function (d) { return d[0]; }));
  });
  $('sDistrict').addEventListener('change', function () {
    if (this.value === '') return;
    var region = Places[+$('sRegion').value], d = region[1][+this.value];
    saveSettings({ name: region[0] + ' ' + d[0], lat: d[1], lon: d[2] });
  });
  $('sOff').addEventListener('click', function () { $('sRegion').value = ''; $('districtLabel').hidden = true; saveSettings(null); });
  $('sHere').addEventListener('click', function () {
    if (!navigator.geolocation) { toast('이 기기에서는 위치를 알 수 없어요. 목록에서 골라 주세요.'); return; }
    toast('위치를 찾고 있어요…');
    navigator.geolocation.getCurrentPosition(function (pos) {
      saveSettings({ name: '우리 동네', lat: pos.coords.latitude, lon: pos.coords.longitude });
    }, function () { toast('위치를 알 수 없어요. 권한을 허용하거나 목록에서 골라 주세요.'); }, { timeout: 15000, maximumAge: 600000 });
  });

  function leave(url) { return function () { Net.forget(); location.href = url; }; }
  $('back').addEventListener('click', function () {
    // 아이 기기에서는 부모 로그인을 풀고 돌아간다.
    if (Net.state() && Net.state().kidDevice) Net.post('/api/logout').then(leave('./'), failed); else location.href = './';
  });
  $('logout').addEventListener('click', function () { Net.post('/api/logout').then(leave('parent.html'), failed); });
  $('asKid').addEventListener('click', function () { if (sure(this, '한 번 더 눌러 등록')) Net.post('/api/device').then(leave('./'), failed); });

  /* 연결된 기기 */
  function seenText(t) {
    if (!t) return '최근에 접속한 기록 없음';
    var min = Math.floor((Date.now() - t) / 60000);
    return (min < 10 ? '방금 전' : min < 60 ? min + '분 전' : min < 1440 ? Math.floor(min / 60) + '시간 전' : Math.floor(min / 1440) + '일 전') + ' 사용';
  }
  function paintDevices(r) {
    $('deviceList').innerHTML = r.devices.map(function (d) {
      return '<div class="row"><span><b>' + (d.role === 'kid' ? '아이용' : '부모') + '</b> ' + esc(d.name || '이전에 등록한 기기') + (d.mine ? ' <i>이 기기</i>' : '') + '<small>' + seenText(d.seen) + '</small></span>' +
        (d.mine ? '' : '<button type="button" class="del" data-device="' + esc(d.id) + '">해제</button>') + '</div>';
    }).join('');
  }
  function loadDevices() { devicesAt = Date.now(); Net.get('/api/devices').then(paintDevices, function (e) { if (e.status === 401) showLogin(); }); }
  $('deviceList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-device]');
    if (b && sure(b, '한 번 더 눌러 해제')) Net.post('/api/devices/remove', { id: b.getAttribute('data-device') }).then(function (r) { devicesAt = Date.now(); paintDevices(r); toast('해제했어요'); }, failed);
  });

  /* 할 일 입력 */
  var draft = null, saving = false;
  function openForm(task) {
    var now = new Date();
    draft = task
      ? { id: task.id, once: !!task.date, days: task.days.slice(), emoji: task.emoji, daily: !!task.daily }
      : { id: null, once: false, days: [1, 2, 3, 4, 5], emoji: '⭐️', daily: false };
    $('formTitle').textContent = task ? '할 일 수정' : '할 일 추가';
    $('fTitle').value = task ? task.title : '';
    $('fDate').min = L.dateKey(now);
    $('fDate').value = task && task.date ? task.date : L.dateKey(L.addDays(now, 1));
    $('fDays').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(function (d) { return '<button type="button" data-day="' + d + '">' + L.DAY_NAMES[d] + '</button>'; }).join('');
    $('fEmoji').innerHTML = A.EMOJI.map(function (x) { return '<button type="button" data-emoji="' + x + '">' + x + '</button>'; }).join('');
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
    mark('data-area', function (v) { return (v === 'daily') === draft.daily; });
    mark('data-mode', function (v) { return (v === 'once') === draft.once; });
    mark('data-day', function (v) { return draft.days.indexOf(+v) !== -1; });
    mark('data-emoji', function (v) { return v === draft.emoji; });
    $('fDays').hidden = draft.once; $('fDate').hidden = !draft.once;
  }
  $('form').addEventListener('click', function (e) {
    var b = e.target.closest('button'), v;
    if (!b) return;
    if ((v = b.getAttribute('data-area'))) {
      // 월~금이던 할 일을 매일 할 일로 옮기면 요일도 매일로, 반대면 월~금으로 바꾼다. 따로 고른 요일은 그대로 둔다.
      var usual = draft.daily ? '0123456' : '12345', next = v === 'daily';
      if (next !== draft.daily && draft.days.slice().sort().join('') === usual) draft.days = next ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
      draft.daily = next;
    } else if ((v = b.getAttribute('data-mode'))) draft.once = v === 'once';
    else if ((v = b.getAttribute('data-day'))) {
      var i = draft.days.indexOf(+v);
      if (i === -1) draft.days.push(+v); else draft.days.splice(i, 1);
    } else if ((v = b.getAttribute('data-emoji'))) draft.emoji = v;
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
    var task = { id: draft.id, title: title, emoji: draft.emoji, daily: draft.daily, days: draft.once ? [] : draft.days, date: draft.once ? date : null };
    if (saving) return;
    saving = true;
    Net.act({ type: 'saveTask', task: task }).then(function () { saving = false; closeForm(); }, function (err) { saving = false; $('error').textContent = err.message; $('error').hidden = false; $('sheet').scrollTop = 0; });
  });

  Net.onChange(render);
  refresh();
  setInterval(function () { if (!document.hidden && !$('parent').hidden) refresh(); }, 10000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
})();
