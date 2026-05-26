// 代理 DeepSeek API 请求，绕过 CORS 限制
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
    if (request.action !== 'callDeepSeek') return;

    fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + request.apiKey },
        body: JSON.stringify({
            model: request.model || 'deepseek-chat',
            messages: [
                { role: 'system', content: '你是一位资深HR，请根据职位要求对候选人简历进行初筛，输出JSON格式结果。' },
                { role: 'user', content: request.prompt }
            ],
            temperature: 0.1,
            max_tokens: 300
        })
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
        sendResponse({ success: true, data: data });
    })
    .catch(function(err) {
        sendResponse({ success: false, error: err.message });
    });

    return true; // 保持消息通道开放，等待异步响应
});
