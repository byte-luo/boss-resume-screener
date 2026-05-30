(function() {
    'use strict';

    var EDUCATION_LEVELS = ['不限', '大专', '本科', '硕士'];

    var DEFAULT_CONFIG = {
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

    // ==========================================
    // 工具函数
    // ==========================================

    function serializeConfig(config) {
        return JSON.stringify(config);
    }

    function deserializeConfig(str) {
        var parsed = {};
        try { parsed = JSON.parse(str); } catch (e) { parsed = {}; }
        var result = {};
        var keys = Object.keys(DEFAULT_CONFIG);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            result[k] = (parsed[k] !== undefined) ? parsed[k] : DEFAULT_CONFIG[k];
        }
        return result;
    }

    function validateConfig(config) {
        var errors = [];
        if (!config.apiKey || config.apiKey.trim() === '') {
            errors.push('API密钥不能为空');
        }
        if (typeof config.minYears !== 'number' || config.minYears < 0) {
            errors.push('最低工作年限必须为非负数');
        }
        if (config.maxYears !== -1 && config.maxYears < config.minYears) {
            errors.push('最高工作年限不能低于最低工作年限');
        }
        if (EDUCATION_LEVELS.indexOf(config.requiredEducation) === -1) {
            errors.push('学历要求格式不正确');
        }
        return errors;
    }

    function buildPrompt(config, resumeText) {
        var autoReject = config.autoRejectIf || {};
        var rejectRules = [];
        if (autoReject.skillIrrelevant) rejectRules.push('技能不相关');
        if (autoReject.yearsTooLow) rejectRules.push('年限过低');
        if (autoReject.yearsTooHigh) rejectRules.push('年限过高');
        if (autoReject.educationMismatch) rejectRules.push('学历不符');
        if (autoReject.cityMismatch) rejectRules.push('城市不符');

        // 学历层级：大专 < 本科 < 硕士，筛选要求为"最低学历"
        var eduLevels = ['不限', '大专', '本科', '硕士'];
        var eduIdx = eduLevels.indexOf(config.requiredEducation);
        var eduText = config.requiredEducation;
        if (eduIdx > 0) {
            eduText = eduLevels.slice(eduIdx).join('、') + '（最低' + config.requiredEducation + '，及以上均接受）';
        }

        var skillModeText = config.skillMatchMode === 'all'
            ? '必须全部命中（缺一不可，简历中未明确提到的技能视为不具备）'
            : '任一中即可';

        return '岗位：' + (config.jobTitle || '未指定') + '\n' +
            '技能要求：' + ((config.requiredSkills || []).join('、') || '无') +
            '（匹配模式：' + skillModeText + '）\n' +
            '年限：最低' + config.minYears + '年' + (config.maxYears > 0 ? '，最高' + config.maxYears + '年' : '，无上限') + '\n' +
            '学历：' + eduText + '\n' +
            '城市：' + ((config.targetCities || []).join(',') || '不限') + '\n' +
            '淘汰规则：' + (rejectRules.join(',') || '无') + '\n\n' +
            '简历：\n' + resumeText + '\n\n' +
            '【筛选规则——必须严格遵守】\n' +
            '1. 你只能基于上面提供的简历文本进行判断，严禁基于常识、假设或推测。\n' +
            '2. 技能判断：必须从简历原文中找到明确提到该项技能的证据才算命中。如果简历中没有明确提到某项技能，即使该岗位通常需要这项技能，也必须视为不具备。\n' +
            '3. 工作年限：如简历未明确写"X年经验"，请根据每段工作经历的起止时间计算总年限。\n' +
            '4. 学历：要求为最低学历，达到或超过该学历均视为满足。\n' +
            '5. 你必须在返回的JSON中提供两个数组字段：\n' +
            '   - "matched_skills"：简历中明确提到的、匹配岗位要求的技能清单\n' +
            '   - "missing_skills"：岗位要求但简历中未明确提到的技能清单\n' +
            '6. reason 中必须说明哪些技能命中、哪些缺失。\n\n' +
            '只返回JSON：{"worth_viewing":bool,"matched_skills":[],"missing_skills":[],"reason":"str","concerns":"str"}';
    }

    function parseAIResponse(rawText) {
        var fallback = {
            worth_viewing: false,
            matched_skills: [],
            missing_skills: [],
            reason: 'AI返回格式异常，建议手动查看',
            concerns: ''
        };

        if (typeof rawText !== 'string') return fallback;

        var jsonStr = rawText.trim();

        var codeBlockMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
        if (codeBlockMatch) jsonStr = codeBlockMatch[1].trim();

        var parsed;
        try { parsed = JSON.parse(jsonStr); } catch (e) { return fallback; }

        if (typeof parsed !== 'object' || parsed === null) return fallback;
        if (typeof parsed.worth_viewing !== 'boolean') return fallback;

        function toStringArray(val) {
            if (Array.isArray(val)) {
                return val.filter(function(v) { return typeof v === 'string'; });
            }
            return [];
        }

        return {
            worth_viewing: parsed.worth_viewing,
            matched_skills: toStringArray(parsed.matched_skills),
            missing_skills: toStringArray(parsed.missing_skills),
            reason: typeof parsed.reason === 'string' ? parsed.reason : '',
            concerns: typeof parsed.concerns === 'string' ? parsed.concerns : ''
        };
    }

    // ==========================================
    // 配置存储（chrome.storage）
    // ==========================================

    function loadConfig(callback) {
        chrome.storage.local.get('screener_config', function(data) {
            callback(deserializeConfig(data.screener_config || ''));
        });
    }

    function saveConfig(config, callback) {
        chrome.storage.local.set({ screener_config: serializeConfig(config) }, function() {
            if (callback) callback();
        });
    }

    // ==========================================
    // 页面探测器
    // ==========================================

    var ANALYZED_CACHE = {};
    var ANALYZING_SET = {};
    var DETECTION_FAILED = {};

    // 简历可能出现在页面或弹窗中
    var RESUME_SELECTORS = [
        '.resume-content', '.geek-resume', '.chat-resume-panel',
        '.resume-detail', '.detail-card',
        '.dialog-content', '.dialog-body', '.dialog-main',
        '[class*="dialog"]', '[class*="modal"]', '[role="dialog"]'
    ];

    function getCandidateId() {
        var urlMatch = location.href.match(/[?&]uid=([^&#]+)/);
        if (urlMatch) return decodeURIComponent(urlMatch[1]);

        for (var i = 0; i < RESUME_SELECTORS.length; i++) {
            var container = document.querySelector(RESUME_SELECTORS[i]);
            if (container) {
                var uid = container.getAttribute('data-uid') || container.getAttribute('data-user-id');
                if (uid) return uid;
            }
        }
        return location.href;
    }

    function isResumeUrl() {
        return /[?&]uid=/.test(location.href) ||
               /\/geek\/chat/.test(location.href) ||
               /\/geek\/resume/.test(location.href) ||
               /\/boss\/recommend/.test(location.href) ||
               /\/chat\//.test(location.href);
    }

    function isResumePage() {
        for (var i = 0; i < RESUME_SELECTORS.length; i++) {
            var el = document.querySelector(RESUME_SELECTORS[i]);
            if (el) {
                var text = el.innerText || '';
                if (/工作经历|项目经历|教育经历/.test(text) && text.length > 100) return true;
            }
        }
        return false;
    }

    function extractResumeText() {
        for (var i = 0; i < RESUME_SELECTORS.length; i++) {
            var el = document.querySelector(RESUME_SELECTORS[i]);
            if (el && el.innerText && el.innerText.trim().length > 100) {
                return el.innerText.trim();
            }
        }

        var clone = document.body.cloneNode(true);
        var removeTags = clone.querySelectorAll('script, style, nav, header, footer');
        for (var j = 0; j < removeTags.length; j++) {
            removeTags[j].parentNode.removeChild(removeTags[j]);
        }
        var text = clone.innerText ? clone.innerText.trim() : '';
        return text.length > 100 ? text : '';
    }

    function waitForResumeContainer() {
        return new Promise(function(resolve) {
            if (isResumePage()) { resolve(true); return; }

            var checks = 0;
            var maxChecks = 100;
            var interval = setInterval(function() {
                checks++;
                if (isResumePage()) {
                    clearInterval(interval);
                    resolve(true);
                    return;
                }
                if (checks >= maxChecks) {
                    clearInterval(interval);
                    resolve(false);
                }
            }, 100);
        });
    }

    // ==========================================
    // AI筛选引擎
    // ==========================================

    function callDeepSeek(config, prompt, onSuccess, onError) {
        chrome.runtime.sendMessage({
            action: 'callDeepSeek',
            apiKey: config.apiKey,
            model: config.model,
            prompt: prompt
        }, function(response) {
            if (!response) {
                onError('扩展后台无响应，请刷新页面后重试');
                return;
            }
            if (!response.success) {
                onError(response.error || '请求失败');
                return;
            }
            try {
                var data = response.data;
                if (data.error) {
                    onError('API错误: ' + (data.error.message || JSON.stringify(data.error)));
                    return;
                }
                var rawContent = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
                if (typeof rawContent !== 'string') {
                    onError('API返回格式异常');
                    return;
                }
                var result = parseAIResponse(rawContent);
                onSuccess(result);
            } catch (e) {
                onError('解析响应失败: ' + e.message);
            }
        });
    }

    function analyzeResume(config, resumeText, onComplete) {
        var prompt = buildPrompt(config, resumeText);
        var maxRetries = typeof config.maxRetries === 'number' ? config.maxRetries : 2;
        var attempt = 0;

        function tryCall() {
            callDeepSeek(config, prompt, function(result) {
                onComplete(result);
            }, function(errMsg) {
                attempt++;
                if (attempt <= maxRetries) {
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
    // 结果渲染器
    // ==========================================

    function injectStyles() {
        if (document.getElementById('ai-screener-styles')) return;
        var style = document.createElement('style');
        style.id = 'ai-screener-styles';
        style.textContent = [
            '#ai-screener-settings-btn{position:fixed;bottom:24px;right:24px;z-index:99999;background:#00b38a;color:#fff;border:none;border-radius:8px;padding:12px 16px;font-size:14px;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.15);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;line-height:1;}',
            '#ai-screener-settings-btn:hover{background:#009f7a;}',
            '#ai-screener-modal-overlay{position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.45);z-index:100000;display:none;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;}',
            '#ai-screener-modal-overlay.active{display:flex;}',
            '#ai-screener-modal{background:#fff;width:420px;max-width:92vw;max-height:90vh;border-radius:12px;padding:24px;box-shadow:0 10px 40px rgba(0,0,0,0.2);overflow-y:auto;box-sizing:border-box;}',
            '#ai-screener-modal h2{margin:0 0 20px 0;font-size:18px;color:#333;}',
            '#ai-screener-modal .form-group{margin-bottom:14px;}',
            '#ai-screener-modal label{display:block;margin-bottom:6px;font-size:13px;color:#555;font-weight:500;}',
            '#ai-screener-modal input[type="text"],#ai-screener-modal input[type="password"],#ai-screener-modal input[type="number"],#ai-screener-modal select,#ai-screener-modal textarea{width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;box-sizing:border-box;font-family:inherit;}',
            '#ai-screener-modal textarea{resize:vertical;min-height:60px;}',
            '#ai-screener-modal .checkbox-group{display:flex;align-items:center;gap:8px;}',
            '#ai-screener-modal .checkbox-group input{margin:0;}',
            '#ai-screener-modal .checkbox-group label{margin:0;font-weight:400;}',
            '#ai-screener-modal .actions{display:flex;justify-content:flex-end;gap:10px;margin-top:18px;}',
            '#ai-screener-modal .actions button{padding:8px 16px;border-radius:6px;border:none;font-size:13px;cursor:pointer;font-family:inherit;}',
            '#ai-screener-modal .btn-save{background:#00b38a;color:#fff;}',
            '#ai-screener-modal .btn-save:hover{background:#009f7a;}',
            '#ai-screener-modal .btn-cancel{background:#f0f0f0;color:#555;}',
            '#ai-screener-modal .btn-cancel:hover{background:#e0e0e0;}',
            '#ai-screener-errors{color:#d32f2f;font-size:13px;margin-bottom:10px;display:none;}'
        ].join('\n');
        document.head.appendChild(style);
    }

    function createConfigPanel() {
        if (document.getElementById('ai-screener-modal-overlay')) return;

        var overlay = document.createElement('div');
        overlay.id = 'ai-screener-modal-overlay';
        overlay.innerHTML = [
            '<div id="ai-screener-modal">',
            '<h2>AI筛选设置</h2>',
            '<div id="ai-screener-errors"></div>',
            '<div class="form-group"><label for="ai-screener-api-key">DeepSeek API密钥 *</label><input type="password" id="ai-screener-api-key" placeholder="请输入API密钥"></div>',
            '<div class="form-group"><label for="ai-screener-job-title">岗位名称</label><input type="text" id="ai-screener-job-title" placeholder="例如：高级前端工程师"></div>',
            '<div class="form-group"><label for="ai-screener-skills">要求技能（逗号分隔）</label><input type="text" id="ai-screener-skills" placeholder="例如：React, Node.js, TypeScript"></div>',
            '<div class="form-group"><label for="ai-screener-skill-mode">技能匹配模式</label><select id="ai-screener-skill-mode"><option value="any">任意一项命中</option><option value="all">必须全部命中</option></select></div>',
            '<div class="form-group"><label for="ai-screener-min-years">最低工作年限</label><input type="number" id="ai-screener-min-years" min="0" value="0"></div>',
            '<div class="form-group"><label for="ai-screener-max-years">最高工作年限（留空表示不限）</label><input type="number" id="ai-screener-max-years" placeholder="不限"></div>',
            '<div class="form-group"><label for="ai-screener-education">最低学历要求</label><select id="ai-screener-education"><option value="不限">不限</option><option value="大专">大专及以上</option><option value="本科">本科及以上</option><option value="硕士">硕士及以上</option></select></div>',
            '<div class="form-group"><label for="ai-screener-cities">目标城市（逗号分隔）</label><input type="text" id="ai-screener-cities" placeholder="例如：北京, 上海"></div>',
            '<div class="form-group"><label style="font-weight:600;color:#333;">自动淘汰条件</label>',
            '<div class="checkbox-group" style="margin-top:4px;"><input type="checkbox" id="ai-screener-ar-skill" checked><label for="ai-screener-ar-skill">技能不相关</label></div>',
            '<div class="checkbox-group"><input type="checkbox" id="ai-screener-ar-years-low" checked><label for="ai-screener-ar-years-low">年限过低</label></div>',
            '<div class="checkbox-group"><input type="checkbox" id="ai-screener-ar-years-high"><label for="ai-screener-ar-years-high">年限过高</label></div>',
            '<div class="checkbox-group"><input type="checkbox" id="ai-screener-ar-edu" checked><label for="ai-screener-ar-edu">学历不符</label></div>',
            '<div class="checkbox-group"><input type="checkbox" id="ai-screener-ar-city" checked><label for="ai-screener-ar-city">城市不符</label></div>',
            '</div>',
            '<div class="form-group checkbox-group"><input type="checkbox" id="ai-screener-enable-reply" checked><label for="ai-screener-enable-reply">启用快捷话术</label></div>',
            '<div class="form-group"><label for="ai-screener-reply-text">自定义话术</label><textarea id="ai-screener-reply-text" placeholder="请输入快捷话术内容"></textarea></div>',
            '<div class="actions"><button class="btn-cancel" id="ai-screener-btn-cancel">取消</button><button class="btn-save" id="ai-screener-btn-save">保存</button></div>',
            '</div>'
        ].join('\n');
        document.body.appendChild(overlay);

        overlay.addEventListener('click', function(e) {
            if (e.target === overlay) hideConfigPanel();
        });
        document.getElementById('ai-screener-btn-cancel').addEventListener('click', hideConfigPanel);
        document.getElementById('ai-screener-btn-save').addEventListener('click', saveConfigFromUI);
    }

    function showConfigPanel() {
        createConfigPanel();
        loadConfig(function(config) {
            document.getElementById('ai-screener-api-key').value = config.apiKey || '';
            document.getElementById('ai-screener-job-title').value = config.jobTitle || '';
            document.getElementById('ai-screener-skills').value = (config.requiredSkills || []).join(', ');
            document.getElementById('ai-screener-skill-mode').value = config.skillMatchMode || 'any';
            document.getElementById('ai-screener-min-years').value = config.minYears !== undefined ? config.minYears : 0;
            document.getElementById('ai-screener-max-years').value = config.maxYears !== -1 ? config.maxYears : '';
            document.getElementById('ai-screener-education').value = config.requiredEducation || '不限';
            document.getElementById('ai-screener-cities').value = (config.targetCities || []).join(', ');
            var ar = config.autoRejectIf || {};
            document.getElementById('ai-screener-ar-skill').checked = ar.skillIrrelevant !== false;
            document.getElementById('ai-screener-ar-years-low').checked = ar.yearsTooLow !== false;
            document.getElementById('ai-screener-ar-years-high').checked = ar.yearsTooHigh === true;
            document.getElementById('ai-screener-ar-edu').checked = ar.educationMismatch !== false;
            document.getElementById('ai-screener-ar-city').checked = ar.cityMismatch !== false;
            document.getElementById('ai-screener-enable-reply').checked = config.enableQuickReply !== false;
            document.getElementById('ai-screener-reply-text').value = config.quickReplyText || '';
            document.getElementById('ai-screener-errors').style.display = 'none';
            document.getElementById('ai-screener-modal-overlay').classList.add('active');
        });
    }

    function hideConfigPanel() {
        var overlay = document.getElementById('ai-screener-modal-overlay');
        if (overlay) overlay.classList.remove('active');
    }

    function saveConfigFromUI() {
        var config = {
            apiKey: document.querySelector('#ai-screener-api-key').value.trim(),
            model: 'deepseek-chat',
            apiTimeout: 15000,
            maxRetries: 2,
            jobTitle: document.querySelector('#ai-screener-job-title').value.trim(),
            requiredSkills: document.querySelector('#ai-screener-skills').value.split(/[,，]/).map(function(s) { return s.trim(); }).filter(Boolean),
            skillMatchMode: document.querySelector('#ai-screener-skill-mode').value,
            minYears: parseInt(document.querySelector('#ai-screener-min-years').value, 10) || 0,
            maxYears: document.querySelector('#ai-screener-max-years').value === '' ? -1 : parseInt(document.querySelector('#ai-screener-max-years').value, 10),
            requiredEducation: document.querySelector('#ai-screener-education').value,
            targetCities: document.querySelector('#ai-screener-cities').value.split(/[,，]/).map(function(s) { return s.trim(); }).filter(Boolean),
            autoRejectIf: {
                skillIrrelevant: document.querySelector('#ai-screener-ar-skill').checked,
                yearsTooLow: document.querySelector('#ai-screener-ar-years-low').checked,
                yearsTooHigh: document.querySelector('#ai-screener-ar-years-high').checked,
                educationMismatch: document.querySelector('#ai-screener-ar-edu').checked,
                cityMismatch: document.querySelector('#ai-screener-ar-city').checked
            },
            enableQuickReply: document.querySelector('#ai-screener-enable-reply').checked,
            quickReplyText: document.querySelector('#ai-screener-reply-text').value.trim()
        };

        var errors = validateConfig(config);
        var errorBox = document.querySelector('#ai-screener-errors');
        if (errors.length > 0) {
            errorBox.textContent = errors.join('；');
            errorBox.style.display = 'block';
            return;
        }
        errorBox.style.display = 'none';

        saveConfig(config, function() {
            alert('设置已保存');
            hideConfigPanel();
        });
    }

    function createSettingsButton() {
        if (document.getElementById('ai-screener-settings-btn')) return;
        var btn = document.createElement('button');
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
        var selectors = [
            'textarea[placeholder*="输入"]',
            '.chat-input textarea',
            '[contenteditable="true"]',
            'input[type="text"]'
        ];
        for (var i = 0; i < selectors.length; i++) {
            var el = document.querySelector(selectors[i]);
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
        var card = document.getElementById('ai-screener-result-card');
        var isNew = !card;
        if (!card) {
            card = document.createElement('div');
            card.id = 'ai-screener-result-card';
            card.setAttribute('data-candidate-id', candidateId);
        }

        var isGood = result.worth_viewing === true;
        var bg = isGood ? '#e8f5e9' : '#ffebee';
        var borderColor = isGood ? '#4caf50' : '#f44336';
        var statusText = isGood ? '✅ 值得查看' : '❌ 不匹配';

        var html = '';
        html += '<div style="font-weight:bold;font-size:15px;margin-bottom:6px;">' + escapeHtml(statusText) + '</div>';
        html += '<div style="font-size:13px;line-height:1.5;margin-bottom:6px;">' + escapeHtml(result.reason || '') + '</div>';

        if (result.matched_skills && result.matched_skills.length > 0) {
            html += '<div style="font-size:12px;color:#2e7d32;line-height:1.4;margin-bottom:4px;">✓ 命中技能：' + escapeHtml(result.matched_skills.join('、')) + '</div>';
        }
        if (result.missing_skills && result.missing_skills.length > 0) {
            html += '<div style="font-size:12px;color:#c62828;line-height:1.4;margin-bottom:4px;">✗ 缺失技能：' + escapeHtml(result.missing_skills.join('、')) + '</div>';
        }

        if (result.concerns) {
            html += '<div style="font-size:12px;color:#555;line-height:1.4;">顾虑：' + escapeHtml(result.concerns) + '</div>';
        }

        loadConfig(function(config) {
            if (isGood && config.enableQuickReply) {
                html += '<button id="ai-screener-quick-reply" style="margin-top:10px;padding:6px 12px;font-size:13px;border:none;border-radius:4px;background:#00b38a;color:#fff;cursor:pointer;">发送索要简历话术</button>';
            }

            card.innerHTML = html;
            card.style.cssText = 'position:fixed;top:80px;right:20px;z-index:99998;max-width:320px;padding:14px 16px;border-radius:8px;border:1px solid ' + borderColor + ';background:' + bg + ';box-shadow:0 4px 12px rgba(0,0,0,0.12);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;';

            if (isNew) document.body.appendChild(card);

            var quickReplyBtn = document.getElementById('ai-screener-quick-reply');
            if (quickReplyBtn) {
                quickReplyBtn.addEventListener('click', function() {
                    insertTextToChatInput(config.quickReplyText || '');
                });
            }
        });
    }

    // ==========================================
    // 初始化入口
    // ==========================================

    function handlePageChange() {
        try {
            var candidateId = getCandidateId();

            if (ANALYZED_CACHE[candidateId]) {
                if (!document.getElementById('ai-screener-result-card')) {
                    createResultCard(ANALYZED_CACHE[candidateId], candidateId);
                }
                return;
            }

            if (ANALYZING_SET[candidateId] || DETECTION_FAILED[candidateId]) {
                return;
            }

            ANALYZING_SET[candidateId] = true;

            waitForResumeContainer().then(function(found) {
                if (!found) {
                    delete ANALYZING_SET[candidateId];
                    DETECTION_FAILED[candidateId] = true;
                    return;
                }

                loadConfig(function(config) {
                    if (!config.apiKey) {
                        delete ANALYZING_SET[candidateId];
                        return;
                    }

                    var resumeText = extractResumeText();
                    if (!resumeText || resumeText.length < 100) {
                        delete ANALYZING_SET[candidateId];
                        var fallback = { worth_viewing: false, reason: '简历内容过少，无法评估', concerns: '' };
                        ANALYZED_CACHE[candidateId] = fallback;
                        createResultCard(fallback, candidateId);
                        return;
                    }

                    analyzeResume(config, resumeText, function(result) {
                        delete ANALYZING_SET[candidateId];

                        // 二次校验：all 模式下，如果有缺失技能，强制淘汰（防止 AI 幻觉）
                        if (config.skillMatchMode === 'all' && result.missing_skills && result.missing_skills.length > 0) {
                            result.worth_viewing = false;
                            result.reason = '【硬性条件未满足】缺失技能：' + result.missing_skills.join('、') + '。' + result.reason;
                        }

                        ANALYZED_CACHE[candidateId] = result;
                        createResultCard(result, candidateId);
                    });
                });
            });
        } catch (e) {}
    }

    var pollTimer = null;
    function init() {
        try {
            if (!document.body) {
                setTimeout(init, 200);
                return;
            }
            if (document.getElementById('ai-screener-settings-btn')) return;

            injectStyles();
            createSettingsButton();

            // 监听「在线简历」等按钮点击：弹窗是 SPA 行为，URL 不变
            document.addEventListener('click', function(e) {
                var target = e.target.closest('button, a, span, div');
                if (!target) return;
                var text = (target.innerText || target.textContent || '').trim();
                if (/在线简历|查看简历|简历|查看在线简历/.test(text)) {
                    // 延迟让弹窗渲染完成
                    setTimeout(function() {
                        ANALYZED_CACHE = {};
                        ANALYZING_SET = {};
                        DETECTION_FAILED = {};
                        var oldCard = document.getElementById('ai-screener-result-card');
                        if (oldCard) oldCard.remove();
                        handlePageChange();
                    }, 800);
                }
            });

            setTimeout(function() {
                try {
                    if (pollTimer) clearInterval(pollTimer);

                    var lastCandidateId = getCandidateId();
                    var lastHasResume = false;
                    pollTimer = setInterval(function() {
                        try {
                            var candidateId = getCandidateId();
                            var hasResume = isResumePage();
                            if (candidateId !== lastCandidateId) {
                                // URL 变了（切换候选人）
                                lastCandidateId = candidateId;
                                lastHasResume = hasResume;
                                ANALYZED_CACHE = {};
                                ANALYZING_SET = {};
                                DETECTION_FAILED = {};
                                var oldCard = document.getElementById('ai-screener-result-card');
                                if (oldCard) oldCard.remove();
                                if (isResumeUrl()) handlePageChange();
                            } else if (!lastHasResume && hasResume) {
                                // URL 没变，但弹窗出现了简历（点击在线简历按钮后）
                                lastHasResume = true;
                                DETECTION_FAILED = {};
                                handlePageChange();
                            } else if (lastHasResume && !hasResume) {
                                // 弹窗关闭，简历消失
                                lastHasResume = false;
                                var oldCard = document.getElementById('ai-screener-result-card');
                                if (oldCard) oldCard.remove();
                            }
                        } catch (e) {}
                    }, 500);

                    if (isResumeUrl()) handlePageChange();
                } catch (e) {}
            }, 1000);
        } catch (e) {}
    }

    init();
})();
