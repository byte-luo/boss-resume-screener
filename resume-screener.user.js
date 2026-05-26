// ==UserScript==
// @name         BOSS直聘AI简历初筛助手
// @namespace    http://tampermonkey.net/
// @version      1.0.0
// @description  自动分析BOSS直聘在线简历，AI初筛不匹配的候选人
// @author       You
// @match        https://www.zhipin.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      api.deepseek.com
// @license      MIT
// ==/UserScript==

const EDUCATION_LEVELS = ['不限', '大专', '本科', '硕士'];

const DEFAULT_CONFIG = {
    apiKey: '',
    model: 'deepseek-chat',
    apiTimeout: 15000,
    maxRetries: 2,
    jobTitle: '',
    requiredSkills: [],
    skillMatchMode: 'any',
    minYears: 0,
    maxYears: -1,
    requiredEducation: '不限',
    targetCities: [],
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

function serializeConfig(config) {
    return JSON.stringify(config);
}

function deserializeConfig(str) {
    let parsed = {};
    try {
        parsed = JSON.parse(str);
    } catch (e) {
        parsed = {};
    }
    return { ...DEFAULT_CONFIG, ...parsed };
}

function validateConfig(config) {
    const errors = [];
    if (!config.apiKey || config.apiKey.trim() === '') {
        errors.push('API密钥不能为空');
    }
    if (typeof config.minYears !== 'number' || config.minYears < 0) {
        errors.push('最低工作年限必须为非负数');
    }
    if (config.maxYears !== -1 && config.maxYears < config.minYears) {
        errors.push('最高工作年限不能低于最低工作年限');
    }
    if (!EDUCATION_LEVELS.includes(config.requiredEducation)) {
        errors.push('学历要求格式不正确');
    }
    return errors;
}

function buildPrompt(config, resumeText) {
    const enabledAutoReject = [];
    const autoRejectLabels = {
        skillIrrelevant: '技能完全不相关',
        yearsTooLow: '工作年限低于要求',
        yearsTooHigh: '工作年限高于要求',
        educationMismatch: '学历不匹配',
        cityMismatch: '城市不匹配'
    };
    for (const key in autoRejectLabels) {
        if (config.autoRejectIf && config.autoRejectIf[key]) {
            enabledAutoReject.push(autoRejectLabels[key]);
        }
    }

    const parts = [
        '你是一位资深HR，请根据以下招聘要求对候选人简历进行初筛。',
        '',
        '【职位要求】',
        `职位名称：${config.jobTitle || '未指定'}`,
        `必备技能：${(config.requiredSkills || []).join('、') || '无'}`,
        `技能匹配模式：${config.skillMatchMode === 'all' ? '必须全部具备' : '具备任意一项即可'}`,
        `工作年限：最低 ${config.minYears} 年` + (config.maxYears !== -1 ? `，最高 ${config.maxYears} 年` : '，无上限'),
        `学历要求：${config.requiredEducation || '不限'}`,
        `目标城市：${(config.targetCities || []).join('、') || '不限'}`,
        '',
        '【自动淘汰规则】',
        ...(enabledAutoReject.length > 0 ? enabledAutoReject : ['无']),
        '',
        '【简历内容】',
        resumeText || '',
        '',
        '【筛选指令】',
        '请严格按照职位要求进行筛选，宁可错杀也不要放过不匹配的简历。',
        '请输出JSON格式，包含以下三个字段：',
        '- worth_viewing（布尔值）：是否值得进一步查看',
        '- reason（字符串）：筛选结论的简要说明',
        '- concerns（字符串）：存在的顾虑或风险，没有则留空'
    ];

    return parts.join('\n');
}

function parseAIResponse(rawText) {
    const fallback = {
        worth_viewing: false,
        reason: 'AI返回格式异常，建议手动查看',
        concerns: ''
    };

    if (typeof rawText !== 'string') {
        return fallback;
    }

    let jsonStr = rawText.trim();

    // Try to extract JSON from markdown code blocks
    const codeBlockMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (codeBlockMatch) {
        jsonStr = codeBlockMatch[1].trim();
    }

    let parsed;
    try {
        parsed = JSON.parse(jsonStr);
    } catch (e) {
        return fallback;
    }

    if (typeof parsed !== 'object' || parsed === null) {
        return fallback;
    }

    if (typeof parsed.worth_viewing !== 'boolean') {
        return fallback;
    }

    return {
        worth_viewing: parsed.worth_viewing,
        reason: typeof parsed.reason === 'string' ? parsed.reason : '',
        concerns: typeof parsed.concerns === 'string' ? parsed.concerns : ''
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        DEFAULT_CONFIG,
        EDUCATION_LEVELS,
        serializeConfig,
        deserializeConfig,
        validateConfig,
        buildPrompt,
        parseAIResponse
    };
}

(function() {
    'use strict';

    // ==========================================
    // 模块1: 配置管理
    // ==========================================

    // ==========================================
    // 模块2: 页面探测器
    // ==========================================

    // ==========================================
    // 模块3: 简历提取器
    // ==========================================

    // ==========================================
    // 模块4: AI筛选引擎
    // ==========================================

    // ==========================================
    // 模块5: 结果渲染器（含配置面板）
    // ==========================================

    // ==========================================
    // 初始化入口
    // ==========================================
    console.log('[AI简历筛选] 脚本已加载');
})();
