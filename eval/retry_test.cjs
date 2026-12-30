// 다시 말하기(질문 만들기·답 판정) 단독 시험: 맞는 답·틀린 답 3쌍 + 숫자는 같고 뜻이 뒤집힌 답 1개(기대: 맞음, 틀림, 틀림 / 맞음, 틀림 / 맞음, 틀림). 사용: node eval/retry_test.cjs <저장소 폴더> (playwright·WebGPU 크롬 필요)
const { chromium } = require(process.env.PW || 'playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.argv[2];
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': p.endsWith('.html') ? 'text/html' : 'text/javascript' }); r.end(d); }); }).listen(8774);
(async () => {
  const ctx = await chromium.launchPersistentContext(process.env.PROFILE || 'chrome-profile', { headless: false, executablePath: '/opt/google/chrome/chrome', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://localhost:8774/index.html');
  const out = await p.evaluate(async () => {
    const L = await import('./llm.js'), J = await import('./judge.js'); const cfg = { mode: 'webllm', model: 'Qwen3.5-4B-q4f32_1-MLC' }; await L.loadWebLLM(cfg.model);
    const cases = [
      ['저녁식사는 반찬없이 7시 전에 흰죽(잡곡, 호두, 잣, 깨 제외)을 드시고 자정 12시 이후 금식하여 주십시오.', "시간 차이: 원문 '7시 전에' vs 기억 '9시 전에'", ['아, 저녁은 7시 전에 흰죽만 먹어야 해요.', '저녁은 9시 전에 먹으면 돼요.', '저녁은 7시 넘어서 먹고, 밤 12시까지는 먹어도 돼요.']],
      ['약 복용 중 구토가 심한 경우는 복용을 중단하시고 건강의학센터로 문의하시기 바랍니다.', '이 항목을 말하지 않음', ['토하는 게 심하면 약을 그만 먹고 건강의학센터에 전화해서 물어봐요.', '토할 것 같아도 끝까지 다 마셔요.']],
      ['A제(1포)와 B제(1포)를 1L통에 넣은 후, 생수 1L를 표시선까지 채운 다음 뚜껑을 닫고 완전히 녹을 때까지 흔들어 줍니다.', '생수 양이 다름', ['생수 1리터를 선까지 채워서 흔들어요.', '물은 500밀리만 부어요.']]];
    const res = [];
    for (const [item, diff, answers] of cases) { const q = await J.askBack(cfg, item, diff); for (const a of answers) { const r = await J.compareAnswer(cfg, item, q, a); res.push({ q, a, ...r }); } }
    return res;
  });
  out.forEach(r => console.log(JSON.stringify(r)));
  await ctx.close(); srv.close();
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
