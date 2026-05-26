// 简易测试运行器（无外部依赖）
const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.log(`  ✗ ${name}`);
    console.log(`    ${err.message}`);
    failed++;
  }
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || 'Assertion failed'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertTrue(value, msg) {
  if (!value) {
    throw new Error(msg || 'Expected true');
  }
}

function assertIncludes(haystack, needle, msg) {
  if (!haystack.includes(needle)) {
    throw new Error(`${msg || 'Includes assertion failed'}: expected to include "${needle}"`);
  }
}

// 暴露全局
global.test = test;
global.assertEqual = assertEqual;
global.assertTrue = assertTrue;
global.assertIncludes = assertIncludes;

// 加载所有测试文件
const testFiles = fs.readdirSync(__dirname).filter(f => f.startsWith('test-') && f.endsWith('.js'));

console.log(`Running ${testFiles.length} test file(s)...\n`);

testFiles.forEach(file => {
  console.log(`File: ${file}`);
  require(path.join(__dirname, file));
  console.log('');
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
