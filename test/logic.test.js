'use strict';
var test = require('node:test'), assert = require('node:assert'), L = require('../logic.js');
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
test('날짜가 바뀌면 체크를 비우고 지난 할 일만 지운다', function () {
  var s = L.defaults();
  L.rollOver(s, MON); L.toggle(s, 't1');
  assert.equal(L.rollOver(s, MON), false);
  assert.deepEqual(s.checks.ids, ['t1']);
  s.tasks.push({ id: 'old', title: 'a', days: [], date: '2026-12-28' }, { id: 'new', title: 'b', days: [], date: '2026-12-29' });
  assert.equal(L.rollOver(s, new Date(2026, 11, 29, 0, 0)), true);
  assert.deepEqual(s.checks, { date: '2026-12-29', ids: [] });
  assert.deepEqual(s.tasks.slice(4).map(function (t) { return t.id; }), ['new']);
});
test('체크와 취소가 진행 상황에 반영된다', function () {
  var s = L.defaults(); L.rollOver(s, MON);
  assert.equal(L.toggle(s, 't1'), true);
  assert.deepEqual(L.progress(s, MON), { total: 4, done: 1, left: 3 });
  assert.equal(L.toggle(s, 't1'), false);
  assert.equal(L.progress(s, MON).done, 0);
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
test('깨진 저장값을 정리한다', function () {
  assert.equal(L.normalize(null).tasks.length, 4);
  assert.equal(L.normalize({ tasks: [] }).tasks.length, 0);
  var s = L.normalize({ tasks: [null, { id: 1, title: 'a', days: [1] }, { id: 2 }], settings: { depart: '99:99' }, checks: 3 });
  assert.equal(s.tasks.length, 1); assert.equal(s.settings.depart, '08:50'); assert.deepEqual(s.checks.ids, []);
});
test('1판 설정은 학교로 옮기고 이후 고른 값은 유지한다', function () {
  var old = L.defaults(); old.version = 1; old.settings.place = '유치원'; old.settings.depart = '08:20';
  var s = L.normalize(old);
  assert.equal(s.settings.place, '학교'); assert.equal(s.settings.depart, '08:20'); assert.equal(s.tasks.length, 4);
  s.settings.place = '유치원';
  assert.equal(L.normalize(s).settings.place, '유치원');
});
test('미세먼지는 더 나쁜 쪽 등급', function () {
  assert.equal(L.dust(20, 10).label, '좋음'); assert.equal(L.dust(20, 40).label, '나쁨'); assert.equal(L.dust(undefined, 1), null);
});
