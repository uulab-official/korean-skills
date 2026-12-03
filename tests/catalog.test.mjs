import test from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../scripts/validate.mjs';
const skill={name:'kr-example',description:'예제',sources:['https://www.gov.kr/']};
const sample='---\nname: kr-example\ndescription: "예제"\n---\n## 입력\n## 수행 절차\n## 공식 확인 시작점\n## 결과물\n## 검증 및 예외\n';
test('accepts valid skill',()=>assert.deepEqual(validate([skill],()=>sample,['kr-example']),[]));
test('rejects missing and extra folders',()=>assert.ok(validate([skill],()=>null,['kr-extra']).length>=2));
test('rejects duplicate names',()=>assert.ok(validate([skill,skill],()=>sample,['kr-example']).some(x=>x.includes('Duplicate'))));
test('rejects wrong metadata',()=>assert.ok(validate([skill],()=>sample.replace('kr-example','bad'),['kr-example']).length>0));
