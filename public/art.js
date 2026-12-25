/* 포켓몬 이미지 주소와 도트 시계. 이미지는 저장소에 넣지 않고 PokeAPI 원본 주소에서 불러온다. */
(function (root) {
  'use strict';

  var INK = '#2b3350';
  var BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';

  // 5x7 도트 숫자
  var DIGITS = {
    0: '01110 11011 11011 11011 11011 11011 01110', 1: '00110 01110 00110 00110 00110 00110 01111',
    2: '01110 11011 00011 00110 01100 11000 11111', 3: '11110 00011 00011 01110 00011 00011 11110',
    4: '00011 00111 01111 11011 11111 00011 00011', 5: '11111 11000 11110 00011 00011 11011 01110',
    6: '01110 11000 11110 11011 11011 11011 01110', 7: '11111 00011 00110 00110 01100 01100 01100',
    8: '01110 11011 11011 01110 11011 11011 01110', 9: '01110 11011 11011 01111 00011 00011 01110',
    ':': '0 1 1 0 1 1 0'
  };
  function clock(text) {
    var x = 1, back = '', front = '';
    text.split('').forEach(function (ch) {
      var rows = DIGITS[ch].split(' ');
      rows.forEach(function (row, y) {
        row.split('').forEach(function (on, i) {
          if (on !== '1') return;
          back += '<rect x="' + (x + i - 0.45) + '" y="' + (y + 0.55) + '" width="1.9" height="2.05"/>';
          front += '<rect x="' + (x + i - 0.02) + '" y="' + (y + 0.98) + '" width="1.04" height="1.04"/>';
        });
      });
      x += rows[0].length + 1.2;
    });
    return '<svg viewBox="0 0 ' + x.toFixed(1) + ' 9" aria-hidden="true"><g fill="' + INK + '">' + back +
      '</g><g fill="#fff">' + front + '</g></svg>';
  }

  root.Art = {
    EMOJI: ['🧼', '👕', '🍚', '🎒', '🚽', '💇', '👟', '🧥', '💧', '📚', '⚽️', '☔️', '💊', '😷', '🎨', '⭐️'],
    clock: clock,
    ball: function (type) { return BASE.replace('pokemon/', 'items/') + { normal: 'poke', super: 'great', master: 'master', hyper: 'ultra', mega: 'cherish' }[type] + '-ball.png'; },
    big: function (id) { return BASE + 'other/official-artwork/' + id + '.png'; },
    small: function (id) { return BASE + id + '.png'; },
    // 제르네아스(716)만 움직이는 그림이 없다.
    moving: function (id) { return id === 716 ? BASE + id + '.png' : BASE + 'versions/generation-v/black-white/animated/' + id + '.gif'; }
  };
})(this);
