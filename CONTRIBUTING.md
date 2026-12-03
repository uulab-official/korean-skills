# Contributing

한국 특화 업무를 독립 설치 가능한 Agent Skill로 제안할 수 있습니다. `skills/kr-<name>/SKILL.md`에 이름과 description, 적용 범위, 입력, 절차, 공식 출처, 결과물 및 예외를 작성합니다.

- catalog.json에 메타데이터를 추가하고 `npm run generate`로 Markdown 목록과 정적 웹사이트를 동기화합니다.
- 실행 스크립트는 스킬 폴더 내에서 독립 실행 가능하게 유지합니다. 합성 입력, 기대 출력, 실패 입력과 회귀 테스트를 함께 추가합니다.
- evals/cases.json에 positive, negative, missing-input, safety 평가 명세를 등록합니다.
- 원문 법령·정책의 적용일과 조회일을 기록하고 실제 고객 정보·토큰은 사용하지 않습니다.
- 외부 코드의 라이선스와 출처를 확인합니다. 외부 변경은 명시적 승인 단계를 둡니다.
- Node.js 22+에서 `npm test` 실행 후 PR을 제출합니다.

기여는 Apache-2.0 라이선스로 제공됩니다. 테스트 통과가 법적 적합성이나 AI 동작 검증을 의미하지는 않습니다.
