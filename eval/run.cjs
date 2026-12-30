// 정확도 측정: 로컬 서버로 앱을 띄우고 되말하기마다 화면과 같은 판정 경로(window.__retell)를 불러 결과를 저장한다.
// 사용: PW=<playwright 경로> PROFILE=<크롬 프로필> node eval/run.cjs <모델id> eval/notices.json <출력.json> [시작 번호] [끝 번호]
const { chromium } = require(process.env.PW || 'playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), [model, inp, out, a = 0, b = 99] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); }).listen(8773);
(async () => {
  const ctx = await chromium.launchPersistentContext(process.env.PROFILE || 'chrome-profile', { headless: false, executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
  const page = await ctx.newPage(); page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.goto('http://localhost:8773/index.html');
  if (model.startsWith('api:')) { await page.check('input[value=api]'); await page.fill('#apiModel', model.slice(4)); } else await page.selectOption('#model', model);
  const N = JSON.parse(fs.readFileSync(inp, 'utf8')).slice(+a, +b), res = [];
  for (const n of N) for (const [ri, rt] of n.retells.entries()) {
    const t0 = Date.now();
    try {
      const r = await page.evaluate(([i, s]) => window.__retell(i, s), [n.items, rt.text]);
      r.forEach((x, ii) => res.push({ id: n.id, ri, ii, gold: rt.labels[ii], pred: x.label, said: x.said, diff: x.diff }));
      console.log(n.id, ri, ((Date.now() - t0) / 1000).toFixed(0) + 's');
    } catch (e) { console.log(n.id, ri, 'ERR', e.message.slice(0, 200)); rt.labels.forEach((g, ii) => res.push({ id: n.id, ri, ii, gold: g, pred: 'error' })); }
  }
  fs.writeFileSync(out, JSON.stringify(res, null, 1)); await ctx.close(); srv.close();
})();
