// AI가 맡는 일(정확도를 잰 그대로의 지시문): ① 말을 문장으로 나누기 ② 문장마다 어느 항목 이야기인지 고르기 ③ 항목별로 원문과 비교하고 "다르게"만 재확인 ④ 틀린 항목을 다시 묻는 질문 만들기
import { chatJSON } from './llm.js';
import { grounded, numberMismatch, splitSpoken, alignClaims, sameNum, numbers, tidyNum, maskNumbers, usableQuestion, showNum, wrongNum } from './core.js';

const arr = (props, req) => ({ type: 'object', properties: props, required: req });

export async function splitClaims(cfg, said) {
  const j = await chatJSON(cfg, '사람이 기억해서 말한 내용을, 지켜야 할 내용 하나씩 짧은 문장으로 나눈다. 말한 내용만 쓰고 고치거나 보태지 않는다. 군말은 뺀다.', said,
    arr({ claims: { type: 'array', items: { type: 'string' } } }, ['claims']));
  return (j.claims || []).map(s => String(s).trim()).filter(Boolean);
}

export async function mapClaims(cfg, items, claims) {
  const il = items.map((t, i) => `${i + 1}. ${t}`).join('\n'), cl = claims.map((c, i) => `${String.fromCharCode(65 + i)}. ${c}`).join('\n');
  const j = await chatJSON(cfg, '안내문 항목 목록과, 사람이 기억해서 말한 문장 목록이 있다. 말한 문장마다 그 문장이 어느 항목에 대한 이야기인지 항목 번호 하나를 고른다. 뜻이 맞는지는 따지지 말고 무엇에 대한 이야기인지만 본다. 문장이 어떤 경우(상황·조건)에 할 일을 말하면, 같은 경우를 다루는 항목을 고른다. 어느 항목과도 관계없으면 0.',
    `[항목]\n${il}\n\n[말한 문장]\n${cl}`, arr({ map: { type: 'array', items: arr({ s: { type: 'string' }, item: { type: 'integer' } }, ['s', 'item']) } }, ['map']));
  const m = {};
  for (const x of j.map || []) {
    const ci = String(x.s).trim().toUpperCase().charCodeAt(0) - 65;
    if (ci >= 0 && ci < claims.length && x.item >= 1 && x.item <= items.length) (m[x.item - 1] ??= []).push(ci);  // 문장 번호
  }
  return m;
}

export async function compare(cfg, item, said) {
  const j = await chatJSON(cfg, '안내문 원문과 사람이 기억한 말을 비교한다. 시각·날짜·숫자·횟수·조건·대상·해도 됨/하면 안 됨 중 하나라도 원문과 어긋나면 wrong. 원문 내용 중 일부만 말했어도 말한 부분이 맞으면 ok. 원문과 관계없는 이야기가 섞여 있으면 무시한다. 먼저 diff에 다른 점을 적고(없으면 "없음") label을 정한다.',
    `[원문]\n${item}\n\n[기억한 말]\n${said}`, arr({ diff: { type: 'string' }, label: { type: 'string', enum: ['ok', 'wrong'] } }, ['diff', 'label']));
  return { label: j.label === 'ok' ? 'ok' : 'wrong', diff: tidyNum(j.diff || '') };
}

