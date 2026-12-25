/* 화면과 무관한 계산 로직. 브라우저와 Node 테스트에서 함께 쓴다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(this, function () {
  'use strict';

  var DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // toISOString은 UTC 기준이라 한국 아침에는 전날이 된다. 반드시 로컬 날짜를 쓴다.
  function dateKey(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function defaults() {
    var weekdays = [1, 2, 3, 4, 5];
    return {
      version: 2,
      tasks: [
        { id: 't1', title: '세수·양치', poke: 7, emoji: '🧼', days: weekdays.slice(), date: null },
        { id: 't2', title: '옷 입기', poke: 133, emoji: '👕', days: weekdays.slice(), date: null },
        { id: 't3', title: '아침 먹기', poke: 143, emoji: '🍚', days: weekdays.slice(), date: null },
        { id: 't4', title: '가방 챙기기', poke: 4, emoji: '🎒', days: weekdays.slice(), date: null }
      ],
      settings: { depart: '08:50', place: '학교', city: '' },
      checks: { date: '', ids: [] }
    };
  }

  function isTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }

  // 저장된 값이 일부 깨져 있어도 화면이 뜨도록 정리한다.
  function normalize(raw) {
    var base = defaults();
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) return base;
    var s = raw.settings || {};
    var c = raw.checks || {};
    return {
      version: 2,
      tasks: raw.tasks.filter(function (t) {
        return t && t.id && typeof t.title === 'string' && (t.date || Array.isArray(t.days));
      }).map(function (t) {
        return {
          id: String(t.id), title: t.title, poke: +t.poke || 25, emoji: t.emoji || '⭐️',
          days: t.date ? [] : t.days, date: t.date || null
        };
      }),
      settings: {
        depart: isTime(s.depart) ? s.depart : base.settings.depart,
        // 1판의 기본값이 유치원이었으므로 한 번만 학교로 바꾼다. 이후 직접 고른 값은 유지한다.
        place: (raw.version === 2 && s.place) || base.settings.place,
        city: s.city || ''
      },
      checks: { date: c.date || '', ids: Array.isArray(c.ids) ? c.ids : [] }
    };
  }

  function tasksFor(state, now) {
    var key = dateKey(now), day = now.getDay();
    return state.tasks.filter(function (t) {
      return t.date ? t.date === key : t.days.indexOf(day) !== -1;
    });
  }

  // 날짜가 바뀌면 체크를 비우고 지난 하루짜리 할 일을 지운다. 바뀐 것이 있으면 true.
  function rollOver(state, now) {
    var key = dateKey(now), changed = false;
    if (state.checks.date !== key) {
      state.checks = { date: key, ids: [] };
      changed = true;
    }
    var kept = state.tasks.filter(function (t) { return !t.date || t.date >= key; });
    if (kept.length !== state.tasks.length) { state.tasks = kept; changed = true; }
    return changed;
  }

  function toggle(state, id) {
    var i = state.checks.ids.indexOf(id);
    if (i === -1) state.checks.ids.push(id);
    else state.checks.ids.splice(i, 1);
    return i === -1;
  }

  function progress(state, now) {
    var list = tasksFor(state, now);
    var done = list.filter(function (t) { return state.checks.ids.indexOf(t.id) !== -1; }).length;
    return { total: list.length, done: done, left: list.length - done };
  }

  function minutesLeft(depart, now) {
    var p = depart.split(':');
    return (+p[0] * 60 + +p[1]) - (now.getHours() * 60 + now.getMinutes());
  }

  function duration(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + '분';
    return h + '시간' + (m ? ' ' + m + '분' : '');
  }

  function timeLabel(hhmm) {
    var p = hhmm.split(':'), h = +p[0];
    return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + p[1];
  }

  function whenLabel(t, now) {
    if (t.date) {
      if (t.date === dateKey(now)) return '오늘만';
      if (t.date === dateKey(addDays(now, 1))) return '내일만';
      var p = t.date.split('-');
      return (+p[1]) + '월 ' + (+p[2]) + '일만';
    }
    var d = [1, 2, 3, 4, 5, 6, 0].filter(function (x) { return t.days.indexOf(x) !== -1; });
    if (d.length === 7) return '매일';
    if (d.join() === '1,2,3,4,5') return '월~금';
    return d.map(function (x) { return DAY_NAMES[x]; }).join('·');
  }

  function season(month) {
    if (month === 12 || month <= 2) return 'winter';
    if (month <= 5) return 'spring';
    if (month <= 8) return 'summer';
    return 'autumn';
  }

  // 환경부 등급 기준. 두 값 중 더 나쁜 쪽을 쓴다.
  function dust(pm10, pm25) {
    function grade(v, cuts) {
      for (var i = 0; i < cuts.length; i++) if (v <= cuts[i]) return i;
      return cuts.length;
    }
    if (typeof pm10 !== 'number' || typeof pm25 !== 'number') return null;
    var g = Math.max(grade(Math.round(pm10), [30, 80, 150]), grade(Math.round(pm25), [15, 35, 75]));
    return { level: g, label: ['좋음', '보통', '나쁨', '매우 나쁨'][g] };
  }

  function weatherIcon(code) {
    if (code <= 1) return '☀️';
    if (code === 2) return '⛅️';
    if (code <= 48) return '☁️';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '❄️';
    return '🌧';
  }

  function outfit(min, rain, dustLevel) {
    var tips = [];
    if (min <= 0) tips.push('두꺼운 겉옷과 장갑');
    else if (min <= 9) tips.push('따뜻한 겉옷');
    else if (min <= 16) tips.push('가벼운 겉옷');
    else tips.push('가벼운 옷차림');
    if (rain >= 50) tips.push('우산');
    if (dustLevel >= 2) tips.push('마스크');
    return '아침 ' + min + '° · ' + tips.join(', ');
  }

  return {
    DAY_NAMES: DAY_NAMES, pad: pad, dateKey: dateKey, addDays: addDays, defaults: defaults,
    normalize: normalize, isTime: isTime, tasksFor: tasksFor, rollOver: rollOver, toggle: toggle,
    progress: progress, minutesLeft: minutesLeft, duration: duration, timeLabel: timeLabel,
    whenLabel: whenLabel, season: season, dust: dust, weatherIcon: weatherIcon, outfit: outfit
  };
});
