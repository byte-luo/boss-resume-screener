// tests/test-prompt.js
const { buildPrompt } = require('../resume-screener.user.js');

const DEFAULT_CONFIG = {
  apiKey: '',
  model: 'deepseek-chat',
  apiTimeout: 15000,
  maxRetries: 2,
  jobTitle: '高级前端工程师',
  requiredSkills: ['React', 'TypeScript'],
  skillMatchMode: 'any',
  minYears: 3,
  maxYears: 8,
  requiredEducation: '本科',
  targetCities: ['北京', '上海'],
  autoRejectIf: {
    skillIrrelevant: true,
    yearsTooLow: true,
    yearsTooHigh: false,
    educationMismatch: true,
    cityMismatch: true
  },
  enableQuickReply: true,
  quickReplyText: '你好，看了你的在线简历感觉比较匹配，方便发一份详细的附件简历吗？'
};

test('buildPrompt includes job requirements', () => {
  const resumeText = '张三，5年前端经验，精通React和TypeScript。';
  const prompt = buildPrompt(DEFAULT_CONFIG, resumeText);
  assertIncludes(prompt, '高级前端工程师', 'prompt should include jobTitle');
  assertIncludes(prompt, 'React', 'prompt should include requiredSkills');
  assertIncludes(prompt, 'TypeScript', 'prompt should include requiredSkills');
  assertIncludes(prompt, '3', 'prompt should include minYears');
  assertIncludes(prompt, '本科', 'prompt should include requiredEducation');
  assertIncludes(prompt, '北京', 'prompt should include targetCities');
  assertIncludes(prompt, '上海', 'prompt should include targetCities');
  assertIncludes(prompt, '宁可错杀也不要放过不匹配的简历', 'prompt should include strict instruction');
  assertIncludes(prompt, 'worth_viewing', 'prompt should request worth_viewing field');
  assertIncludes(prompt, 'reason', 'prompt should request reason field');
  assertIncludes(prompt, 'concerns', 'prompt should request concerns field');
  assertIncludes(prompt, resumeText, 'prompt should include resume text');
});

test('buildPrompt handles empty cities gracefully', () => {
  const config = { ...DEFAULT_CONFIG, targetCities: [] };
  const prompt = buildPrompt(config, '简历内容');
  assertIncludes(prompt, '高级前端工程师', 'prompt should still include jobTitle');
  assertIncludes(prompt, '简历内容', 'prompt should still include resume text');
});