// "다르게"만 한 번 더 확인: 작은 모델은 빠뜨린 것·쉬운 말로 바꾼 것까지 wrong으로 적는 일이 많아, 서로 어긋나는 구절 한 쌍을 실제로 옮겨 쓰게 한다. 못 대면 맞게 말한 것으로 본다
export async function recheck(cfg, item, said) {
  const s = { type: 'string' };
  const j = await chatJSON(cfg, '안내문 원문 한 항목과 사람이 기억해서 한 말이 있다. 한 말에는 다른 항목 이야기나 군말이 섞여 있을 수 있으니, 원문과 같은 일을 다룬 부분만 본다. 원문에 없는 이야기, 원문 내용을 빠뜨린 것, 쉬운 말로 바꾸거나 줄여 말한 것은 어긋난 것이 아니다. 같은 일을 두고 시각·숫자·순서·대상·조건이 다르거나 해도 됨/하면 안 됨이 반대인 것만 어긋난 것이다. 어긋난 원문 구절을 src에, 그 구절과 어긋나는 한 말의 구절을 said에 짧게 옮겨 쓰고(없으면 빈 문자열) conflict를 정한다.',
    `[원문]\n${item}\n\n[한 말]\n${said}`, arr({ src: s, said: s, conflict: { type: 'boolean' } }, ['src', 'said', 'conflict']));
  const src = tidyNum(j.src || '').trim(), mine = tidyNum(j.said || '').trim();
  return { conflict: !!(j.conflict && src && mine), src, mine };  // 구절 쌍을 대지 못하면 어긋난 것으로 치지 않음
}

// 비교 → "다르게"면 재확인
export async function judgeItem(cfg, item, said) {
  const c = await compare(cfg, item, said);
  if (c.label === 'ok') return c;
  const r = await recheck(cfg, item, said);
  if (!r.conflict) return { label: 'ok', diff: '', first: c.diff };
  return { label: 'wrong', src: r.src, mine: r.mine, diff: r.src.length < item.length * 0.8 ? `원문은 "${r.src}", 내 말은 "${r.mine}"` : c.diff.length <= 70 ? c.diff : '위 두 문장의 내용이 서로 어긋납니다', full: c.diff };  // 문장을 통째로 짚었으면 첫 비교의 짧은 설명을, 길면 한 줄로
}

// 다시 말하기 ① 질문 만들기: 어긋난 원문 구절이 답이 되는 질문을 AI가 만들고, 원문 숫자가 들어가면 코드가 "몇"으로 가린다. 원문을 그대로 읊은 질문은 쓰지 않는다
export async function askBack(cfg, item, src) {
  const ans = src || item;
  const j = await chatJSON(cfg, `안내문 항목과 그 안의 정답 구절이 있다. 정답 구절이 답이 되는 짧은 질문 한 문장을 만든다. 정답은 질문에 쓰지 않는다. 존댓말로.
예1) 항목: 빌린 책은 14일 안에 1층 반납함에 넣으십시오. / 정답: 14일 안에 → 빌린 책은 언제까지 반납해야 하나요?
예2) 항목: 우산이 젖은 경우에는 입구의 비닐에 넣고 들어오십시오. / 정답: 우산이 젖은 경우에는 입구의 비닐에 넣고 들어오십시오. → 우산이 젖었으면 어떻게 해야 하나요?`,
    `[항목]\n${item}\n\n[정답 구절]\n${ans}`, arr({ q: { type: 'string' } }, ['q']));
  const q = maskNumbers(tidyNum(j.q || '').trim(), item);
  return usableQuestion(q, item) ? q : `"${maskNumbers(item.split(/\s+/).slice(0, 3).join(' '), item)} …"로 시작하는 안내는 어떻게 하라고 했나요?`;
}

