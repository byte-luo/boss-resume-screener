// tests/test-parser.js
const { parseAIResponse } = require('../resume-screener.user.js');

test('parse valid JSON inside markdown code block', () => {
  const raw = '```json\n{"worth_viewing": true, "reason": "匹配", "concerns": ""}\n```';
  const result = parseAIResponse(raw);
  assertEqual(result.worth_viewing, true, 'worth_viewing should be true');
  assertEqual(result.reason, '匹配', 'reason should be extracted');
});

test('parse JSON inside markdown without json label', () => {
  const raw = '```\n{"worth_viewing": false, "reason": "不匹配", "concerns": "技能不足"}\n```';
  const result = parseAIResponse(raw);
  assertEqual(result.worth_viewing, false, 'worth_viewing should be false');
  assertEqual(result.reason, '不匹配', 'reason should be extracted');
  assertEqual(result.concerns, '技能不足', 'concerns should be extracted');
});

test('parse plain JSON string', () => {
  const raw = '{"worth_viewing": true, "reason": "合适", "concerns": ""}';
  const result = parseAIResponse(raw);
  assertEqual(result.worth_viewing, true, 'worth_viewing should be true');
  assertEqual(result.reason, '合适', 'reason should be extracted');
});

test('return fallback on invalid non-JSON text', () => {
  const raw = '这不是JSON';
  const result = parseAIResponse(raw);
  assertEqual(result.worth_viewing, false, 'fallback worth_viewing should be false');
  assertIncludes(result.reason, 'AI返回格式异常', 'fallback reason should mention format error');
  assertEqual(result.concerns, '', 'fallback concerns should be empty');
});

test('return fallback when worth_viewing field is missing', () => {
  const raw = '```json\n{"reason": "不知道"}\n```';
  const result = parseAIResponse(raw);
  assertEqual(result.worth_viewing, false, 'fallback worth_viewing should be false');
  assertIncludes(result.reason, 'AI返回格式异常', 'fallback reason should mention format error');
});
