/* 우리 동네 날씨. 부모가 동네를 정한 경우에만 그 좌표로 Open-Meteo에 요청한다. */
(function (root) {
  'use strict';
  var L = root.Logic, UI = root.UI, $ = UI.$, KEY = 'pokedex-weather-2', MIN = 60000;
  var OUT_FROM = 7, OUT_TO = 18; // 등하교와 바깥 활동 시간
  var spot = null, busy = false;

  function same(a, b) { return !!a && !!b && a.lat === b.lat && a.lon === b.lon; }
  function read() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function getJSON(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

  function update() {
    var old = read(), want = spot;
    if (!want || busy || (old && same(old.spot, want) && Date.now() - old.at < 30 * MIN && old.at <= Date.now())) return;
    busy = true;
    var q = '?latitude=' + want.lat + '&longitude=' + want.lon + '&timezone=Asia%2FSeoul';
    Promise.all([
      getJSON('https://api.open-meteo.com/v1/forecast' + q + '&forecast_days=5&current=temperature_2m,apparent_temperature,weather_code' +
        '&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'),
      getJSON('https://air-quality-api.open-meteo.com/v1/air-quality' + q + '&current=pm10,pm2_5').catch(function () { return {}; })
    ]).then(function (r) {
      localStorage.setItem(KEY, JSON.stringify({ spot: want, at: Date.now(), current: r[0].current, hourly: r[0].hourly, daily: r[0].daily, air: r[1].current || {} }));
    }).catch(function () { /* 오프라인이면 마지막 예보를 계속 쓴다 */ }).then(function () {
      busy = false; render();
      if (!same(spot, want)) update(); // 받는 동안 동네가 바뀐 경우
    });
  }

  function num(v) { return Math.round(+v) || 0; }
  function hoursOf(w, day) {
    var out = [];
    w.hourly.time.forEach(function (t, i) {
      var h = +t.slice(11, 13);
      if (t.slice(0, 10) !== day || h < OUT_FROM || h > OUT_TO) return;
      out.push({ temp: +w.hourly.temperature_2m[i], feel: +w.hourly.apparent_temperature[i], rain: num(w.hourly.precipitation_probability[i]), code: num(w.hourly.weather_code[i]) });
    });
    return out;
  }

  function render() {
    var w = read(), now = new Date(), today = L.dateKey(now), box = $('weather');
    var start = w && same(w.spot, spot) ? w.daily.time.indexOf(today) : -1;
    box.hidden = start === -1;
    if (start === -1) { $('pack').hidden = true; return; }
    var age = Date.now() - w.at, dust = age < 180 * MIN ? L.dust(w.air.pm10, w.air.pm2_5) : null;
    // 받은 지 오래됐으면 지금 시각의 예보값을 쓴다.
    var i = w.hourly.time.indexOf(today + 'T' + L.pad(now.getHours()) + ':00');
    var cur = age < 60 * MIN || i === -1 ? w.current : { temperature_2m: w.hourly.temperature_2m[i], apparent_temperature: w.hourly.apparent_temperature[i], weather_code: w.hourly.weather_code[i] };
    var html = '<div class="now"><small>' + UI.esc(spot.name) + '</small><b>' + L.weatherIcon(num(cur.weather_code)) + ' ' + num(cur.temperature_2m) + '°</b><small>체감 ' + num(cur.apparent_temperature) + '°</small></div>';
    if (dust) html += '<div class="dust d' + dust.level + '"><small>미세먼지</small>' + dust.label + '</div>';
    for (var d = start; d < Math.min(start + 3, w.daily.time.length); d++) {
      html += '<div class="day">' + ['오늘', '내일', '모레'][d - start] + '<span class="ico">' + L.weatherIcon(num(w.daily.weather_code[d])) + '</span>' +
        num(w.daily.temperature_2m_min[d]) + '° / ' + num(w.daily.temperature_2m_max[d]) + '°<small>비·눈 ' + num(w.daily.precipitation_probability_max[d]) + '%</small></div>';
    }
    // 저녁에는 다음 날 준비물을 알려 준다.
    var next = now.getHours() >= OUT_TO, items = L.packing(hoursOf(w, L.dateKey(L.addDays(now, next ? 1 : 0))), dust && !next ? dust.level : 0);
    box.innerHTML = html;
    $('pack').hidden = !items.length;
    $('pack').innerHTML = '<span>' + (next ? '내일' : '오늘') + ' 챙길 것</span>' + items.map(function (x) { return '<b>' + x[0] + ' ' + x[1] + '</b>'; }).join('');
  }

  root.Weather = {
    setSpot: function (next) { if (!same(spot, next) || !spot !== !next) { spot = next || null; render(); update(); } },
    update: update, render: render
  };
})(this);
