// 코드가 맡는 일: 안내문을 항목으로 나누기, 숫자·시각 뽑아 대조하기, AI가 옮긴 말이 실제 받아쓰기에 있는지 확인하기.
const NATIVE = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12, 스무: 20 };
const SINO = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const UNIT = '시간|시|분|초|일|주|개월|달|년|회|번|포|봉|알|정|개|잔|컵|밀리리터|밀리|리터|L|ml|mL|cc|원|세|살|장|층|kg|g|cm|%';

export function splitItems(text) {
  const out = [];
  // PDF에서 옮긴 글처럼 줄이 조사·쉼표에서 끊겼으면 다음 줄과 잇는다
  for (let line of text.replace(/\r/g, '').replace(/(을|를|은|는|에|의|로|및|또는|와|과|하여|하고|,)[ \t]*\n(?=[ \t]*[가-힣(\d])(?![ \t]*\d+[.)])/g, '$1 ').split('\n')) {
    line = line.replace(/^\s*([-•·○●■□▶※*]|\d+[.)]|[①-⑳]|[가-하][.)])\s*/, '').trim();
    if (!line || (line.length <= 14 && /(안내|사항|방법|준비|목록|절차|순서|안내문)$/.test(line))) continue;  // 짧은 제목 줄은 항목이 아님
    for (const s of line.split(/(?<=(?:다|요|오|죠|음|함|것)[.!])\s+/)) {
      const t = s.trim();
      if (/^[(（]/.test(t) && out.length) out[out.length - 1] += ' ' + t;  // "(물, 약 포함)" 같은 괄호 덧붙임은 앞 항목에 붙인다
      else if (t.length >= 5 && /[가-힣]/.test(t)) out.push(t);
    }
  }
  return out;
}

function sinoNum(w) {  // 십이 → 12, 삼십 → 30, 오 → 5
  let n = 0, cur = 0;
  for (const ch of w) { if (ch === '십') { n += (cur || 1) * 10; cur = 0; } else if (SINO[ch]) cur = SINO[ch]; else return null; }
  return n + cur;
}

const spaced = t => t.replace(/(두|세|네|다섯|여섯)번(?!째)/g, '$1 번');  // "네번" → "네 번"("한번"은 부사로도 쓰여 뺌)
// 숫자+단위 목록. "열두 시"·"십오 분"·"12시"·"1L" 모두 {n, u}로.
export function numbers(text) {
  const out = [], t = spaced(text.replace(/,(?=\d{3})/g, ''));
  const re = new RegExp(`(\\d+(?:\\.\\d+)?|열한|열두|스무|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열|[일이삼사오육칠팔구십]+)\\s*(${UNIT})(?![가-힣]{0,0}[a-z])`, 'g');
  let m;
  while ((m = re.exec(t))) {
    const w = m[1]; let n = /^\d/.test(w) ? parseFloat(w) : NATIVE[w] ?? sinoNum(w);
    if (n == null) continue;
    // 한글 수사는 "오시면"·"세요"처럼 낱말 일부일 수 있어 앞뒤가 띄어 쓴 것("열두 시")만 받는다
    const prev = t[m.index - 1];
    if (!/^\d/.test(w) && ((prev && /[가-힣]/.test(prev)) || !/\s/.test(m[0].slice(w.length, w.length + 1)))) continue;
    let u = m[2].replace(/^(리터)$/, 'L').replace(/^ml$/i, 'mL').replace(/^cc$/, 'mL').replace(/^밀리(리터)?$/, 'mL').replace(/^살$/, '세').replace(/^번$/, '회').replace(/^달$/, '개월');
    if (u === '시' && /오후|저녁|밤/.test(t.slice(Math.max(0, m.index - 6), m.index)) && n < 12) n += 12;
    if (u === '시' && /자정/.test(t.slice(Math.max(0, m.index - 6), m.index))) n = 24;
    const am = u === '시' && /오전|새벽|아침/.test(t.slice(Math.max(0, m.index - 6), m.index));
    out.push(am ? { n, u, am } : { n, u });
  }
  if (/자정/.test(t) && !out.some(x => x.u === '시' && x.n === 24)) out.push({ n: 24, u: '시' });
  return out;
}

// 메모 표시용: 24시는 "자정", 13~23시는 "오후 N시"
export const showNum = (ns, u) => ns.map(n => (u !== '시' ? n + u : n === 24 ? '자정' : n > 12 ? `오후 ${n - 12}시` : n + '시')).join('·');

// 강조할 숫자: 말에만 있는 숫자와, AI 설명에 나온 원문 숫자(하나로 정해질 때만)
export function wrongNum(item, said, diff) {
  const re = new RegExp(`\\d+(?:\\.\\d+)?\\s*(?:${UNIT})`, 'g'), parts = t => (t.match(re) || []).map(x => ({ x, v: numbers(x)[0] })).filter(p => p.v);
  const a = parts(item), b = parts(said), only = (p, q) => p.filter(x => !q.some(y => sameNum(x.v, y.v)));
  const s = only(b, a), i = only(a, b).filter(x => (diff || '').includes(x.x));
  return { ...(s.length === 1 && { numSaid: s[0].x }), ...(i.length === 1 && { numItem: i[0].x }) };
}