// 다시 말하기 ② 판정: AI가 질문의 정답을 원문에서 짧게 뽑는다. 정답에 숫자가 있으면 코드가 숫자를 대조하고 맞으면 AI가 뜻도 비교, 숫자가 없으면 AI만 비교
export async function compareAnswer(cfg, item, q, said) {
  const j = await chatJSON(cfg, '안내문 원문과 질문이 있다. 원문에 근거해 질문의 정답만 짧게 쓴다(예: "오전 9시까지", "신분증과 수험표").', `[원문]\n${item}\n\n[질문]\n${q}`, arr({ answer: { type: 'string' } }, ['answer']));
  let exp = tidyNum(j.answer || ''); if (!grounded(exp, item)) exp = '';  // "아닙니다"처럼 원문에 없는 답이면 원문 전체와 비교
  const en = numbers(exp), itemN = numbers(item);
  if (en.length && en.every(x => itemN.some(y => y.u === x.u && y.n === x.n))) {  // 정답 숫자가 원문에 있는 숫자일 때만 코드로 판정
    const sn = numbers(said), hit = en.every(x => sn.some(y => sameNum(x, y)));
    if (!hit) return { label: 'wrong', diff: `정답 숫자 ${en.map(x => x.n + x.u).join('·')}, 말한 숫자 ${sn.map(x => x.n + x.u).join('·') || '없음'}`, part: exp, by: 'code' };
    // 숫자가 맞아도 "7시 이후"처럼 뜻이 뒤집히면 wrong. 비교 지시문은 빠진 조건까지 wrong으로 봐서, 정답 조각과 답만 보는 지시문을 따로 씀(질문까지 주면 꼬인 질문에 끌려감)
    const k = await chatJSON(cfg, '짧은 정답과 사람의 답이 있다. 사람의 답에 정답과 같은 뜻의 내용이 들어 있으면 ok. 정답에 없는 내용은 덧붙여도 상관없다. 전/후, 이전/이후, 까지/부터, 해도 됨/하면 안 됨이 정답과 반대면 wrong. 먼저 diff에 다른 점을 적고(없으면 "없음") label을 정한다.',
      `[정답]\n${exp}\n\n[사람의 답]\n${said}`, arr({ diff: { type: 'string' }, label: { type: 'string', enum: ['ok', 'wrong'] } }, ['diff', 'label']));
    return { label: k.label === 'ok' ? 'ok' : 'wrong', diff: tidyNum(k.diff || ''), part: exp, by: 'both' };
  }
  return { ...(await judgeItem(cfg, exp || item, said)), part: exp || item, by: 'ai' };
}

// 전체 판정. log(단계, 글)로 진행을 알린다. 결과: 항목마다 {label: ok|wrong|missing, said, diff, code:[코드 확인 메모]}
export async function judgeAll(cfg, items, transcript, log = () => {}) {
  log('ai', '말을 지켜야 할 내용 한 문장씩으로 나눕니다');
  let claims;
  try { claims = await splitClaims(cfg, transcript); } catch (e) { claims = []; }
  if (!claims.length) { claims = splitSpoken(transcript); log('code', 'AI가 문장을 나누지 못해 코드가 쉼표·마침표로 나눴습니다'); }
  // AI 문장은 뜻이 바뀌었을 수 있어 어느 항목 이야기인지 고를 때만 쓰고, 비교와 화면에는 받아쓰기를 자른 구간을 그대로 쓴다
  const segs = alignClaims(claims, transcript);
  log('code', `AI가 나눈 자리대로 받아쓰기를 ${segs.length}개로 잘랐습니다(말은 고치지 않음)`);
  log('ai', '문장마다 안내문의 어느 항목 이야기인지 고릅니다');
  const m = await mapClaims(cfg, items, claims.slice(0, segs.length));
  const res = [];
  for (const [i, item] of items.entries()) {
    if (!m[i]) { res.push({ label: 'missing', said: '', diff: '', code: [] }); continue; }
    const said = m[i].map(j => segs[j]).join(' / ');
    const c = await judgeItem(cfg, item, said);
    const code = [];
    const nm = numberMismatch(item, said);
    if (nm) code.push(`숫자 확인: 원문 ${showNum(nm.item, nm.unit)} / 말 ${showNum(nm.said, nm.unit)}`);
    if (nm && c.label === 'wrong') Object.assign(c, wrongNum(item, tidyNum(said), c.full));
    if (c.first) log('sub', `${i + 1}번 항목: 처음엔 "다르게"였지만 어긋나는 구절이 없어 "맞게"로 바꿈`);
    res.push({ ...c, said: tidyNum(said), code, check: c.label === 'ok' && !!nm });  // 띄어쓰기 정리는 표시용(판정 입력은 그대로)
    log('sub', `${i + 1}번 항목: ${c.label === 'ok' ? '맞게 말함' : '다르게 말함'}${code.length ? ' · ' + code[0] : ''}`);
  }
  return res;
}
