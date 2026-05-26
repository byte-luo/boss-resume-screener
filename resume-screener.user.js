// ==UserScript==
// @name         BOSS直聘AI简历初筛助手
// @namespace    https://greasyfork.org/users/your-user-id
// @version      1.0.0
// @description  自动分析BOSS直聘在线简历，AI初筛不匹配的候选人，支持图形化配置岗位规则
// @author       You
// @match        https://www.zhipin.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      api.deepseek.com
// @updateURL    https://greasyfork.org/scripts/xxxxx/code.user.js
// @downloadURL  https://greasyfork.org/scripts/xxxxx/code.user.js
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

    function loadConfig() {
        const raw = GM_getValue('screener_config', '');
        return deserializeConfig(raw);
    }

    function saveConfigFromUI() {
        const config = {
            apiKey: document.querySelector('#ai-screener-api-key').value.trim(),
            model: 'deepseek-chat',
            apiTimeout: 15000,
            maxRetries: 2,
            jobTitle: document.querySelector('#ai-screener-job-title').value.trim(),
            requiredSkills: document.querySelector('#ai-screener-skills').value.split(/[,，]/).map(s => s.trim()).filter(Boolean),
            skillMatchMode: document.querySelector('#ai-screener-skill-mode').value,
            minYears: parseInt(document.querySelector('#ai-screener-min-years').value, 10) || 0,
            maxYears: document.querySelector('#ai-screener-max-years').value === '' ? -1 : parseInt(document.querySelector('#ai-screener-max-years').value, 10),
            requiredEducation: document.querySelector('#ai-screener-education').value,
            targetCities: document.querySelector('#ai-screener-cities').value.split(/[,，]/).map(s => s.trim()).filter(Boolean),
            autoRejectIf: {
                skillIrrelevant: true,
                yearsTooLow: true,
                yearsTooHigh: false,
                educationMismatch: true,
                cityMismatch: true
            },
            enableQuickReply: document.querySelector('#ai-screener-enable-reply').checked,
            quickReplyText: document.querySelector('#ai-screener-reply-text').value.trim()
        };

        const errors = validateConfig(config);
        const errorBox = document.querySelector('#ai-screener-errors');
        if (errors.length > 0) {
            errorBox.textContent = errors.join('；');
            errorBox.style.display = 'block';
            return;
        }
        errorBox.style.display = 'none';

        GM_setValue('screener_config', serializeConfig(config));
        alert('设置已保存');
        hideConfigPanel();
    }

    // ==========================================
    // 模块2: 页面探测器
    // ==========================================

    const ANALYZED_CACHE = new Map();

    function getCandidateId() {
        const urlMatch = location.href.match(/[?&]uid=([^&#]+)/);
        if (urlMatch) return decodeURIComponent(urlMatch[1]);

        const dataEl = document.querySelector('[data-uid], [data-user-id]');
        if (dataEl) {
            return dataEl.getAttribute('data-uid') || dataEl.getAttribute('data-user-id') || location.href;
        }

        return location.href;
    }

    function isResumePage() {
        const bodyText = document.body ? document.body.innerText : '';
        const hasResumeSections = /工作经历|项目经历|教育经历/.test(bodyText);

        const nameEl = document.querySelector('.name, .geek-name, .resume-name, h1');
        const hasName = !!(nameEl && nameEl.innerText.trim());

        return hasResumeSections && hasName;
    }

    // ==========================================
    // 模块3: 简历提取器
    // ==========================================

    function extractResumeText() {
        const selectors = ['.resume-content', '.geek-resume', '.chat-resume-panel', '.resume-detail', '.main-content'];
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el && el.innerText && el.innerText.trim().length > 100) {
                return el.innerText.trim();
            }
        }

        const clone = document.body.cloneNode(true);
        const removeTags = clone.querySelectorAll('script, style, nav, header, footer');
        removeTags.forEach(n => n.remove());
        const text = clone.innerText ? clone.innerText.trim() : '';
        return text.length > 100 ? text : '';
    }

    function waitForResumeContainer() {
        return new Promise((resolve) => {
            if (isResumePage()) {
                resolve(true);
                return;
            }

            const observer = new MutationObserver(() => {
                if (isResumePage()) {
                    observer.disconnect();
                    resolve(true);
                }
            });

            if (document.body) {
                observer.observe(document.body, { childList: true, subtree: true });
            } else {
                // body 尚未就绪时短暂等待后再尝试
                document.addEventListener('DOMContentLoaded', function onDom() {
                    document.removeEventListener('DOMContentLoaded', onDom);
                    if (document.body) {
                        observer.observe(document.body, { childList: true, subtree: true });
                    }
                });
            }

            setTimeout(() => {
                observer.disconnect();
                resolve(false);
            }, 10000);
        });
    }

    // ==========================================
    // 模块4: AI筛选引擎
    // ==========================================

    function callDeepSeek(config, prompt, onSuccess, onError) {
        GM_xmlhttpRequest({
            method: 'POST',
            url: 'https://api.deepseek.com/chat/completions',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + config.apiKey
            },
            data: JSON.stringify({
                model: config.model,
                messages: [
                    { role: 'system', content: '你是一位资深HR，请根据职位要求对候选人简历进行初筛，输出JSON格式结果。' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.3,
                max_tokens: 500
            }),
            timeout: config.apiTimeout || 15000,
            onload: function(response) {
                try {
                    const data = JSON.parse(response.responseText);
                    if (data.error) {
                        onError('API错误: ' + (data.error.message || JSON.stringify(data.error)));
                        return;
                    }
                    const rawContent = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
                    if (typeof rawContent !== 'string') {
                        onError('API返回格式异常');
                        return;
                    }
                    const result = parseAIResponse(rawContent);
                    onSuccess(result);
                } catch (e) {
                    onError('解析响应失败: ' + e.message);
                }
            },
            onerror: function() {
                onError('网络请求失败，请检查网络连接');
            },
            ontimeout: function() {
                onError('请求超时，请稍后重试');
            }
        });
    }

    function analyzeResume(config, resumeText, onComplete) {
        const prompt = buildPrompt(config, resumeText);
        const maxRetries = typeof config.maxRetries === 'number' ? config.maxRetries : 2;
        let attempt = 0;

        function tryCall() {
            callDeepSeek(config, prompt, function(result) {
                onComplete(result);
            }, function(errMsg) {
                attempt++;
                if (attempt <= maxRetries) {
                    console.log('[AI简历筛选] 第' + attempt + '次重试...');
                    tryCall();
                } else {
                    onComplete({
                        worth_viewing: false,
                        reason: errMsg,
                        concerns: ''
                    });
                }
            });
        }

        tryCall();
    }

    // ==========================================
    // 模块5: 结果渲染器（含配置面板）
    // ==========================================

    function injectStyles() {
        if (document.getElementById('ai-screener-styles')) return;
        const style = document.createElement('style');
        style.id = 'ai-screener-styles';
        style.textContent = `
            #ai-screener-settings-btn {
                position: fixed;
                bottom: 24px;
                right: 24px;
                z-index: 99999;
                background: #00b38a;
                color: #fff;
                border: none;
                border-radius: 8px;
                padding: 12px 16px;
                font-size: 14px;
                cursor: pointer;
                box-shadow: 0 4px 12px rgba(0,0,0,0.15);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                line-height: 1;
            }
            #ai-screener-settings-btn:hover {
                background: #009f7a;
            }
            #ai-screener-modal-overlay {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0,0,0,0.45);
                z-index: 100000;
                display: none;
                align-items: center;
                justify-content: center;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            }
            #ai-screener-modal-overlay.active {
                display: flex;
            }
            #ai-screener-modal {
                background: #fff;
                width: 420px;
                max-width: 92vw;
                max-height: 90vh;
                border-radius: 12px;
                padding: 24px;
                box-shadow: 0 10px 40px rgba(0,0,0,0.2);
                overflow-y: auto;
                box-sizing: border-box;
            }
            #ai-screener-modal h2 {
                margin: 0 0 20px 0;
                font-size: 18px;
                color: #333;
            }
            #ai-screener-modal .form-group {
                margin-bottom: 14px;
            }
            #ai-screener-modal label {
                display: block;
                margin-bottom: 6px;
                font-size: 13px;
                color: #555;
                font-weight: 500;
            }
            #ai-screener-modal input[type="text"],
            #ai-screener-modal input[type="password"],
            #ai-screener-modal input[type="number"],
            #ai-screener-modal select,
            #ai-screener-modal textarea {
                width: 100%;
                padding: 8px 10px;
                border: 1px solid #ddd;
                border-radius: 6px;
                font-size: 13px;
                box-sizing: border-box;
                font-family: inherit;
            }
            #ai-screener-modal textarea {
                resize: vertical;
                min-height: 60px;
            }
            #ai-screener-modal .checkbox-group {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            #ai-screener-modal .checkbox-group input {
                margin: 0;
            }
            #ai-screener-modal .checkbox-group label {
                margin: 0;
                font-weight: 400;
            }
            #ai-screener-modal .actions {
                display: flex;
                justify-content: flex-end;
                gap: 10px;
                margin-top: 18px;
            }
            #ai-screener-modal .actions button {
                padding: 8px 16px;
                border-radius: 6px;
                border: none;
                font-size: 13px;
                cursor: pointer;
                font-family: inherit;
            }
            #ai-screener-modal .btn-save {
                background: #00b38a;
                color: #fff;
            }
            #ai-screener-modal .btn-save:hover {
                background: #009f7a;
            }
            #ai-screener-modal .btn-cancel {
                background: #f0f0f0;
                color: #555;
            }
            #ai-screener-modal .btn-cancel:hover {
                background: #e0e0e0;
            }
            #ai-screener-errors {
                color: #d32f2f;
                font-size: 13px;
                margin-bottom: 10px;
                display: none;
            }
        `;
        document.head.appendChild(style);
    }

    function createConfigPanel() {
        if (document.getElementById('ai-screener-modal-overlay')) return;

        const overlay = document.createElement('div');
        overlay.id = 'ai-screener-modal-overlay';
        overlay.innerHTML = `
            <div id="ai-screener-modal">
                <h2>AI筛选设置</h2>
                <div id="ai-screener-errors"></div>
                <div class="form-group">
                    <label for="ai-screener-api-key">DeepSeek API密钥 *</label>
                    <input type="password" id="ai-screener-api-key" placeholder="请输入API密钥">
                </div>
                <div class="form-group">
                    <label for="ai-screener-job-title">岗位名称</label>
                    <input type="text" id="ai-screener-job-title" placeholder="例如：高级前端工程师">
                </div>
                <div class="form-group">
                    <label for="ai-screener-skills">要求技能（逗号分隔）</label>
                    <input type="text" id="ai-screener-skills" placeholder="例如：React, Node.js, TypeScript">
                </div>
                <div class="form-group">
                    <label for="ai-screener-skill-mode">技能匹配模式</label>
                    <select id="ai-screener-skill-mode">
                        <option value="any">任意一项命中</option>
                        <option value="all">必须全部命中</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="ai-screener-min-years">最低工作年限</label>
                    <input type="number" id="ai-screener-min-years" min="0" value="0">
                </div>
                <div class="form-group">
                    <label for="ai-screener-max-years">最高工作年限（留空表示不限）</label>
                    <input type="number" id="ai-screener-max-years" min="-1" placeholder="不限">
                </div>
                <div class="form-group">
                    <label for="ai-screener-education">学历要求</label>
                    <select id="ai-screener-education">
                        <option value="不限">不限</option>
                        <option value="大专">大专</option>
                        <option value="本科">本科</option>
                        <option value="硕士">硕士</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="ai-screener-cities">目标城市（逗号分隔）</label>
                    <input type="text" id="ai-screener-cities" placeholder="例如：北京, 上海">
                </div>
                <div class="form-group checkbox-group">
                    <input type="checkbox" id="ai-screener-enable-reply" checked>
                    <label for="ai-screener-enable-reply">启用快捷话术</label>
                </div>
                <div class="form-group">
                    <label for="ai-screener-reply-text">自定义话术</label>
                    <textarea id="ai-screener-reply-text" placeholder="请输入快捷话术内容"></textarea>
                </div>
                <div class="actions">
                    <button class="btn-cancel" id="ai-screener-btn-cancel">取消</button>
                    <button class="btn-save" id="ai-screener-btn-save">保存</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        overlay.addEventListener('click', function(e) {
            if (e.target === overlay) hideConfigPanel();
        });
        document.getElementById('ai-screener-btn-cancel').addEventListener('click', hideConfigPanel);
        document.getElementById('ai-screener-btn-save').addEventListener('click', saveConfigFromUI);
    }

    function showConfigPanel() {
        createConfigPanel();
        const config = loadConfig();
        document.getElementById('ai-screener-api-key').value = config.apiKey || '';
        document.getElementById('ai-screener-job-title').value = config.jobTitle || '';
        document.getElementById('ai-screener-skills').value = (config.requiredSkills || []).join(', ');
        document.getElementById('ai-screener-skill-mode').value = config.skillMatchMode || 'any';
        document.getElementById('ai-screener-min-years').value = config.minYears !== undefined ? config.minYears : 0;
        document.getElementById('ai-screener-max-years').value = config.maxYears !== -1 ? config.maxYears : '';
        document.getElementById('ai-screener-education').value = config.requiredEducation || '不限';
        document.getElementById('ai-screener-cities').value = (config.targetCities || []).join(', ');
        document.getElementById('ai-screener-enable-reply').checked = config.enableQuickReply !== false;
        document.getElementById('ai-screener-reply-text').value = config.quickReplyText || '';
        document.getElementById('ai-screener-errors').style.display = 'none';
        document.getElementById('ai-screener-modal-overlay').classList.add('active');
    }

    function hideConfigPanel() {
        const overlay = document.getElementById('ai-screener-modal-overlay');
        if (overlay) overlay.classList.remove('active');
    }

    function createSettingsButton() {
        if (document.getElementById('ai-screener-settings-btn')) return;
        const btn = document.createElement('button');
        btn.id = 'ai-screener-settings-btn';
        btn.textContent = '⚙️ AI筛选设置';
        btn.addEventListener('click', showConfigPanel);
        document.body.appendChild(btn);
    }

    function escapeHtml(text) {
        if (typeof text !== 'string') return '';
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function insertTextToChatInput(text) {
        const selectors = [
            'textarea[placeholder*="输入"]',
            '.chat-input textarea',
            '[contenteditable="true"]',
            'input[type="text"]'
        ];
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (!el) continue;
            if (el.tagName.toLowerCase() === 'input' || el.tagName.toLowerCase() === 'textarea') {
                el.value = text;
            } else {
                el.textContent = text;
            }
            el.dispatchEvent(new Event('input', { bubbles: true }));
            return;
        }
        alert('未找到聊天输入框，请手动粘贴话术');
    }

    function createResultCard(result, candidateId) {
        const existing = document.getElementById('ai-screener-result-card');
        if (existing) existing.remove();

        const card = document.createElement('div');
        card.id = 'ai-screener-result-card';
        card.setAttribute('data-candidate-id', candidateId);

        const isGood = result.worth_viewing === true;
        const bg = isGood ? '#e8f5e9' : '#ffebee';
        const borderColor = isGood ? '#4caf50' : '#f44336';
        const statusText = isGood ? '✅ 值得查看' : '❌ 不匹配';

        let html = '';
        html += '<div style="font-weight:bold;font-size:15px;margin-bottom:6px;">' + escapeHtml(statusText) + '</div>';
        html += '<div style="font-size:13px;line-height:1.5;margin-bottom:6px;">' + escapeHtml(result.reason || '') + '</div>';
        if (result.concerns) {
            html += '<div style="font-size:12px;color:#555;line-height:1.4;">顾虑：' + escapeHtml(result.concerns) + '</div>';
        }

        const config = loadConfig();
        if (isGood && config.enableQuickReply) {
            html += '<button id="ai-screener-quick-reply" style="margin-top:10px;padding:6px 12px;font-size:13px;border:none;border-radius:4px;background:#00b38a;color:#fff;cursor:pointer;">发送索要简历话术</button>';
        }

        card.innerHTML = html;
        card.style.cssText = 'position:fixed;top:80px;right:20px;z-index:99998;max-width:320px;padding:14px 16px;border-radius:8px;border:1px solid ' + borderColor + ';background:' + bg + ';box-shadow:0 4px 12px rgba(0,0,0,0.12);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;';

        document.body.appendChild(card);

        const quickReplyBtn = document.getElementById('ai-screener-quick-reply');
        if (quickReplyBtn) {
            quickReplyBtn.addEventListener('click', function() {
                insertTextToChatInput(config.quickReplyText || '');
            });
        }
    }

    // ==========================================
    // 初始化入口
    // ==========================================

    function handlePageChange() {
        const candidateId = getCandidateId();
        if (ANALYZED_CACHE.has(candidateId)) {
            createResultCard(ANALYZED_CACHE.get(candidateId), candidateId);
            return;
        }

        waitForResumeContainer().then(function(found) {
            if (!found) {
                console.log('[AI简历筛选] 未检测到简历容器');
                return;
            }

            const config = loadConfig();
            if (!config.apiKey) {
                console.log('[AI简历筛选] 未配置API密钥，跳过分析');
                return;
            }

            const resumeText = extractResumeText();
            if (!resumeText || resumeText.length < 100) {
                const fallback = { worth_viewing: false, reason: '简历内容过少，无法评估', concerns: '' };
                ANALYZED_CACHE.set(candidateId, fallback);
                createResultCard(fallback, candidateId);
                return;
            }

            analyzeResume(config, resumeText, function(result) {
                ANALYZED_CACHE.set(candidateId, result);
                createResultCard(result, candidateId);
            });
        });
    }

    function init() {
        injectStyles();
        createSettingsButton();

        const observer = new MutationObserver(function() {
            handlePageChange();
        });
        if (document.body) {
            observer.observe(document.body, { childList: true, subtree: true });
        } else {
            document.addEventListener('DOMContentLoaded', function onDom() {
                document.removeEventListener('DOMContentLoaded', onDom);
                if (document.body) {
                    observer.observe(document.body, { childList: true, subtree: true });
                }
            });
        }

        handlePageChange();
    }

    console.log('[AI简历筛选] 脚本已加载');

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', init);
        } else {
            init();
        }
    }
})();