// 시각은 양쪽 다 오전·오후를 알 수 있을 때만 구분하고, 한쪽이라도 모르면 12시간으로 비교("저녁 7시"와 "7시"는 같음)
export function sameNum(a, b) {
  if (a.u !== b.u) return false;
  const known = x => x.am || x.n > 12;
  return a.u !== '시' || (known(a) && known(b)) ? a.n === b.n : a.n % 12 === b.n % 12;
}

// 원문과 말에서 같은 단위 숫자가 둘 다 있는데 하나도 안 겹치면 어긋남. 반환: null(판단 안 함) 또는 {item:[..], said:[..]}
export function numberMismatch(item, said) {
  const a = numbers(item), b = numbers(said);
  for (const u of new Set(a.map(x => x.u))) {
    const an = a.filter(x => x.u === u), bn = b.filter(x => x.u === u);
    if (bn.some(x => !an.some(y => sameNum(x, y)))) return { unit: u, item: an.map(x => x.n), said: bn.map(x => x.n) };
  }
  return null;
}

// "9 시"·"15 분"처럼 숫자와 단위 사이 띄어쓰기를 붙인다(받아쓰기·AI 출력 표시용)
export const tidyNum = s => String(s).replace(/(\d)\s+(?=(시간|시|분|초|일|주|개월|번|회|포|개|잔|리터|L|mL|ml))/g, '$1');

// 질문 속 숫자 중 원문에 있는 것(정답일 수 있는 것)을 "몇"으로 가린다: "7시 전에" → "몇 시 전에", "네 번에" → "몇 번에"
export function maskNumbers(q, item) {
  const has = r => numbers(item).some(x => sameNum(x, r));
  return spaced(q).replace(new RegExp(`(\\d+(?:\\.\\d+)?\\s*|(?<![가-힣])[가-힣]{1,3}\\s)(${UNIT})`, 'g'), (m, n, u) => { const r = numbers(m)[0]; return r && has(r) ? `몇 ${u}` : m; });
}

// 다시 묻는 질문으로 쓸 수 있는지: 물음표로 끝나는 한 문장이고, 이유를 묻지 않고(원문에 답이 없음), 원문을 거의 그대로 읊지 않아야 한다
export function usableQuestion(q, item) {
  if (!/\?$/.test(q) || q.length > 80 || /[.?!]\s|이유|왜 /.test(q)) return false;
  const a = bigrams(item), b = bigrams(q); let hit = 0; for (const g of a) if (b.has(g)) hit++;
  return hit / Math.max(1, a.size) < 0.6;
}

// AI가 실패했을 때 쓰는 말 나누기: 마침표·물음표·쉼표·"~고," 경계에서 자름
export const splitSpoken = t => t.split(/(?<=[.?!])\s+|,\s*/).map(s => s.trim()).filter(s => s.length >= 4);

const bigrams = s => { const t = s.replace(/[\s.,!?~"'“”‘’…]/g, ''); const g = new Set(); for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2)); return g; };
// AI가 옮겨 적은 말이 실제 받아쓰기에서 왔는지: 글자쌍이 절반 이상 받아쓰기에 있어야 인정
export function grounded(quote, transcript) {
  const q = bigrams(quote), t = bigrams(transcript);
  if (!q.size) return false;
  let hit = 0; for (const g of q) if (t.has(g)) hit++;
  return hit / q.size >= 0.5;
}

// AI가 나눈 문장은 사용자의 말을 바꿔 쓰거나 뒤집을 수 있다. AI 문장은 "어디서 끊을지"로만 쓰고, 받아쓰기를 같은 순서의 구간으로 잘라 그대로 돌려준다.
export function alignClaims(claims, transcript) {
  const w = transcript.trim().split(/\s+/), n = w.length, k = Math.min(claims.length, n), cg = claims.map(bigrams);
  const sim = (a, b, c) => { const g = bigrams(w.slice(a, b).join(' ')); let h = 0; for (const x of g) if (cg[c].has(x)) h++; return 2 * h / Math.max(1, g.size + cg[c].size); };
  const end = w.map(x => (/[,.?!]$/.test(x) ? 0.25 : /(고|요|데|며|돼|다|니까)$/.test(x) ? 0.15 : 0));  // 말이 끊기는 자리에서 자르기를 우선
  const best = Array.from({ length: k + 1 }, () => Array(n + 1).fill(-1)), from = best.map(r => r.slice()); best[0][0] = 0;
  for (let c = 1; c <= k; c++) for (let b = c; b <= n - (k - c); b++) for (let a = c - 1; a < b; a++) {
    if (best[c - 1][a] < 0) continue;
    const v = best[c - 1][a] + sim(a, b, c - 1) + end[b - 1]; if (v > best[c][b]) { best[c][b] = v; from[c][b] = a; }
  }
  const out = []; for (let c = k, b = n; c > 0; c--) { const a = from[c][b]; out.unshift(w.slice(a, b).join(' ')); b = a; }
  return out;
}

// 코드만 기준선: 글자쌍 겹침 비율로 ok/wrong/missing (AI와 비교용)
export function overlapBaseline(item, said, lo = 0.05, hi = 0.1) {
  const a = bigrams(item), b = bigrams(said); let hit = 0; for (const g of a) if (b.has(g)) hit++;
  const s = hit / Math.max(1, a.size); return s >= hi ? 'ok' : s >= lo ? 'wrong' : 'missing';
}
