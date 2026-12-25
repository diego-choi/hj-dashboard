/* 볼 사용, 진화 연출, 도감 */
(function (root) {
  'use strict';
  var L = root.Logic, A = root.Art, Dex = root.Dex, Net = root.Net, UI = root.UI, $ = UI.$, img = UI.img, josa = UI.josa;
  var BALL = { normal: '몬스터볼', super: '슈퍼볼', master: '마스터볼' }, PAGE = 40;
  var busy = false, page = 0, timer = null;

  function name(id) { return Dex.get(id).name; }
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
    if (!s.balls.length) { close(); return; }
    if (s.balls[0].offer) { meet(); return; }
    var evo = Dex.evolutions(s.owned), ball = s.balls[0];
    show('<h2>' + img(A.ball(ball.type)) + BALL[ball.type] + '을 어떻게 쓸까?</h2>' +
      (ball.type === 'normal' ? '' : '<p>' + (ball.type === 'super' ? '희귀한 포켓몬이 나올지도 몰라요!' : '전설의 포켓몬이 기다리고 있을지도 몰라요!') + '</p>') +
      '<div class="ways">' + button('meet', '<span class="big">🌿</span><b>풀숲 탐험</b><small>새 포켓몬 만나기</small>', '', s.canMeet ? '' : ' disabled') +
      button('evolist', '<span class="big">✨</span><b>진화시키기</b><small>' + (evo.length ? evo.length + '가지 진화를 할 수 있어요' : '진화할 포켓몬이 아직 없어요') + '</small>', '', evo.length ? '' : ' disabled') + '</div>' +
      button('close', '나중에 하기'));
  }
  function starter() {
    show('<h2>함께할 첫 파트너를 골라요!</h2><div class="picks">' + Dex.STARTERS.map(function (id) {
      return button('starter', img(A.big(id), '?') + '<b>' + name(id) + '</b>', '', ' data-id="' + id + '"');
    }).join('') + '</div>');
  }
  function meet() {
    show('<h2>풀숲에 누가 있을까? 하나를 골라요!</h2><div class="picks shadow">' + Net.state().balls[0].offer.map(function (id, i) {
      return button('pick', img(A.small(id), '?') + '<b>' + (i + 1) + '번</b>', '', ' data-id="' + id + '" aria-label="' + (i + 1) + '번 그림자"');
    }).join('') + '</div>');
  }
  function evolist() {
    show('<h2>누구를 진화시킬까?</h2><div class="picks evo">' + Dex.evolutions(owned()).map(function (e) {
      return button('evolve', '<span class="pair">' + img(A.small(e.from), '?') + '<i>➜</i><span class="dark">' + img(A.small(e.to), '?') + '</span></span><b>' + name(e.from) + '</b>', '', ' data-from="' + e.from + '" data-id="' + e.to + '"');
    }).join('') + '</div>' + button('start', '돌아가기'));
  }
  function result(id, text) {
    var s = Net.state(), n = Object.keys(s.owned).length;
    show('<div class="reveal">' + img(A.big(id), name(id)) + '</div><h2>' + text + '</h2><p>' + (n === Dex.all.length ? '🏆 151마리를 모두 모았어요! 도감 완성!' : '도감 ' + n + ' / ' + Dex.all.length) + '</p><div class="line">' +
      (s.partner === id ? '' : button('partner', '파트너로 함께하기', '', ' data-id="' + id + '"')) +
      (s.balls.length ? button('start', '볼 또 쓰기 (' + s.balls.length + ')') : '') + button('close', '좋아요!', 'primary') + '</div>');
  }
  function reveal(html, id, text) {
    busy = true; show(html);
    timer = setTimeout(function () { busy = false; result(id, text); }, 2200);
  }

  $('play').addEventListener('click', function (e) {
    var b = e.target.closest('[data-do]');
    if (!b || busy) return;
    var act = b.getAttribute('data-do'), id = +b.getAttribute('data-id'), from = +b.getAttribute('data-from');
    if (act === 'close') close();
    else if (act === 'start') start();
    else if (act === 'evolist') evolist();
    else if (act === 'meet') send({ type: 'meet' }, meet);
    else if (act === 'starter') send({ type: 'starter', id: id }, function () { result(id, josa(name(id), '이', '가') + ' 파트너가 되었어요!'); });
    else if (act === 'partner') send({ type: 'partner', id: id }, function () { UI.toast(josa(name(id), '과', '와') + ' 함께해요!'); close(); });
    else if (act === 'pick') {
      var ball = Net.state().balls[0].type;
      send({ type: 'pick', id: id }, function () { reveal('<div class="throw">' + img(A.ball(ball), '⚪️') + '</div><h2>두근두근…</h2>', id, josa(name(id), '을', '를') + ' 만났어요!'); });
    } else if (act === 'evolve') {
      send({ type: 'evolve', from: from, to: id }, function () { reveal('<div class="morph">' + img(A.big(from), '✨') + img(A.big(id), '✨') + '</div><h2>어라? ' + name(from) + '의 모습이…!</h2>', id, josa(name(from), '이', '가') + ' ' + josa(name(id), '으로', '로') + ' 진화했어요!'); });
    }
  });

  /* 도감 */
  function dexPage() {
    var have = owned(), n = Object.keys(have).length, pages = Math.ceil(Dex.all.length / PAGE);
    $('dex').innerHTML = '<div class="bar"><h1>포켓몬 도감 <small>' + n + ' / ' + Dex.all.length + '</small></h1>' + '<span><button type="button" data-page="-1"' + (page ? '' : ' disabled') + ' aria-label="이전 쪽">◀</button> <b>' + (page + 1) + ' / ' + pages +
      '</b> <button type="button" data-page="1"' + (page < pages - 1 ? '' : ' disabled') + ' aria-label="다음 쪽">▶</button> <button type="button" class="primary" data-page="0">닫기</button></span></div><div class="grid">' +
      Dex.all.slice(page * PAGE, (page + 1) * PAGE).map(function (p) {
        var got = !!have[p.id];
        return '<button type="button" data-mon="' + p.id + '" class="' + (got ? 'got' : 'dark') + (p.id === Net.state().partner ? ' mine' : '') + '"' + (got ? '' : ' disabled') + '><small>' + p.id + '</small>' + img(A.small(p.id), got ? '●' : '?') + '<b>' + (got ? p.name : '???') + '</b></button>';
      }).join('') + '</div>';
  }
  $('dex').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-page')) {
      var d = +b.getAttribute('data-page');
      if (!d) { $('dex').hidden = true; return; }
      page += d; dexPage(); return;
    }
    var id = +b.getAttribute('data-mon'), got = owned()[id].split('-'), mine = Net.state().partner === id;
    show('<div class="reveal">' + img(A.big(id), name(id)) + '</div><h2>' + id + '번 ' + name(id) + '</h2><p>' + (+got[1]) + '월 ' + (+got[2]) + '일에 만났어요</p><div class="line">' +
      (mine ? '' : button('partner', '파트너로 함께하기', '', ' data-id="' + id + '"')) + button('close', '닫기', 'primary') + '</div>');
  });

  root.Play = {
    start: start, BALL: BALL,
    openDex: function () { if (Net.state()) { page = 0; dexPage(); $('dex').hidden = false; } },
    refreshDex: function () { if (!$('dex').hidden) dexPage(); }
  };
})(this);
