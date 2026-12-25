(function () {
  'use strict';

  var SPRITES = 'sprites-v1', PIN_LENGTH = 4, SEEN_KEY = 'pokedex-confirmed';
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
    var ids = Object.keys(state.owned).concat(Dex.STARTERS);
    if (warmed === ids.join()) return;
    warmed = ids.join();
    warm([A.moving(state.partner || 25)].concat(ids.map(A.big), ids.map(A.small), ['normal', 'super', 'master', 'hyper', 'mega'].map(A.ball)));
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
    return { tasks: s.tasks, plans: s.plans, edits: s.edits, offs: s.offs, off: L.offOn(s, day), settings: s.settings, partner: s.partner, grown: (s.grow || {})[s.partner] || 0, exp: s.exp || 0, confirmed: s.confirmed, owned: s.owned, balls: s.balls, pending: s.pending, recent: s.recent, stamps: s.stamps || [], since: s.since || day, notes: (s.notes || []).filter(function (n) { return n.date === day; }), checks: checks };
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
    renderRest(state, now, hhmm);
    keepAwake(Net.state().kidDevice && !document.hidden && L.awakeTime(state, now));
    window.Weather.setSpot(state.settings.spot);
    $('dexCount').textContent = Object.keys(Net.state().owned).filter(function (id) { return !Dex.get(id).kind; }).length;
    renderTrip(state, now);
    renderPlans(state, now);
    renderWeek(state, now);
    renderMonth(state, now);
    renderNotes(state.notes);
    renderBuddy(state, now);
    renderReward(state, now);
    renderCards(state, now);
  }

  /* 왼쪽 탭: 홈, 일주일 시간표, 한 달 도장 달력. 2분 동안 만지지 않거나 앱을 다시 열면 홈으로 돌아온다. */
  var HOME_AFTER = 120000, tab = 'home', monthBack = 0;
  function showTab(name) {
    if (tab === name) return;
    tab = name;
    $('board').hidden = tab !== 'home'; $('weekView').hidden = tab !== 'week'; $('weekView').scrollTop = 0; $('monthView').hidden = tab !== 'month'; monthBack = 0;
    Array.prototype.forEach.call($('rail').children, function (b) {
      var on = b.getAttribute('data-tab') === tab;
      b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on);
    });
  }
  $('rail').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) { showTab(b.getAttribute('data-tab')); render(); } });
  function renderWeek(state, now) {
    if (tab !== 'home' && Date.now() - touched >= HOME_AFTER) showTab('home');
    if (tab !== 'week') return;
    var days = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      var d = L.addDays(now, i), off = L.offOn(state, L.dateKey(d));
      return { name: i ? L.DAY_NAMES[d.getDay()] : '오늘', date: (d.getMonth() + 1) + '/' + d.getDate(), color: d.getDay() ? d.getDay() === 6 ? ' sat' : '' : ' sun', off: off ? off.reason || '쉬는 날' : '',
        list: L.eventsFor(state, d).map(function (e) { return [e, !i && !e.off && L.eventPast(e, now)]; }) };
    });
    if (!changed('week', JSON.stringify(days))) return;
    $('weekView').innerHTML = days.map(function (d, i) {
      return '<div class="wk' + (i ? '' : ' today') + d.color + '"><h3>' + d.name + '<small>' + d.date + '</small></h3><div>' + (d.off ? '<p class="rest">🌙 ' + esc(d.off) + '</p>' : '') +
        (d.list.map(function (x) {
          var e = x[0];
          return '<div class="ev' + (e.off ? ' off' : x[1] ? ' past' : '') + '"><small>' + L.timeRange(e).replace(/ /g, '&nbsp;').replace('~', '<wbr>~') + '</small><b>' + esc(e.emoji) + ' <span>' + esc(e.title) + '</span></b>' + (e.off ? '<em>쉬어요</em>' : e.memo ? '<em>' + esc(e.memo) + '</em>' : '') + '</div>';
        }).join('') || (d.off ? '' : '<p class="none">일정 없음</p>')) + '</div></div>';
    }).join('');
  }

  /* 한 달 달력: 부모님이 확인한 날에 도장을 찍는다. 못 한 날은 따로 표시하지 않는다. */
  function renderMonth(state, now) {
    if (tab !== 'month') return;
    var today = L.dateKey(now), first = new Date(now.getFullYear(), now.getMonth() - monthBack, 1), month = L.dateKey(first).slice(0, 7);
    var wait = state.pending.slice(), p = L.progress(state, now);
    // 오프라인에서 마친 오늘도 바로 확인 대기로 보여 준다.
    if (p.total && !p.left) wait.push(today);
    var older = [state.since].concat(state.stamps).some(function (d) { return d.slice(0, 7) < month; });
    var weeks = L.monthWeeks(first.getFullYear(), first.getMonth()).map(function (w) {
      return w.map(function (key) {
        var off = key && L.offOn(state, key);
        return key && { key: key, mark: state.stamps.indexOf(key) !== -1 ? 'got' : wait.indexOf(key) !== -1 ? 'wait' : off ? 'off' : '', reason: off ? off.reason || '쉬는 날' : '' };
      });
    });
    if (!changed('month', JSON.stringify([today, weeks, older]))) return;
    var got = state.stamps.filter(function (d) { return d.slice(0, 7) === month; }).length;
    var SAY = { got: ', 도장 받음', wait: ', 부모님 확인 기다림', off: ', 쉬는 날', '': '' };
    $('monthView').innerHTML = '<div class="mhead"><button type="button" data-month="1" aria-label="지난달"' + (older ? '' : ' disabled') + '>◀</button><h2>' + (first.getFullYear() === now.getFullYear() ? '' : first.getFullYear() + '년 ') + (first.getMonth() + 1) + '월</h2><button type="button" data-month="-1" aria-label="다음 달"' + (monthBack ? '' : ' disabled') + '>▶</button><p>도장 <b>' + got + '개</b></p></div>' +
      '<div class="mrow names">' + L.DAY_NAMES.map(function (n, i) { return '<span class="' + (i ? i === 6 ? 'sat' : '' : 'sun') + '">' + n + '</span>'; }).join('') + '</div>' +
      weeks.map(function (w) {
        return '<div class="mrow">' + w.map(function (d, i) {
          if (!d) return '<div class="md blank"></div>';
          var n = +d.key.slice(8);
          return '<div class="md ' + d.mark + (d.key === today ? ' today' : '') + (i ? i === 6 ? ' sat' : '' : ' sun') + '" role="img" aria-label="' + n + '일' + SAY[d.mark] + '"><small>' + n + '</small>' +
            (d.mark === 'off' ? '<em>🌙 <span>' + esc(d.reason) + '</span></em>' : d.mark ? img(A.ball('normal'), '🏅') : '') + '</div>';
        }).join('') + '</div>';
      }).join('') + '<p class="mhelp">부모님이 확인하면 도장이 찍혀요. 흐린 도장은 확인을 기다리는 날이에요.</p>';
  }
  $('monthView').addEventListener('click', function (e) {
    var b = e.target.closest('[data-month]');
    if (b) { monthBack = Math.max(0, monthBack + +b.getAttribute('data-month')); render(); }
  });

  /* 쉼 화면: 아이 기기를 쓰지 않는 시간에는 어두운 시계만 두고 2분마다 자리를 옮긴다. */
  var REST_AFTER = 180000, REST_MOVE = 120000, touched = Date.now();
  function renderRest(state, now, hhmm) {
    var box = $('restBox'), on = Net.state().kidDevice && $('login').hidden && L.restTime(state.settings.depart, now) && now - touched >= REST_AFTER;
    if ($('rest').hidden === !on && !on) return;
    $('rest').hidden = !on;
    $('kid').style.visibility = on ? 'hidden' : '';
    if (!on) return;
    var step = Math.floor(now / REST_MOVE);
    if (!changed('rest', [hhmm, step, window.innerWidth].join())) return;
    $('restClock').innerHTML = A.clock(hhmm);
    $('restDate').textContent = $('date').textContent;
    box.style.left = Math.round((window.innerWidth - box.offsetWidth) * (step * 37 % 101) / 100) + 'px';
    box.style.top = Math.round((window.innerHeight - box.offsetHeight) * (step * 61 % 101) / 100) + 'px';
  }
  // 쉼 화면을 끄는 첫 터치가 뒤에 있는 버튼까지 누르지 않도록, 켜져 있을 때는 click에서만 끈다.
  function touch() { if ($('rest').hidden) touched = Date.now(); }
  ['touchstart', 'mousedown', 'keydown', 'wheel'].forEach(function (t) { document.addEventListener(t, touch, true); });
  $('rest').addEventListener('click', function () { touched = Date.now(); showTab('home'); render(); });

  /* 출발 전후에는 화면이 저절로 꺼지지 않게 한다. 지원하지 않는 브라우저에서는 기기 설정을 따른다. */
  var awake = null, asking = false, wanted = false, retryAt = 0;
  function keepAwake(on) {
    wanted = !!on;
    if (!wanted) { if (awake) { awake.release(); awake = null; } return; }
    if (!navigator.wakeLock || awake || asking || Date.now() < retryAt) return;
    asking = true;
    navigator.wakeLock.request('screen').then(function (lock) {
      asking = false;
      if (!wanted) { lock.release(); return; }
      awake = lock;
      // 앱을 벗어나면 저절로 풀린다. 돌아오면 다음 render에서 다시 요청한다.
      lock.addEventListener('release', function () { if (awake === lock) awake = null; });
    }, function () { asking = false; retryAt = Date.now() + 15000; });
  }

  // p: 등교 준비의 진행, daily: 남은 매일 할 일 수
  function countdown(s, p, now, off, daily) {
    var min = L.minutesLeft(s.depart, now);
    if (!p.total) return [off && off.reason || s.place + ' 준비', '오늘은 쉬는 날!', ''];
    if (min > 0) return [s.place + ' 출발까지', '<b>' + L.duration(min) + '</b> 남았어요', min <= 10 ? 'hurry' : ''];
    if (min > -60) return [s.place + ' 출발', '<b>지금 출발해요!</b>', p.left ? 'hurry' : ''];
    if (daily) return ['매일 할 일', '<b>' + daily + '개</b> 남았어요', ''];
    return [s.place + ' 준비', '오늘도 수고했어요', ''];
  }

  function renderTrip(state, now) {
    var p = L.progress(state, now, 'school'), c = countdown(state.settings, p, now, state.off, L.progress(state, now, 'daily').left);
    if (!changed('trip', JSON.stringify([p, c, state.settings]))) return;
    $('countLabel').textContent = c[0];
    $('countText').innerHTML = c[1];
    $('count').className = c[2];
    $('departText').textContent = p.total ? '출발 ' + L.timeLabel(state.settings.depart) : '';
  }

  /* 파트너 상태창: 미션을 마치고 부모님이 확인하면 EXP가 들어오고, 그 EXP로 키우거나 볼을 산다. */
  var petLine = '', petUntil = 0;
  function speak(line) { petLine = line; petUntil = Date.now() + 3500; }
  function isConfirmed(state, day) { return state.recent.some(function (r) { return r.date === day && r.status === 'confirmed'; }); }
  function mood(state, p, ok) {
    if (!state.partner) return '나를 골라 줄래?';
    if (Play.ready()) return '몸이 간질간질… 진화할 것 같아!';
    if (!p.total) return '오늘은 푹 쉬자… 💤';
    if (ok) return '오늘도 고마워! 최고야!';
    if (!p.left) return '와, 다 했다! 배불러!';
    if (!p.done) return '배고파… 같이 시작하자!';
    return p.left === 1 ? '마지막 하나만 더!' : p.left + '개 남았어! 힘내!';
  }
  function renderBuddy(state, now) {
    var p = L.progress(state, now), ok = isConfirmed(state, L.dateKey(now)), id = state.partner;
    var line = Date.now() < petUntil ? petLine : mood(state, p, ok);
    if (changed('say', line)) $('say').textContent = line;
    if (changed('mon', id)) {
      $('mon').innerHTML = id ? img(A.moving(id), Dex.get(id).name) : img(A.ball('normal'), '🥚');
      $('monName').textContent = id ? Dex.get(id).name : '???';
    }
    if ($('rest').hidden) gift(state.confirmed);
    if (!changed('buddy', JSON.stringify([p, ok, id, state.grown, state.exp, state.confirmed, state.owned]))) return;
    var pct = p.total ? Math.round(p.done / p.total * 100) : 0, need = id ? Play.need() : 0;
    $('level').textContent = id ? 'Lv. ' + L.levelOf(state.grown) : '';
    $('growFill').style.width = (id ? Math.min(100, Math.round(state.grown / (need || L.GAME.MAX) * 100)) : 0) + '%';
    $('growText').textContent = !id ? '' : !need ? (Dex.evolves(id) ? '진화한 모습은 이미 도감에 있어요' : '다 자란 모습이에요!') : state.grown >= need ? '✨ 이제 진화할 수 있어요!' : 'Lv. ' + L.levelOf(need) + '에 진화! EXP ' + (need - state.grown) + ' 더 주기';
    $('fill').style.width = pct + '%';
    $('todayExp').textContent = !p.total ? '쉬는 날' : ok ? '받았어요!' : Math.round(pct * L.GAME.DAY / 100) + ' / ' + L.GAME.DAY;
    $('stage').className = !p.total ? 'rest' : !p.left ? 'happy' : '';
    var every = L.GAME.BONUS_EVERY, got = state.confirmed % every, dots = '';
    for (var i = 0; i < every; i++) dots += '<i class="' + (i < got ? 'on' : '') + '">' + (i === every - 1 ? '🎁' : i < got ? '✓' : '') + '</i>';
    $('stamps').innerHTML = '<small>보너스 +' + L.GAME.BONUS + '까지 <b>' + (every - got) + '일</b></small><span>' + dots + '</span>';
    $('wallet').textContent = state.exp;
    $('spend').hidden = !id; $('spend').className = 'acts2' + (id && need && state.grown >= need ? ' ready' : '');
  }
  // 휴대폰에서 확인한 경우에도 아이가 화면을 볼 때 한 번 알려 준다.
  function gift(confirmed) {
    var seen = null;
    try { seen = localStorage.getItem(SEEN_KEY); } catch (e) { return; }
    if (seen === String(confirmed)) return;
    try { localStorage.setItem(SEEN_KEY, confirmed); } catch (e) { return; }
    if (seen === null || confirmed < +seen) return;
    var got = L.earned(confirmed) - L.earned(+seen);
    toast('🎉 ' + got + ' EXP를 받았어요!' + (Math.floor(confirmed / 5) > Math.floor(+seen / 5) ? ' 보너스도 들어 있어요!' : ''));
    cheer('+' + got + ' EXP');
  }
  function cheer(text) {
    $('mon').className = ''; $('plus').className = ''; void $('mon').offsetWidth;
    $('mon').className = 'joy'; $('plus').textContent = text; $('plus').className = 'up';
  }
  var PET = ['헤헤, 간지러워!', '좋아! 더 놀자!', '너랑 있으면 신나!', '오늘도 같이 힘내자!'], petCount = 0;
  $('stage').addEventListener('click', function () {
    var s = Net.state();
    if (!s) return;
    if (!s.partner) { Play.start(); return; }
    speak(PET[petCount++ % PET.length]); cheer('💗'); render();
  });

  /* 오늘의 일정. 저녁에 남은 일정이 없으면 내일 것을 보여 준다. */
  function renderPlans(state, now) {
    var list = L.eventsFor(state, now), tomorrow = now.getHours() >= 18 && !list.some(function (e) { return !e.off && !L.eventPast(e, now); });
    if (tomorrow) list = L.eventsFor(state, L.addDays(now, 1));
    function past(e) { return !tomorrow && L.eventPast(e, now); }
    var next = list.filter(function (e) { return !e.off && !past(e); })[0];
    if (!changed('plans', JSON.stringify([tomorrow, list, next && next.id, list.map(past)]))) return;
    $('plans').hidden = !list.length;
    $('plans').innerHTML = '<b class="when">📅<br>' + (tomorrow ? '내일' : '오늘') + '</b><div class="line-up">' + list.map(function (e) {
      return '<div class="plan' + (e.off ? ' off' : past(e) ? ' past' : e === next ? ' next' : '') + '"><small>' + L.timeRange(e) + '</small><b>' + esc(e.emoji) + ' <span>' + esc(e.title) + '</span></b>' +
        (e.off ? '<em>오늘은 쉬어요</em>'.replace('오늘', tomorrow ? '내일' : '오늘') : e.memo ? '<em>' + esc(e.memo) + '</em>' : '') + '</div>';
    }).join('') + '</div>';
    var row = $('plans').querySelector('.line-up'), el = row.querySelector('.next');
    if (el) row.scrollLeft = el.offsetLeft - row.offsetLeft - 40;
  }

  function renderNotes(notes) {
    if (!changed('notes', JSON.stringify(notes))) return;
    $('notes').innerHTML = '<span class="horn" aria-hidden="true">📢</span><div>' + notes.map(function (n) { return '<p>' + esc(n.text) + '</p>'; }).join('') + '</div>';
    $('notes').hidden = !notes.length;
  }

  function renderReward(state, now) {
    var today = L.dateKey(now), p = L.progress(state, now);
    // 오프라인에서 마친 오늘도 바로 확인 대기로 보여 준다.
    var wait = state.pending.filter(function (d) { return d !== today; });
    if (p.total && !p.left && !isConfirmed(state, today)) wait.push(today);
    if (!changed('reward', JSON.stringify([today, wait, state.balls, !state.partner]))) return;
    var html = '';
    if (!state.partner) html += '<button type="button" id="useBall" class="go">🎁 첫 파트너 고르기</button>';
    else if (state.balls.length) html += '<button type="button" id="useBall" class="go">' + img(A.ball(state.balls[0].type)) + Play.BALL[state.balls[0].type] + ' 쓰기' + (state.balls.length > 1 ? ' (' + state.balls.length + '개)' : '') + '</button>';
    if (wait.length) {
      var d = wait[0].split('-');
      html += '<span>' + (wait[0] === today ? '다 했어요!' : (+d[1]) + '월 ' + (+d[2]) + '일') + ' 부모님 확인을 기다려요</span><button type="button" class="holdable" data-confirm="' + wait[0] + '">부모님 확인 (꾹 2초)</button>';
    }
    $('reward').innerHTML = html; $('reward').hidden = !html;
  }

  var AREA = { school: '🎒 등교 준비', daily: '🏠 매일 할 일' };
  function renderCards(state, now) {
    // 등교 시각이 30분 지나면 매일 할 일을 위로 올린다.
    var order = L.minutesLeft(state.settings.depart, now) > -30 ? ['school', 'daily'] : ['daily', 'school'];
    var groups = order.map(function (a) { return { area: a, list: L.tasksFor(state, now, a) }; }).filter(function (g) { return g.list.length; });
    var list = groups.reduce(function (all, g) { return all.concat(g.list); }, []), ids = state.checks[L.dateKey(now)] || [], n = list.length;
    if (!changed('cards', JSON.stringify([list, ids, state.off]))) return;
    var box = $('cards');
    if (!n) { box.innerHTML = '<div class="empty">🎈 ' + (state.off ? '오늘은 ' + esc(UI.josa(state.off.reason || '쉬는 날', '이에요', '예요')) + '!<small>' + (state.off.all ? '할 일을' : '등교 준비를') + ' 안 해도 돼요</small>' : '오늘은 할 일이 없어요') + '</div>'; return; }
    var next = list.filter(function (t) { return ids.indexOf(t.id) === -1; })[0];
    function count(g) { return g.list.filter(function (t) { return ids.indexOf(t.id) !== -1; }).length; }
    // 등교 준비만 있는 날에는 제목을 붙이지 않는다.
    var titled = groups.some(function (g) { return g.area === 'daily'; });
    box.innerHTML = groups.map(function (g) {
      var done = count(g);
      return (titled ? '<h3 class="grp">' + AREA[g.area] + '<small>' + (done === g.list.length ? '✓ 다 했어요' : done + ' / ' + g.list.length) + '</small></h3>' : '') + g.list.map(function (t, i) {
      var done = ids.indexOf(t.id) !== -1, turn = t === next;
      return '<button type="button" class="card' + (done ? ' done' : turn ? ' now' : '') + '" data-id="' + esc(t.id) + '" aria-pressed="' + done + '">' +
        '<span class="num">' + (i + 1) + '</span><span class="emo" aria-hidden="true">' + esc(t.emoji) + '</span><span class="name">' + esc(t.title) + '</span>' +
        (turn ? '<span class="turn">지금 할 차례</span>' : '') + '<span class="check"></span></button>';
      }).join('');
    }).join('');
    // 할 일이 많은 날에도 지금 할 차례는 항상 보이게 한다.
    var el = box.querySelector('.now');
    if (el && (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = Math.max(0, el.offsetTop - 8);
  }

  $('cards').addEventListener('click', function (e) {
    var card = e.target.closest('.card');
    if (!card) return;
    var now = new Date(), id = card.getAttribute('data-id'), day = L.dateKey(now), on = Net.checks(day).indexOf(id) === -1;
    Net.check(day, id, on);
    if (on && Net.state().partner) {
      speak(['냠냠! 힘이 난다!', '우와, 잘했어!', '좋았어! 다음은 뭐야?'][petCount++ % 3]);
      // 하루 100 EXP를 할 일 수로 나눈 몫. 실제로는 부모님이 확인할 때 들어온다.
      var g = L.progress(current(now), now), share = function (n) { return Math.round(n / g.total * L.GAME.DAY); };
      cheer('+' + (share(g.done) - share(g.done - 1)) + ' EXP');
    }
    if (!on) petUntil = 0;
    render();
    if (!on) return;
    var state = current(now), task = state.tasks.filter(function (t) { return t.id === id; })[0], area = task && L.areaOf(task);
    if (!L.progress(state, now).left) party(state, now, '');
    else if (area && !L.progress(state, now, area).left) party(state, now, area);
  });
  $('reward').addEventListener('click', function (e) { if (e.target.closest('#useBall')) Play.start(); });
  $('openDex').addEventListener('click', function () { Play.openDex(false); });
  $('spend').addEventListener('click', function (e) {
    var b = e.target.closest('[data-play]'), what = b && b.getAttribute('data-play');
    if (what === 'mine') Play.openDex(true); else if (what) Play.open(what);
  });

  var partyTimer;
  // area: 한 영역만 마쳤으면 그 이름, 모두 마쳤으면 ''
  function party(state, now, area) {
    var min = L.progress(state, now, 'school').total ? L.minutesLeft(state.settings.depart, now) : 0, other = area === 'school' ? 'daily' : 'school', colors = ['#ffc940', '#ff7d7d', '#5bb8f0', '#7ccf8a', '#c79bf0'], bits = '';
    for (var i = 0; i < 22; i++) {
      bits += '<i style="left:' + Math.round(Math.random() * 100) + '%;background:' + colors[i % 5] + ';animation-delay:-' + (Math.random() * 3).toFixed(2) + 's"></i>';
    }
    $('confetti').innerHTML = bits;
    $('partyPokes').innerHTML = Net.state().partner ? img(A.big(Net.state().partner), '🎉') : '';
    $('partyTitle').textContent = (area ? AREA[area].slice(3) : L.progress(state, now, 'daily').total ? '오늘 할 일' : '준비') + ' 끝! 정말 멋져요!';
    $('partyText').textContent = (area ? AREA[other].slice(3) + ' ' + L.progress(state, now, other).left + '개도 마치면 EXP를 받아요!' : '부모님께 보여 드리고 EXP를 받아요!') + (min > 0 ? ' 출발까지 ' + L.duration(min) + ' 남았어요' : '');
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
      if (!Play.busy()) Play.start();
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
  window.addEventListener('resize', function () { render(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    touched = Date.now(); showTab('home');
    render(); window.Weather.update();
    if ($('login').hidden) sync();
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* 온라인으로는 계속 동작 */ });
})();
