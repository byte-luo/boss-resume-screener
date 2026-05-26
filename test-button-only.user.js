// ==UserScript==
// @name         [测试] 按钮测试
// @namespace    test
// @version      1.1
// @include      *
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    document.body.appendChild((function() {
        var btn = document.createElement('button');
        btn.textContent = '测试按钮';
        btn.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:99999;background:red;color:#fff;border:none;border-radius:8px;padding:12px 16px;font-size:14px;cursor:pointer;';
        btn.onclick = function() { alert('OK'); };
        return btn;
    })());
})();
