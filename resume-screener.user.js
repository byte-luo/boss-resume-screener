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

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        DEFAULT_CONFIG,
        EDUCATION_LEVELS,
        serializeConfig,
        deserializeConfig,
        validateConfig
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
