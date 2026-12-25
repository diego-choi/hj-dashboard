(function () {
  'use strict';
  var $ = window.UI.$, saving = false;
  function fail(text) { $('error').textContent = text; $('error').hidden = false; }
  $('setupForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (saving) return;
    if ($('password').value !== $('again').value) { fail('두 비밀번호가 달라요.'); return; }
    saving = true;
    window.Net.post('/api/setup', { password: $('password').value, pin: $('pin').value }).then(function () { location.href = './'; }, function (err) { saving = false; fail(err.message); });
  });
})();
