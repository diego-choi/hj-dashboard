/* 아이 화면과 부모 페이지가 함께 쓰는 작은 도구 */
(function (root) {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  var timer;
  function toast(msg) {
    $('toast').textContent = msg; $('toast').hidden = false;
    clearTimeout(timer);
    timer = setTimeout(function () { $('toast').hidden = true; }, 3500);
  }
  function img(url, fallback) {
    return '<img src="' + url + '" alt="" crossorigin="anonymous" draggable="false"' + (fallback ? ' data-fallback="' + esc(fallback) + '"' : '') + '>';
  }
  // 이미지를 못 받으면 대신 보여 줄 글자를 쓴다. error 이벤트는 버블링되지 않아 캡처로 잡는다.
  document.addEventListener('error', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'IMG') return;
    var text = el.getAttribute('data-fallback');
    if (!text) { el.style.visibility = 'hidden'; return; }
    var span = document.createElement('span');
    span.className = 'fallback'; span.textContent = text;
    if (el.parentNode) el.parentNode.replaceChild(span, el);
  }, true);
  // selector에 맞는 버튼을 2초 누르고 있으면 fn(버튼)을 부른다. 버튼이 다시 그려져도 동작하도록 문서에서 받는다.
  function hold(selector, fn) {
    var wait = null, el = null;
    function stop() { clearTimeout(wait); wait = null; if (el) el.classList.remove('hold'); el = null; }
    document.addEventListener('pointerdown', function (e) {
      var b = e.target.closest && e.target.closest(selector);
      if (!b) return;
      stop(); el = b; b.classList.add('hold');
      wait = setTimeout(function () { stop(); fn(b); }, 2000);
    });
    document.addEventListener('pointerup', function () { if (wait) toast('2초 동안 꾹 눌러 주세요'); stop(); });
    document.addEventListener('pointercancel', stop);
    document.addEventListener('pointermove', function (e) {
      if (!el) return;
      var r = el.getBoundingClientRect();
      if (e.clientX < r.left - 20 || e.clientX > r.right + 20 || e.clientY < r.top - 20 || e.clientY > r.bottom + 20) stop();
    });
  }
  // 받침에 맞는 조사. josa('꼬부기', '을', '를') → '꼬부기를'
  function josa(name, withEnd, without) {
    var c = name.charCodeAt(name.length - 1) - 0xAC00, end = c >= 0 && c < 11172 ? c % 28 : 0;
    if (withEnd === '으로' && end === 8) end = 0;
    return name + (end ? withEnd : without);
  }
  root.UI = { $: $, esc: esc, toast: toast, img: img, hold: hold, josa: josa };
})(this);
