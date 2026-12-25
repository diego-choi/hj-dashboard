/* 서버와 주고받기. 체크는 대기열에 먼저 쌓아 인터넷이 끊겨도 잃지 않는다. */
(function (root) {
  'use strict';
  var STATE = 'pokedex-state', QUEUE = 'pokedex-queue';
  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 저장 공간이 없어도 화면은 계속 동작 */ } }
  var state = read(STATE), queue = read(QUEUE) || [], flushing = null, listener = function () {};

  function request(method, url, body) {
    return fetch(url, { method: method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (r.ok) return data;
          var e = new Error(data.error || '서버에 문제가 생겼어요.'); e.status = r.status;
          // 아직 비밀번호를 정하지 않은 내 컴퓨터의 서버라면 설정 화면으로 간다.
          if (data.setup) location.href = 'setup.html';
          throw e;
        });
      }, function () { var e = new Error('인터넷에 연결되면 할 수 있어요.'); e.status = 0; throw e; });
  }
  function adopt(next) {
    // 늦게 도착한 예전 응답이 새 상태를 덮지 않게 한다.
    if (!state || next.rev >= state.rev || next.role !== state.role) { state = next; write(STATE, state); }
    listener();
    return state;
  }
  function act(action, pin) { return request('POST', '/api/action', { action: action, pin: pin }).then(adopt); }

  function flush() {
    if (flushing) return flushing;
    function step() {
      if (!queue.length) return Promise.resolve();
      var item = queue[0];
      function drop() { queue.shift(); write(QUEUE, queue); }
      return request('POST', '/api/action', { action: item }).then(function (next) { drop(); adopt(next); }, function (e) {
        // 다시 보내도 소용없는 요청만 버린다. 연결·로그인·서버 문제는 남겨 둔다.
        if (e.status === 400 || e.status === 409) { drop(); return; }
        throw e;
      }).then(step);
    }
    flushing = step();
    var done = function () { flushing = null; };
    flushing.then(done, done);
    return flushing;
  }
  function refresh() { return flush().then(function () { return request('GET', '/api/state'); }).then(adopt); }

  root.Net = {
    state: function () { return state; },
    onChange: function (fn) { listener = fn; },
    get: function (url) { return request('GET', url); },
    post: function (url, body) { return request('POST', url, body || {}); },
    act: act, refresh: refresh,
    // 아직 보내지 못한 체크까지 반영한 그날의 체크 목록
    checks: function (day) {
      var ids = ((state && state.checks[day]) || []).slice();
      queue.forEach(function (a) {
        if (a.date !== day) return;
        ids = ids.filter(function (id) { return id !== a.id; });
        if (a.on) ids.push(a.id);
      });
      return ids;
    },
    check: function (day, id, on) {
      queue.push({ type: 'check', date: day, id: id, on: on }); write(QUEUE, queue);
      flush().catch(function () { /* 다음 새로고침 때 다시 보낸다 */ });
    },
    forget: function () { state = null; try { localStorage.removeItem(STATE); } catch (e) { /* 무시 */ } }
  };
})(this);
