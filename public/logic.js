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
        { id: 't1', title: '세수·양치', emoji: '🧼', days: weekdays.slice(), date: null },
        { id: 't2', title: '옷 입기', emoji: '👕', days: weekdays.slice(), date: null },
        { id: 't3', title: '아침 먹기', emoji: '🍚', days: weekdays.slice(), date: null },
        { id: 't4', title: '가방 챙기기', emoji: '🎒', days: weekdays.slice(), date: null }
      ],
      settings: { depart: '08:50', place: '학교', spot: null }
    };
  }

  function isTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }

  // 부모가 정한 쉬는 날이면 그 항목을, 아니면 undefined를 돌려준다. 모두 끈 날(all)이 등교 준비만 끈 날보다 앞선다.
  function offOn(state, key) {
    var hit = (state.offs || []).filter(function (o) { return o.from <= key && key <= o.to; });
    return hit.filter(function (o) { return o.all; })[0] || hit[0];
  }

  // 그날의 일정. 매주 시간표에 그날만 바꾼 내용(휴원·변경)을 얹어 시간순으로 돌려준다.
  function eventsFor(state, date) {
    var key = dateKey(date), day = date.getDay(), rest = offOn(state, key), edits = (state.edits || {})[key] || {};
    return (state.plans || []).filter(function (p) {
      return (p.date ? p.date === key : p.days.indexOf(day) !== -1) && !(rest && p.school);
    }).map(function (p) {
      var e = edits[p.id] || {}, time = e.time || p.time, end = (e.time ? e.end : p.end) || '';
      return { id: p.id, emoji: p.emoji, title: e.title || p.title, time: time, end: end > time ? end : '', memo: e.memo === undefined ? p.memo : e.memo, off: !!e.off, edited: !!edits[p.id], once: !!p.date };
    }).sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
  }

  // 할 일의 영역: 등교 준비(school)는 쉬는 날에 숨기고, 매일 할 일(daily)은 모두 끈 날에만 숨긴다.
  function areaOf(t) { return t.daily ? 'daily' : 'school'; }
  function tasksFor(state, now, area) {
    var key = dateKey(now), day = now.getDay(), off = offOn(state, key);
    if (off && off.all) return [];
    var list = state.tasks.filter(function (t) {
      return (t.date ? t.date === key : t.days.indexOf(day) !== -1) && !(off && !t.daily);
    });
    function only(a) { return area && area !== a ? [] : list.filter(function (t) { return areaOf(t) === a; }); }
    return only('school').concat(only('daily'));
  }

  // 한 달 달력. 일요일부터 시작하는 주의 목록이고, 다른 달의 칸은 null이다.
  function monthWeeks(year, month) {
    var weeks = [], lead = new Date(year, month, 1).getDay(), last = new Date(year, month + 1, 0).getDate();
    for (var n = 1 - lead; n <= last; n += 7) {
      var week = [];
      for (var i = n; i < n + 7; i++) week.push(i < 1 || i > last ? null : dateKey(new Date(year, month, i)));
      weeks.push(week);
    }
    return weeks;
  }

  function progress(state, now, area) {
    var list = tasksFor(state, now, area), ids = state.checks[dateKey(now)] || [];
    var done = list.filter(function (t) { return ids.indexOf(t.id) !== -1; }).length;
    return { total: list.length, done: done, left: list.length - done };
  }

  /* 포켓몬 키우기 규칙. 할 일 수와 상관없이 확인받은 하루에 100 EXP, 5일마다 보너스 100. */
  var GAME = { DAY: 100, BONUS: 100, BONUS_EVERY: 5, FEED: 10, MAX: 950, PRICE: { normal: 100, super: 200, master: 500, hyper: 300, mega: 800 }, LUCK: 0.05 };
  function levelOf(exp) { return 5 + Math.floor((exp || 0) / 10); }
  // 확인받은 날이 n일일 때까지 받은 EXP의 합
  function earned(n) { return n * GAME.DAY + Math.floor(n / GAME.BONUS_EVERY) * GAME.BONUS; }

  // 화면이 저절로 꺼지지 않게 할 시간인가. 등교 준비가 있는 날의 출발 30분 전부터 30분 뒤까지.
  function awakeTime(state, now) {
    var left = minutesLeft(state.settings.depart, now);
    return left <= 30 && left > -30 && progress(state, now, 'school').total > 0;
  }
  // 쉼 화면을 띄워도 되는 시간인가. 출발 2시간 전~30분 뒤와 저녁 6~9시는 늘 켜 둔다.
  function restTime(depart, now) {
    var left = minutesLeft(depart, now), h = now.getHours();
    return !(left <= 120 && left > -30) && !(h >= 18 && h < 21);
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

  // '오후 2:00~3:30'. 오전과 오후가 바뀔 때만 뒤에도 적는다.
  function timeRange(e) {
    var from = timeLabel(e.time), to = e.end ? timeLabel(e.end) : '';
    return from + (to ? '~' + (to.slice(0, 2) === from.slice(0, 2) ? to.slice(3) : to) : '');
  }
  // 끝나는 시각이 지났는가. 끝나는 시각이 없으면 시작하고 한 시간 뒤로 본다.
  function eventPast(e, now) {
    var p = (e.end || e.time).split(':');
    return now.getHours() * 60 + now.getMinutes() >= +p[0] * 60 + +p[1] + (e.end ? 0 : 60);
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
    if (snowy(code)) return '❄️';
    return '🌧';
  }

  function snowy(code) { return (code >= 71 && code <= 77) || code === 85 || code === 86; }

  // 밖에 있는 시간대의 예보({feel, temp, rain, code} 목록)로 챙길 것을 정한다. 추위는 체감온도 기준.
  function packing(hours, dustLevel) {
    if (!hours.length) return [];
    function pick(key, fn) { return fn.apply(null, hours.map(function (h) { return h[key]; })); }
    var feel = pick('feel', Math.min), hot = pick('temp', Math.max), out = [];
    var snow = hours.some(function (h) { return snowy(h.code); });
    var wet = pick('rain', Math.max) >= 40 || hours.some(function (h) { return h.code >= 51; });
    if (snow || wet) out.push(['☔️', '우산']);
    if (snow) out.push(['👢', '미끄럼 조심']);
    if (feel <= 0) out.push(['🔥', '핫팩'], ['🧤', '장갑']);
    if (feel <= 5) out.push(['🧥', '두꺼운 겉옷']);
    else if (feel <= 12) out.push(['🧥', '따뜻한 겉옷']);
    else if (feel <= 17) out.push(['🧥', '얇은 겉옷']);
    if (hot >= 28) out.push(['💧', '물통'], ['🧢', '모자']);
    if (dustLevel >= 2) out.push(['😷', '마스크']);
    return out;
  }

  return {
    GAME: GAME, levelOf: levelOf, earned: earned,
    offOn: offOn, eventsFor: eventsFor,
    DAY_NAMES: DAY_NAMES, pad: pad, dateKey: dateKey, addDays: addDays, defaults: defaults,
    isTime: isTime, monthWeeks: monthWeeks, tasksFor: tasksFor, areaOf: areaOf,
    progress: progress, restTime: restTime, awakeTime: awakeTime, minutesLeft: minutesLeft, duration: duration, timeLabel: timeLabel, timeRange: timeRange, eventPast: eventPast,
    whenLabel: whenLabel, season: season, dust: dust, weatherIcon: weatherIcon, packing: packing
  };
});
