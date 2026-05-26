// tests/test-config.js
const { DEFAULT_CONFIG, EDUCATION_LEVELS, serializeConfig, deserializeConfig, validateConfig } = require('../resume-screener.user.js');

test('deserialize merges with defaults', () => {
  const partial = { apiKey: 'my-key' };
  const str = JSON.stringify(partial);
  const result = deserializeConfig(str);
  assertEqual(result.apiKey, 'my-key', 'apiKey should be overridden');
  assertEqual(result.minYears, DEFAULT_CONFIG.minYears, 'minYears should fallback to default');
  assertEqual(result.maxYears, DEFAULT_CONFIG.maxYears, 'maxYears should fallback to default');
  assertEqual(result.requiredEducation, DEFAULT_CONFIG.requiredEducation, 'requiredEducation should fallback to default');
});

test('deserialize handles invalid JSON', () => {
  const result = deserializeConfig('not-json');
  assertEqual(result.apiKey, DEFAULT_CONFIG.apiKey, 'apiKey should fallback to default on invalid JSON');
  assertEqual(result.minYears, DEFAULT_CONFIG.minYears, 'minYears should fallback to default on invalid JSON');
});

test('serialize roundtrip', () => {
  const config = { ...DEFAULT_CONFIG, apiKey: 'roundtrip-key', minYears: 3 };
  const str = serializeConfig(config);
  const result = deserializeConfig(str);
  assertEqual(result.apiKey, 'roundtrip-key', 'apiKey should survive roundtrip');
  assertEqual(result.minYears, 3, 'minYears should survive roundtrip');
});

test('validate detects empty apiKey', () => {
  const errors = validateConfig({ ...DEFAULT_CONFIG, apiKey: '' });
  assertTrue(errors.length > 0, 'should have errors');
  assertIncludes(errors.join(','), 'API Key', 'error should mention API Key');
});

test('validate detects negative minYears', () => {
  const errors = validateConfig({ ...DEFAULT_CONFIG, minYears: -1 });
  assertTrue(errors.length > 0, 'should have errors');
  assertIncludes(errors.join(','), 'minYears', 'error should mention minYears');
});

test('validate detects inconsistent maxYears', () => {
  const errors = validateConfig({ ...DEFAULT_CONFIG, minYears: 5, maxYears: 3 });
  assertTrue(errors.length > 0, 'should have errors');
  assertIncludes(errors.join(','), 'maxYears', 'error should mention maxYears');
});

test('validate passes valid config', () => {
  const errors = validateConfig({ ...DEFAULT_CONFIG, apiKey: 'valid-key' });
  assertEqual(errors.length, 0, 'valid config should have no errors');
});
