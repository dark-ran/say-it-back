import assert from 'node:assert/strict';
import { splitItems, numbers, numberMismatch, grounded, splitSpoken, maskNumbers, alignClaims, usableQuestion, showNum, wrongNum } from '../core.js';
const items = splitItems('검사 안내\n1. 전날 저녁은 7시 전에 흰죽을 드십시오. 자정 이후 금식합니다.\n- 신분증을 지참하세요.\n※ 생리 중이면 검사가 불가능합니다.');
assert.deepEqual(items, ['전날 저녁은 7시 전에 흰죽을 드십시오.', '자정 이후 금식합니다.', '신분증을 지참하세요.', '생리 중이면 검사가 불가능합니다.']);
assert.deepEqual(numbers('저녁 7시 전에'), [{ n: 19, u: '시' }]);
assert.deepEqual(numbers('열두 시 넘으면'), [{ n: 12, u: '시' }]);
assert.deepEqual(numbers('십오 분마다 네 번'), [{ n: 15, u: '분' }, { n: 4, u: '회' }]);
assert.deepEqual(numbers('생수 1리터를'), [{ n: 1, u: 'L' }]);
assert.deepEqual(numbers('병원에 오시면'), []);
assert.ok(numberMismatch('저녁식사는 7시 전에 흰죽을 드세요', '흰죽은 아홉 시 전에만 먹으면 돼'));
assert.equal(numberMismatch('저녁식사는 7시 전에 흰죽을 드세요', '저녁 일곱 시 전에 죽 먹고'), null);
assert.equal(numberMismatch('자정 12시 이후 금식', '밤 열두 시 넘으면 굶어'), null);
assert.equal(numberMismatch('15분 간격으로 네 번', '약은 다 먹어야 돼'), null);
assert.ok(numberMismatch('15분 간격으로 4번 나누어', '30분마다 마셔'));
assert.ok(numberMismatch('저녁식사는 7시 전에 흰죽을 드시고 자정 12시 이후 금식', '흰죽은 아홉 시 전에, 밤 열두 시부터 굶어요'));  // 12가 겹쳐도 9시를 잡음
assert.ok(grounded('흰죽 아홉 시 전에', '전날 저녁은 흰죽 먹는데 아홉 시 전에만 먹으면 되고'));
assert.ok(!grounded('혈압약은 먹어도 된다', '전날 저녁은 흰죽 먹는데'));
assert.deepEqual(splitSpoken('음, 그러니까 전날은 죽 먹고, 밤에는 굶어요. 약은 네 번.'), ['그러니까 전날은 죽 먹고', '밤에는 굶어요.', '약은 네 번.']);
assert.deepEqual(splitItems('오전 5시 이후에는 절대 금식하십시오. (물, 약 포함) (단, 혈압 약만 제외)'), ['오전 5시 이후에는 절대 금식하십시오. (물, 약 포함) (단, 혈압 약만 제외)']);
assert.equal(maskNumbers('저녁식사는 7시 전에 드시고 자정 12시 이후 금식인가요?', '저녁식사는 반찬없이 7시 전에 흰죽을 드시고 자정 12시 이후 금식'), '저녁식사는 몇 시 전에 드시고 자정 몇 시 이후 금식인가요?');
assert.equal(maskNumbers('15분 간격으로 네 번에 나눠 마시나요?', '15분 간격으로 네번에 나누어 모두 복용'), '몇 분 간격으로 몇 번에 나눠 마시나요?');
assert.equal(maskNumbers('물은 2L 드세요?', '저녁 7시'), '물은 2L 드세요?');
assert.deepEqual(numbers('물은 500밀리만'), [{ n: 500, u: 'mL' }]);
{ // AI가 말을 뒤집어 옮겨도 카드에는 받아쓰기 그대로 나와야 한다
  const said = '저녁은 일곱 시 되기 전에 죽 먹고 시험장은 수험표에 뭐라 적혔든 가까운 데 가서 보면 되고 서류는 나중에 내요';
  const seg = alignClaims(['저녁은 17시 전에 죽을 먹는다', '시험장은 수험표에 적힌 장소로 가면 된다', '서류는 나중에 낸다'], said);
  assert.equal(seg.join(' '), said); assert.equal(seg[1], '시험장은 수험표에 뭐라 적혔든 가까운 데 가서 보면 되고');
}
assert.ok(numberMismatch('오전 5시 이후 금식', '오후 다섯 시부터 굶어요'));  // 양쪽 다 오전·오후를 말하면 구분
assert.equal(numberMismatch('오전 5시 이후 금식', '새벽 다섯 시부터 굶어요'), null);
assert.equal(numberMismatch('오후 7시까지', '일곱 시까지'), null);
assert.deepEqual(splitItems('검사 전날 저녁은 7시 전에 흰죽을\n드시고 자정부터 금식합니다.\n서류는\n1. 신분증을 지참하세요.'), ['검사 전날 저녁은 7시 전에 흰죽을 드시고 자정부터 금식합니다.', '신분증을 지참하세요.']);
assert.equal(splitItems('반드시 컬러프린터로 인쇄, 축소·확대 절대 불가\n서명은 검은펜으로 직접 기재').length, 2);
assert.equal(showNum([7, 24, 19], '시'), '7시·자정·오후 7시');
assert.deepEqual(wrongNum('저녁은 7시 전에 드시고 자정 12시 이후 금식', '저녁은 9시 전에 먹어요', "'7시 전에'가 '9시 전에'로"), { numSaid: '9시', numItem: '7시' });
const wine = '조제한 약 1L를 1시간 동안 15분 간격으로 네번에 나누어 모두 복용합니다.';
assert.ok(!usableQuestion('조제한 약 1L를 1시간 동안 몇 분 간격으로 네 번에 나누어 모두 복용합니까?', wine));  // 원문을 그대로 읊은 질문
assert.ok(!usableQuestion('조제한 약은 나누어 마십니다.', wine)); assert.ok(usableQuestion('조제한 약은 몇 분 간격으로 마셔야 하나요?', wine));
assert.ok(!usableQuestion('대변을 채취해야 하는 이유는 무엇인가요?', wine));
console.log('core 시험 통과');
