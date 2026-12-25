/* 볼 상점, 파트너 키우기, 진화 연출, 도감 */
(function (root) {
  'use strict';
  var L = root.Logic, A = root.Art, Dex = root.Dex, Net = root.Net, UI = root.UI, $ = UI.$, img = UI.img, josa = UI.josa;
  var BALL = { normal: '몬스터볼', super: '슈퍼볼', master: '마스터볼', hyper: '하이퍼볼', mega: '메가볼' }, PAGE = 40;
  var busy = false, page = 0, tab = 1, timer = null;

  function name(id) { return Dex.get(id).name; }
  function grown(id) { return (Net.state().grow || {})[id] || 0; }
  function exp() { return Net.state().exp || 0; }
  // 파트너가 진화할 수 있는 모습들과, 진화에 필요한 성장 EXP(더 진화하지 않으면 0)
  function nexts() { var s = Net.state(); return Dex.evolutions(s.owned).filter(function (e) { return e.from === s.partner; }).map(function (e) { return e.to; }); }
  function need() { return nexts().length ? Dex.evolveExp(Net.state().partner) : 0; }
  function ready() { var s = Net.state(); return !!(s && s.partner && need() && grown(s.partner) >= need()); }
  function purse() { return '<p class="purse">모은 EXP <b>' + exp() + '</b></p>'; }
  function show(html) { $('playBox').innerHTML = html; $('play').hidden = false; $('play').scrollTop = 0; }
  function close() { clearTimeout(timer); busy = false; $('play').hidden = true; $('playBox').innerHTML = ''; }
  function button(act, text, cls, extra) { return '<button type="button" data-do="' + act + '" class="' + (cls || '') + '"' + (extra || '') + '>' + text + '</button>'; }
  function owned() { return Net.state().owned; }

  // 서버 응답을 기다리는 동안 다른 버튼을 막아 두 번 눌러도 한 번만 보낸다.
  function send(action, then) {
    if (busy) return;
    busy = true;
    Net.act(action).then(function () { busy = false; then(); }, function (e) { busy = false; UI.toast(e.message); Net.refresh().catch(function () { /* 연결되면 다시 맞춘다 */ }); });
  }

  function start() {
    var s = Net.state();
    if (!s) return;
    if (!s.partner) { starter(); return; }
    if (s.balls.length) { if (s.balls[0].offer) meet(); else send({ type: 'meet' }, meet); return; }
    show('<h2>EXP로 무엇을 할까?</h2>' + purse() + '<div class="ways">' +
      button('shop', '<span class="big">🛒</span><b>볼 상점</b><small>새 포켓몬 만나기</small>') +
      button('grow', '<span class="big">🍎</span><b>파트너 키우기</b><small>' + (ready() ? '✨ 진화할 수 있어요!' : name(s.partner) + ' Lv. ' + L.levelOf(grown(s.partner))) + '</small>') + '</div>' + button('close', '나중에 하기'));
  }
  function special(id) { return !!Dex.get(id).kind; }
  function shop() {
    var info = { normal: '보통 포켓몬', super: '희귀한 포켓몬', master: '전설의 포켓몬', hyper: '리전폼과 다른 모습', mega: '메가진화·거다이맥스' };
    show('<h2>🛒 볼 상점</h2>' + purse() + '<div class="ways balls">' + ['normal', 'super', 'hyper', 'master', 'mega'].map(function (t) {
      var price = L.GAME.PRICE[t], none = !Dex.pool(owned(), t).length, lack = price - exp();
      var why = none ? (t === 'mega' ? '메가진화할 포켓몬을 먼저 키워요' : '모두 만났어요!') : lack > 0 ? info[t] + '<br>' + lack + ' 더 모아요' : info[t];
      return button(Dex.roams(t) ? 'where' : 'buy', img(A.ball(t), '⚪️') + '<b>' + BALL[t] + '</b><em>' + price + ' EXP</em><small>' + why + '</small>', '', ' data-ball="' + t + '"' + (none || lack > 0 ? ' disabled' : ''));
    }).join('') + '</div><div class="line">' + button('grow', '🍎 키우기') + button('close', '닫기', 'primary') + '</div>');
  }
  // 어느 지방에서 만날지 고르면 볼을 산다.
  var asked = 0;
  function where(ball) {
    asked = Date.now();
    show('<h2>' + img(A.ball(ball), '⚪️') + ' 어느 지방으로 갈까?</h2>' + purse() + '<div class="ways places">' + Dex.regions.map(function (r) {
      var left = Dex.pool(owned(), ball, r.id).length;
      return button('buy', '<b>' + r.name + '</b><small>' + (left ? '새 친구 ' + left + '마리' : '모두 만났어요!') + '</small>', '', ' data-ball="' + ball + '" data-region="' + r.id + '"' + (left ? '' : ' disabled'));
    }).join('') + '</div><div class="line">' + button('shop', '◀ 다른 볼') + button('close', '닫기', 'primary') + '</div>');
  }
  function grow(up) {
    var id = Net.state().partner, g = grown(id), goal = need(), left = goal - g, room = L.GAME.MAX - g, html;
    function feedButton(n, text) { return button('feed', text, '', ' data-id="' + n + '"' + (n > exp() || n > room ? ' disabled' : '')); }
    html = '<div class="raise">' + img(A.moving(id), name(id)) + '<div><h2>' + name(id) + ' <span class="lv' + (up ? ' up' : '') + '">Lv. ' + L.levelOf(g) + '</span></h2><span class="gauge"><i style="width:' + Math.min(100, Math.round(g / (goal || L.GAME.MAX) * 100)) + '%"></i></span><p>' +
      (goal ? left > 0 ? 'Lv. ' + L.levelOf(goal) + '이 되면 진화해요!' : '✨ 진화할 준비가 됐어요!' : room ? (Dex.evolves(id) ? '진화한 모습은 이미 도감에 있어요.' : '다 자란 모습이에요.') + ' Lv. 100까지 키울 수 있어요.' : '🏆 최고 레벨이에요!') + '</p></div></div>' + purse();
    if (goal && left <= 0) {
      var to = nexts();
      html += '<div class="picks shadow">' + to.map(function (n, i) { return button('evolve', img(A.small(n), '?') + '<b>' + (to.length > 1 ? (i + 1) + '번으로 진화!' : '진화시키기!') + '</b>', 'go', ' data-id="' + n + '"'); }).join('') + '</div>';
    } else {
      html += '<div class="feeds">' + feedButton(10, '🍎 10 주기') + feedButton(50, '🍎 50 주기') + (goal && left !== 10 && left !== 50 ? feedButton(left, '✨ 진화까지 ' + left) : '') + '</div>';
    }
    show(html + '<div class="line">' + button('mine', '🔄 파트너 바꾸기') + button('shop', '🛒 볼 상점') + button('close', '닫기', 'primary') + '</div>');
  }
  function feed(n) { send({ type: 'feed', amount: n, had: exp() }, function () { grow(true); }); }
  function starter() {
    show('<h2>함께할 첫 파트너를 골라요!</h2><div class="picks">' + Dex.STARTERS.map(function (id) {
      return button('starter', img(A.big(id), '?') + '<b>' + name(id) + '</b>', '', ' data-id="' + id + '"');
    }).join('') + '</div>');
  }
  function meet() {
    var offer = Net.state().balls[0].offer, roams = Dex.roams(Net.state().balls[0].type), luck = roams && offer.some(special);
    show('<h2>' + (luck ? '✨ 앗, 반짝이는 그림자가 있어요!' : roams ? '풀숲에 누가 있을까? 하나를 골라요!' : '특별한 기운이 느껴져요! 하나를 골라요!') + '</h2><div class="picks shadow">' + offer.map(function (id, i) {
      return button('pick', img(A.small(id), '?') + '<b>' + (luck && special(id) ? '✨ ' : '') + (i + 1) + '번</b>', luck && special(id) ? 'lucky' : '', ' data-id="' + id + '" aria-label="' + (i + 1) + '번 그림자"');
    }).join('') + '</div>');
  }
  function have(list) { var mine = owned(); return list.filter(function (p) { return mine[p.id]; }).length; }
  function done(list) { return have(list) === list.length; }
  // fresh: 방금 도감에 새로 들어왔다.
  function result(id, text, fresh) {
    var s = Net.state(), p = Dex.get(id), group = p.kind ? null : Dex.regions[p.region - 1], list = group ? group.list : Dex.forms, line;
    line = (group ? group.name + ' 도감 ' : '특별한 모습 ') + have(list) + ' / ' + list.length;
    if (fresh && done(list)) line = group && done(Dex.all) ? '🏆 ' + Dex.all.length.toLocaleString() + '마리를 모두 모았어요! 포켓몬 마스터!' : '🏆 ' + (group ? group.name + ' 도감' : '특별한 모습을 모두') + ' 완성! 정말 대단해요!';
    show('<div class="reveal">' + img(A.big(id), name(id)) + '</div><h2>' + text + '</h2><p>' + line + '</p><div class="line">' +
      (s.partner === id ? '' : button('partner', '파트너로 함께하기', '', ' data-id="' + id + '"')) +
      (s.balls.length ? button('start', '볼 또 쓰기 (' + s.balls.length + ')') : '') + button('close', '좋아요!', 'primary') + '</div>');
  }
  function reveal(html, id, text) {
    busy = true; show(html);
    timer = setTimeout(function () { busy = false; result(id, text, true); }, 2200);
  }

  $('play').addEventListener('click', function (e) {
    var b = e.target.closest('[data-do]');
    if (!b || busy) return;
    var act = b.getAttribute('data-do'), id = +b.getAttribute('data-id'), from;
    if (act === 'close') close();
    else if (act === 'start') start();
    else if (act === 'meet') send({ type: 'meet' }, meet);
    else if (act === 'starter') send({ type: 'starter', id: id }, function () { result(id, josa(name(id), '이', '가') + ' 파트너가 되었어요!'); });
    else if (act === 'shop') shop();
    else if (act === 'grow') grow();
    else if (act === 'mine') { close(); openDex(true); }
    else if (act === 'where') where(b.getAttribute('data-ball'));
    // 볼을 두 번 톡톡 눌러도 뒤이어 나온 지방까지 눌리지 않게 한다.
    else if (act === 'buy' && b.hasAttribute('data-region') && Date.now() - asked < 500) return;
    else if (act === 'buy') send({ type: 'buy', ball: b.getAttribute('data-ball'), region: +b.getAttribute('data-region') || undefined }, meet);
    else if (act === 'feed') feed(+b.getAttribute('data-id'));
    else if (act === 'partner') send({ type: 'partner', id: id }, function () { UI.toast(josa(name(id), '과', '와') + ' 함께해요!'); close(); $('dex').hidden = true; });
    else if (act === 'pick') {
      var ball = Net.state().balls[0].type;
      send({ type: 'pick', id: id }, function () { reveal('<div class="throw">' + img(A.ball(ball), '⚪️') + '</div><h2>두근두근…</h2>', id, josa(name(id), '을', '를') + ' 만났어요!'); });
    } else if (act === 'evolve') {
      from = Net.state().partner;
      send({ type: 'evolve', to: id }, function () { reveal('<div class="morph">' + img(A.big(from), '✨') + img(A.big(id), '✨') + '</div><h2>어라? ' + name(from) + '의 모습이…!</h2>', id, josa(name(from), '이', '가') + ' ' + josa(name(id), '으로', '로') + ' 진화했어요!'); });
    }
  });

  /* 도감 */
  // tab: 'mine'(내가 가진 포켓몬), 'special'(특별한 모습), 숫자(지방)
  function openDex(onlyMine) {
    if (!Net.state()) return;
    var p = Dex.get(Net.state().partner);
    page = 0; tab = onlyMine ? 'mine' : p ? p.region || Dex.get(p.base).region : 1;
    dexPage(); $('dex').hidden = false; $('dex').scrollTop = 0;
  }
  function dexPage() {
    var mine = owned(), n = have(Dex.all), m = have(Dex.forms), partner = Net.state().partner;
    var list = tab === 'mine' ? Dex.all.concat(Dex.forms).filter(function (p) { return mine[p.id]; }) : tab === 'special' ? Dex.forms : Dex.regions[tab - 1].list, pages = Math.max(1, Math.ceil(list.length / PAGE));
    page = Math.min(page, pages - 1);
    function tabButton(key, text, count) { return '<button type="button" data-tab="' + key + '" class="' + (String(tab) === String(key) ? 'on' : '') + '">' + text + (count ? ' <small>' + count + '</small>' : '') + '</button>'; }
    $('dex').innerHTML = '<div class="bar"><h1>포켓몬 도감 <small>' + n + ' / ' + Dex.all.length.toLocaleString() + (m ? ' · ✨ ' + m : '') + '</small></h1><button type="button" class="primary" data-page="0">닫기</button></div>' +
      '<div class="tabs">' + tabButton('mine', '내 포켓몬') + Dex.regions.map(function (r) { return tabButton(r.id, (done(r.list) ? '🏆 ' : '') + r.name, have(r.list) + '/' + r.list.length); }).join('') + tabButton('special', '✨ 특별한 모습', m + '/' + Dex.forms.length) + '</div><div class="grid">' +
      list.slice(page * PAGE, (page + 1) * PAGE).map(function (p) {
        var got = !!mine[p.id], me = p.id === partner;
        return '<button type="button" data-mon="' + p.id + '" class="' + (got ? 'got' : 'dark') + (me ? ' mine' : '') + '"' + (got ? '' : ' disabled') + '><small>' + (p.kind ? '✨' : p.id) + '</small>' + (me ? '<em>파트너</em>' : '') + img(A.small(p.id), got ? '●' : '?') + '<b>' + (got ? p.name : '???') + '</b>' + (got ? '<i>Lv. ' + L.levelOf(grown(p.id)) + '</i>' : '') + '</button>';
      }).join('') + '</div>' + pager(pages);
  }
  // 화면 아래에 늘 보이는 쪽 번호. 쪽이 많으면 지금 쪽 가까이의 다섯 개만 보여 준다.
  function pager(pages) {
    if (pages < 2) return '';
    var from = Math.max(0, Math.min(page - 2, pages - 5)), html = '';
    for (var i = from; i < Math.min(pages, from + 5); i++) html += '<button type="button" data-go="' + i + '"' + (i === page ? ' class="on" aria-current="page"' : '') + ' aria-label="' + (i + 1) + '쪽">' + (i + 1) + '</button>';
    return '<nav class="pager" aria-label="도감 쪽 넘기기"><button type="button" data-go="' + (page - 1) + '"' + (page ? '' : ' disabled') + '>◀ 이전</button><span>' + html + '</span><button type="button" data-go="' + (page + 1) + '"' + (page < pages - 1 ? '' : ' disabled') + '>다음 ▶</button></nav>';
  }
  $('dex').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-tab')) { tab = b.getAttribute('data-tab'); if (+tab) tab = +tab; page = 0; dexPage(); $('dex').scrollTop = 0; return; }
    if (b.hasAttribute('data-page')) { $('dex').hidden = true; return; }
    if (b.hasAttribute('data-go')) { page = +b.getAttribute('data-go'); dexPage(); $('dex').scrollTop = 0; return; }
    var id = +b.getAttribute('data-mon'), got = owned()[id].split('-'), me = Net.state().partner === id;
    var more = Dex.evolutions(owned()).some(function (x) { return x.from === id; }), need = Dex.evolveExp(id);
    show('<div class="reveal">' + img(A.big(id), name(id)) + '</div><h2>' + name(id) + ' Lv. ' + L.levelOf(grown(id)) + '</h2><p>' + (+got[1]) + '월 ' + (+got[2]) + '일에 만났어요' + (more ? ' · Lv. ' + L.levelOf(need) + '에 진화해요' : '') + '</p><div class="line">' +
      (me ? button('grow', '🍎 키우기', 'primary') : button('partner', '⭐️ 파트너로 고르기', 'primary', ' data-id="' + id + '"')) + button('close', '닫기') + '</div>');
  });

  root.Play = {
    start: start, BALL: BALL, need: need, ready: ready, openDex: openDex,
    busy: function () { return !$('play').hidden; },
    open: function (what) { var s = Net.state(); if (!s) return; if (!s.partner || (what === 'shop' && s.balls.length)) start(); else if (what === 'shop') shop(); else grow(); },
    refreshDex: function () { if (!$('dex').hidden) dexPage(); }
  };
})(this);
