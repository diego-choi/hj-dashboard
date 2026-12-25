/* 날씨. 부모가 도시를 고른 경우에만 Open-Meteo에 요청한다. */
(function (root) {
  'use strict';
  var L = root.Logic, $ = root.UI.$, WEATHER_KEY = 'pokedex-weather', city = '';
  var CITIES = [['서울', 37.6, 127.0], ['인천', 37.5, 126.7], ['수원', 37.3, 127.0], ['성남', 37.4, 127.1], ['용인', 37.2, 127.2],
    ['고양', 37.7, 126.8], ['춘천', 37.9, 127.7], ['강릉', 37.8, 128.9], ['청주', 36.6, 127.5], ['세종', 36.5, 127.3], ['대전', 36.4, 127.4],
    ['전주', 35.8, 127.1], ['광주', 35.2, 126.9], ['대구', 35.9, 128.6], ['울산', 35.5, 129.3], ['부산', 35.2, 129.1], ['창원', 35.2, 128.7], ['제주', 33.5, 126.5]];
  var weatherBusy = false;
  function readWeather() {
    try { return JSON.parse(localStorage.getItem(WEATHER_KEY)); } catch (e) { return null; }
  }
  function getJSON(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function updateWeather() {
    var found = CITIES.filter(function (c) { return c[0] === city; })[0], old = readWeather();
    if (!found || weatherBusy || (old && old.city === found[0] && Date.now() - old.at < 3600000 && old.at <= Date.now())) return;
    weatherBusy = true;
    var q = '?latitude=' + found[1] + '&longitude=' + found[2] + '&timezone=Asia%2FSeoul';
    Promise.all([
      getJSON('https://api.open-meteo.com/v1/forecast' + q + '&forecast_days=6&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'),
      getJSON('https://air-quality-api.open-meteo.com/v1/air-quality' + q + '&current=pm10,pm2_5').catch(function () { return {}; })
    ]).then(function (r) {
      localStorage.setItem(WEATHER_KEY, JSON.stringify({ city: found[0], at: Date.now(), daily: r[0].daily, air: r[1].current || {} }));
      renderWeather();
    }).catch(function () { /* 오프라인이면 마지막 값을 유지 */ }).then(function () { weatherBusy = false; });
  }
  function renderWeather() {
    var w = readWeather(), box = $('weather'), today = L.dateKey(new Date());
    var start = w && w.daily && w.city === city ? w.daily.time.indexOf(today) : -1;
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

  root.Weather = {
    cities: CITIES.map(function (c) { return c[0]; }),
    setCity: function (name) { if (name !== city) { city = name; renderWeather(); updateWeather(); } },
    update: updateWeather, render: renderWeather
  };
})(this);
