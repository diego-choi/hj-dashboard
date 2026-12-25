'use strict';
var test = require('node:test'), assert = require('node:assert'), L = require('../public/logic.js');
var MON = new Date(2026, 11, 28, 8, 9), SAT = new Date(2026, 11, 26, 8, 0);

test('이른 아침에도 로컬 날짜를 쓴다', function () { assert.equal(L.dateKey(new Date(2026, 0, 5, 0, 1)), '2026-01-05'); });
test('요일 반복과 하루짜리 할 일을 고른다', function () {
  var s = L.defaults();
  assert.equal(L.tasksFor(s, MON).length, 4);
  assert.equal(L.tasksFor(s, SAT).length, 0);
  s.tasks.push({ id: 'x', title: '체육복', days: [], date: '2026-12-28' });
  assert.equal(L.tasksFor(s, MON).length, 5);
  assert.equal(L.tasksFor(s, new Date(2026, 11, 29)).length, 4);
});
test('남은 시간과 시각 표시', function () {
  assert.equal(L.minutesLeft('08:50', MON), 41);
  assert.equal(L.minutesLeft('08:00', MON), -9);
  assert.equal(L.duration(65), '1시간 5분'); assert.equal(L.duration(60), '1시간'); assert.equal(L.duration(41), '41분');
  assert.equal(L.timeLabel('08:50'), '오전 8:50'); assert.equal(L.timeLabel('12:05'), '오후 12:05'); assert.equal(L.timeLabel('00:05'), '오전 12:05');
});
test('반복 표시', function () {
  assert.equal(L.whenLabel({ days: [5, 1, 3] }, MON), '월·수·금');
  assert.equal(L.whenLabel({ days: [5, 4, 3, 2, 1] }, MON), '월~금');
  assert.equal(L.whenLabel({ days: [], date: '2026-12-29' }, MON), '내일만');
  assert.equal(L.whenLabel({ days: [], date: '2027-01-01' }, MON), '1월 1일만');
});
test('미세먼지는 더 나쁜 쪽 등급', function () {
  assert.equal(L.dust(20, 10).label, '좋음'); assert.equal(L.dust(20, 40).label, '나쁨'); assert.equal(L.dust(undefined, 1), null);
});
test('바깥 시간대 예보로 챙길 것을 정한다', function () {
  function names(h, dust) { return L.packing([].concat(h), dust || 0).map(function (x) { return x[1]; }); }
  var mild = { feel: 20, temp: 24, rain: 10, code: 1 };
  assert.deepEqual(names(mild), []); assert.deepEqual(L.packing([], 3), []);
  assert.deepEqual(names([mild, { feel: 19, temp: 20, rain: 40, code: 3 }]), ['우산']);
  assert.deepEqual(names({ feel: 0, temp: 3, rain: 0, code: 0 }), ['핫팩', '장갑', '두꺼운 겉옷']);
  assert.deepEqual(names({ feel: -5, temp: 0, rain: 20, code: 73 }), ['우산', '미끄럼 조심', '핫팩', '장갑', '두꺼운 겉옷']);
  assert.deepEqual(names({ feel: 9, temp: 12, rain: 0, code: 0 }, 2), ['따뜻한 겉옷', '마스크']);
  assert.deepEqual(names({ feel: 30, temp: 29, rain: 0, code: 0 }), ['물통', '모자']);
});
test('쉼 화면은 출발 전후와 저녁에는 켜지지 않는다', function () {
  function rest(h, m, depart) { return L.restTime(depart || '08:50', new Date(2026, 11, 28, h, m)); }
  assert.deepEqual([rest(6, 49), rest(6, 50), rest(8, 50), rest(9, 19), rest(9, 20)], [true, false, false, false, true]);
  assert.deepEqual([rest(13, 0), rest(17, 59), rest(18, 0), rest(20, 59), rest(21, 0), rest(2, 0)], [true, true, false, false, true, true]);
  assert.equal(rest(6, 30, '08:20'), false);
});
test('화면은 할 일이 있는 날의 출발 전후 30분에만 켜 둔다', function () {
  var s = L.defaults(); s.settings.depart = '08:30'; s.checks = {};
  function awake(d, h, m) { return L.awakeTime(s, new Date(2026, 11, d, h, m)); }
  assert.deepEqual([awake(28, 7, 59), awake(28, 8, 0), awake(28, 8, 30), awake(28, 8, 59), awake(28, 9, 0)], [false, true, true, true, false]);
  assert.equal(awake(26, 8, 30), false);
  s.offs = [{ id: 'o', from: '2026-12-28', to: '2026-12-28', reason: '방학' }]; assert.equal(awake(28, 8, 30), false);
});
test('일정의 시간 범위와 지난 일정', function () {
  assert.deepEqual([{ time: '14:00' }, { time: '14:00', end: '15:30' }, { time: '11:00', end: '13:00' }].map(L.timeRange), ['오후 2:00', '오후 2:00~3:30', '오전 11:00~오후 1:00']);
  function past(e, h, m) { return L.eventPast(e, new Date(2026, 11, 28, h, m)); }
  assert.deepEqual([past({ time: '14:00', end: '15:30' }, 15, 29), past({ time: '14:00', end: '15:30' }, 15, 30), past({ time: '14:00' }, 14, 59), past({ time: '14:00' }, 15, 0)], [false, true, false, true]);
});
test('한 달 달력은 일요일부터 시작하고 다른 달은 비운다', function () {
  var dec = L.monthWeeks(2026, 11), feb = L.monthWeeks(2026, 1), jan = L.monthWeeks(2028, 1);
  assert.deepEqual(dec[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  assert.deepEqual([dec.length, dec[4][4], dec[4][5]], [5, '2026-12-31', null]);
  assert.deepEqual([feb.length, feb[0][0], feb[3][6]], [4, '2026-02-01', '2026-02-28']);
  assert.equal([].concat.apply([], jan).filter(Boolean).length, 29); assert.equal(L.monthWeeks(2026, 7).length, 6);
});
