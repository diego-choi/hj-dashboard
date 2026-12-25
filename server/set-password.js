'use strict';
/* 부모 비밀번호와 PIN을 정한다. 입력은 화면에 보이지 않는다. 기존 로그인은 모두 풀린다. */
const readline = require('node:readline');
const { Writable } = require('node:stream');
const { openStore } = require('./store.js');
const { hash } = require('./auth.js');

// readline은 입력 줄을 다시 그리며 안내 문구까지 지운다. 출력을 버리는 스트림에 연결해 입력도 숨긴다.
function ask(label) {
  return new Promise((resolve) => {
    const output = new Writable({ write(chunk, enc, done) { done(); } });
    const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
    rl.on('SIGINT', () => { process.stdout.write('\n'); process.exit(130); });
    process.stdout.write(label);
    rl.question('', (v) => { rl.close(); process.stdout.write('\n'); resolve(v); });
  });
}
(async () => {
  if (!process.stdin.isTTY) throw new Error('터미널에서 직접 실행해 주세요.');
  const password = await ask('부모 비밀번호 (10자 이상): ');
  if (password.length < 10 || password.length > 200) throw new Error('비밀번호는 10자 이상이어야 합니다.');
  if (await ask('한 번 더: ') !== password) throw new Error('두 비밀번호가 다릅니다.');
  const pin = await ask('아이 iPad에서 확인할 때 쓸 PIN (숫자 4자리): ');
  if (!/^\d{4}$/.test(pin)) throw new Error('PIN은 숫자 4자리여야 합니다.');
  const store = openStore(process.env.DB_FILE || 'data.db');
  store.set('secrets', { password: await hash(password), pin: await hash(pin) });
  store.dropAllSessions(); store.close();
  console.log('저장했습니다. 모든 기기에서 다시 로그인해 주세요.');
})().catch((e) => { console.error(e.message); process.exit(1); });
