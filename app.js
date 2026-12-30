// 되말해 보기: 화면과 흐름. AI 판정은 judge.js, 코드 확인은 core.js, 받아쓰기는 asr.js.
import { MODELS, loadWebLLM } from './llm.js';
import { splitItems } from './core.js';
import { judgeAll, compareAnswer, askBack } from './judge.js';
import { loadASR, transcribe, startRecording } from './asr.js';
import { EXAMPLES } from './examples.js';
import { DEMO } from './demo.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
MODELS.forEach(m => $('#model').add(new Option(m.label, m.id)));
document.querySelectorAll('input[name=mode]').forEach(r => r.onchange = () => { $('#apiBox').hidden = cfg().mode !== 'api'; });
const cfg = () => document.querySelector('input[name=mode]:checked').value === 'api'
  ? { mode: 'api', base: $('#apiBase').value, key: $('#apiKey').value, model: $('#apiModel').value } : { mode: 'webllm', model: $('#model').value };
const prog = (t, p) => { $('#progressText').textContent = t; $('#runProg').textContent = t; if (p != null) $('#progress').value = p; };
const log = (k, t) => { const li = document.createElement('li'); li.className = k === 'sub' ? 'sub' : k === 'err' ? 'err' : ''; li.textContent = (k === 'ai' ? 'AI · ' : k === 'code' ? '코드 · ' : '') + t; $('#log').append(li); $('#log').scrollTop = $('#log').scrollHeight; };

EXAMPLES.forEach(ex => { const b = document.createElement('button'); b.textContent = '견본: ' + ex.title.replace(/\s*\(.*\)/, ''); b.onclick = () => { $('#notice').value = ex.text; $('#notice').dispatchEvent(new Event('input')); log('code', `견본 불러옴 — 출처 ${ex.source}`); }; $('#exampleBtns').append(b); });
$('#notice').addEventListener('input', () => { $('#items').value = splitItems($('#notice').value).join('\n'); });
const items = () => $('#items').value.split('\n').map(s => s.trim()).filter(Boolean);
$('#hide').onclick = () => { document.body.classList.toggle('hidden-paper'); $('#hide').textContent = document.body.classList.contains('hidden-paper') ? '안내문 보이기' : '안내문 가리기'; };

async function ready() {
  const c = cfg();
  if (c.mode === 'webllm') await loadWebLLM(c.model, prog);
  return c;
}

// 녹음 버튼: 누르면 녹음, 다시 누르면 받아쓰기 후 target 칸에 붙인다
function recorder(btn, state, target) {
  let stop = null;
  btn.onclick = async () => {
    try {
      if (!stop) { stop = await startRecording(); if (cfg().mode === 'webllm') ready().catch(() => {});  // 말하는 동안 판정 모델을 미리 받음
        btn.classList.add('on'); btn.textContent = '■ 녹음 끝내기'; state.textContent = '듣고 있습니다…' + (cfg().mode === 'webllm' ? ' (그동안 판정 AI를 준비합니다. 처음 한 번만 내려받습니다)' : ''); return; }
      const blob = await stop(); stop = null; btn.classList.remove('on'); btn.textContent = '● 다시 녹음'; btn.disabled = true;
      state.textContent = '받아쓰기 모델 준비 중…'; await loadASR(t => state.textContent = t);
      state.textContent = '받아쓰는 중…'; const text = await transcribe(blob);
      target.value = text; state.textContent = 'AI(Whisper)가 받아썼습니다. 틀린 글자는 고치세요.';
    } catch (e) { state.textContent = '녹음·받아쓰기 실패: ' + e.message + ' (글로 써도 됩니다)'; stop = null; btn.classList.remove('on'); }
    btn.disabled = false;
  };
}
recorder($('#rec'), $('#recState'), $('#said'));
$('#rec').addEventListener('click', () => { if (!document.body.classList.contains('hidden-paper')) $('#hide').click(); });  // 녹음을 시작하면 안내문을 저절로 가림

