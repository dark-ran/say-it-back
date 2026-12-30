// 코드가 맡는 일: 안내문을 항목으로 나누기, 숫자·시각 뽑아 대조하기, AI가 옮긴 말이 실제 받아쓰기에 있는지 확인하기.
const NATIVE = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12, 스무: 20 };
const SINO = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const UNIT = '시간|시|분|초|일|주|개월|달|년|회|번|포|봉|알|정|개|잔|컵|밀리리터|밀리|리터|L|ml|mL|cc|원|세|살|장|층|kg|g|cm|%';

export function splitItems(text) {
  const out = [];
  for (let line of text.replace(/\r/g, '').split('\n')) {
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

// 숫자+단위 목록. "열두 시"·"십오 분"·"12시"·"1L" 모두 {n, u}로.
export function numbers(text) {
  const out = [], t = text.replace(/,(?=\d{3})/g, '');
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
    out.push({ n, u });
  }
  if (/자정/.test(t) && !out.some(x => x.u === '시' && x.n === 24)) out.push({ n: 24, u: '시' });
  return out;
}

// 원문과 말에서 같은 단위 숫자가 둘 다 있는데 하나도 안 겹치면 어긋남. 반환: null(판단 안 함) 또는 {item:[..], said:[..]}
export function numberMismatch(item, said) {
  const a = numbers(item), b = numbers(said);
  for (const u of new Set(a.map(x => x.u))) {
    const an = a.filter(x => x.u === u).map(x => x.n), bn = b.filter(x => x.u === u).map(x => x.n);
    const norm = n => (u === '시' ? n % 12 || 12 : n);  // 시각은 오전·오후를 빼고도 비교
    if (bn.length && !bn.some(n => an.includes(n)) && !bn.some(n => an.map(norm).includes(norm(n)))) return { unit: u, item: an, said: bn };
  }
  return null;
}

// "9 시"·"15 분"처럼 숫자와 단위 사이 띄어쓰기를 붙인다(받아쓰기·AI 출력 표시용)
export const tidyNum = s => String(s).replace(/(\d)\s+(?=(시간|시|분|초|일|주|개월|번|회|포|개|잔|리터|L|mL|ml))/g, '$1');

// 질문 속 숫자 중 원문에 있는 것(정답일 수 있는 것)을 "몇"으로 가린다: "7시 전에" → "몇 시 전에"
export function maskNumbers(q, item) {
  const keep = new Set(numbers(item).map(x => x.n + x.u));
  return q.replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT})`, 'g'), (m, n, u) => {
    const r = numbers(m)[0]; return r && (keep.has(r.n + r.u) || keep.has((r.n + 12) + r.u)) ? `몇 ${u}` : m;
  });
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

// 코드만 기준선: 글자쌍 겹침 비율로 ok/wrong/missing (AI와 비교용)
export function overlapBaseline(item, said, lo = 0.05, hi = 0.1) {
  const a = bigrams(item), b = bigrams(said); let hit = 0; for (const g of a) if (b.has(g)) hit++;
  const s = hit / Math.max(1, a.size); return s >= hi ? 'ok' : s >= lo ? 'wrong' : 'missing';
}