const NAME = { ok: '맞게 기억', wrong: '다르게 기억', missing: '안 말함' };
let current = null;
// 어긋난 곳 강조: AI가 짚은 구절이 문장 일부면 그 구절, 아니면 코드가 찾은 어긋난 숫자
const mark = (t, p, num) => { p = p && p.length < t.length * 0.8 && t.includes(p) ? p : num; return p && t.includes(p) ? t.split(p).map(esc).join(`<mark>${esc(p)}</mark>`) : esc(t); };
function render() {
  const { its, res } = current, cnt = { ok: 0, wrong: 0, missing: 0 }; res.forEach(r => cnt[r.label]++);
  $('#summary').innerHTML = `<p style="font-size:20px;margin:0 0 12px"><b>${its.length}개 항목 중 ${cnt.ok}개 맞게 기억</b> · <span style="color:var(--red)">다르게 기억 ${cnt.wrong}</span> · 안 말함 ${cnt.missing}</p><p class="muted" style="font-size:14px;margin:0 0 12px;width:100%">"맞게 기억"은 말한 부분이 원문과 맞다는 뜻입니다. 한 항목에서 일부만 말했을 수 있으니 원문도 함께 읽으세요.</p>`;
  const order = ['wrong', 'missing', 'ok'];
  $('#results').innerHTML = its.map((t, i) => ({ t, i, r: res[i] })).sort((a, b) => order.indexOf(a.r.label) - order.indexOf(b.r.label)).map(({ t, i, r }) => `
    <div class="card ${r.label}"><header><span class="verdict">${NAME[r.label]}</span> ${i + 1}번 항목${r.label === 'ok' && r.check ? ' <b class="check">직접 확인하세요</b>' : ''}${r.retried ? ' <small>(다시 말해서 판정)</small>' : ''}</header>
      <div class="pair"><div><b>안내문 원문</b>${mark(t, r.src, r.numItem)}</div><div>${r.asked ? `<b>AI가 물은 것</b>${esc(r.asked)}` : ''}<b>내가 한 말</b>${r.said ? mark(r.said, r.mine, r.numSaid) : '<span class="muted">이 항목 이야기는 없었습니다</span>'}</div></div>
      ${r.label === 'wrong' && r.diff ? `<div class="diff">AI가 본 다른 점: ${esc(r.diff)}${r.full && r.full !== r.diff && !r.diff.startsWith('원문은') ? `<details><summary>AI 설명 전체</summary>${esc(r.full)}</details>` : ''}</div>` : ''}
      ${(r.code || []).map(c => `<div class="codeNote">코드 · ${esc(c)}</div>`).join('')}
      ${r.label !== 'ok' ? `<button class="mini" data-retry="${i}">이 항목만 다시 말해 보기</button><div class="retry" id="retry${i}" hidden></div>` : ''}
    </div>`).join('');
  document.querySelectorAll('[data-retry]').forEach(b => b.onclick = () => retry(+b.dataset.retry));
}

// 틀리거나 빠진 항목: AI가 확인 질문을 만들고, 답을 듣고 그 항목만 다시 판정
async function retry(i) {
  const box = $('#retry' + i); box.hidden = false; box.innerHTML = '<p>AI가 질문을 만드는 중…</p>';
  box.closest('.card').classList.add('asking');  // 답하는 동안 이 카드의 원문·다른 점을 가림
  let c, q;
  try { c = await ready(); q = await askBack(c, current.its[i], current.res[i].src); }
  catch (e) { box.innerHTML = `<p class="err">질문을 만들지 못했습니다: ${esc(e.message)}</p>`; box.closest('.card').classList.remove('asking'); return; }
  box.innerHTML = `<p>${esc(q)}</p><div class="row"><button id="rr${i}">● 녹음 시작</button><span class="muted" id="rs${i}"></span></div><textarea id="ra${i}" placeholder="말하거나 글로 답하세요"></textarea><div class="row"><button id="rj${i}">답 확인</button></div>`;
  recorder($('#rr' + i), $('#rs' + i), $('#ra' + i));
  $('#rj' + i).onclick = async () => {
    const said = $('#ra' + i).value.trim(); if (!said) return;
    $('#rj' + i).disabled = true; log('ai', `${i + 1}번 항목 다시 판정`);
    let r;
    try { r = await compareAnswer(c, current.its[i], q, said); }
    catch (e) { log('err', '오류: ' + e.message); $('#rj' + i).disabled = false; return; }
    const how = { code: '코드가 숫자를', ai: 'AI가 뜻을', both: '코드가 숫자를, AI가 뜻을' }[r.by];
    current.res[i] = { ...r, asked: q, said, code: [`다시 말하기: AI가 원문에서 뽑은 정답 "${r.part}"과 ${how} 비교했습니다`], retried: true }; log('sub', `${i + 1}번 항목: ${NAME[r.label]}`); render();
  };
}

// 모델을 받지 않고 보는 예시: 시연 때 실제로 나온 판정을 그대로 저장해 둔 것
$('#demo').onclick = () => {
  current = { its: splitItems(EXAMPLES[0].text), res: structuredClone(DEMO.res) };
  $('#demoNote').textContent = `저장해 둔 예시입니다(지금 AI를 돌린 것이 아님). 말한 내용: "${DEMO.said}"`;
  $('#resultBox').hidden = false; render(); $('#resultBox').scrollIntoView({ behavior: 'smooth' });
};

$('#run').onclick = async () => {
  const its = items(), said = $('#said').value.trim();
  if (!its.length || !said) return alert('안내문 항목과 내가 한 말이 둘 다 있어야 합니다.');
  $('#run').disabled = true; $('#log').innerHTML = ''; document.body.classList.add('busy');
  try {
    log('code', `안내문 항목 ${its.length}개, 내가 한 말 ${said.length}자`);
    const c = await ready();
    const res = await judgeAll(c, its, said, log);
    current = { its, res }; $('#demoNote').textContent = ''; $('#resultBox').hidden = false; render(); log('code', '끝. 결과를 아래에서 확인하세요.');
    $('#resultBox').scrollIntoView({ behavior: 'smooth' });
  } catch (e) { log('err', '오류: ' + e.message); }
  $('#run').disabled = false; document.body.classList.remove('busy');
};

// 정확도 측정용: 화면과 똑같은 판정 경로
window.__retell = async (its, said) => (await judgeAll(await ready(), its, said)).map(r => ({ label: r.label, said: r.said, diff: r.diff }));
