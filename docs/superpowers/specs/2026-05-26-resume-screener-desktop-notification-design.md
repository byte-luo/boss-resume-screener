# BOSS直聘AI简历筛选助手 — 桌面通知增强设计

**Goal:** 当AI判断候选人为高匹配时，通过浏览器桌面通知即时提醒用户，避免错过优质简历。

**Architecture:** 在现有AI分析回调链中插入一个轻量级通知模块。分析完成后若 `worth_viewing === true` 且用户开启通知开关，则调用 `Notification API` 弹出提醒。使用会话级 `Set` 去重，避免同一候选人反复弹窗。

---

## 组件变更

### 1. 配置管理 (`resume-screener.user.js`)

- `DEFAULT_CONFIG` 新增字段：`enableDesktopNotify: true`
- 设置面板新增复选框：「匹配时弹桌面通知」
- `saveConfigFromUI` 读取该复选框并序列化存储

### 2. 通知模块 (`resume-screener.user.js`)

新增函数：

```javascript
function requestNotifyPermission()
function notifyIfMatched(candidateId, result, config)
```

行为：
- `requestNotifyPermission`: 在 `init()` 中异步调用，提前申请通知权限，避免首次触发时才弹权限框打断体验。
- `notifyIfMatched`: 检查 `config.enableDesktopNotify`、`result.worth_viewing`、`Notification.permission === 'granted'`、以及该 `candidateId` 是否已通知过。四项全满足则弹出通知。

通知内容：
- 标题：`BOSS直聘 - 发现匹配候选人`
- 正文：`result.reason`（AI给出的匹配理由）

### 3. 去重机制

```javascript
const NOTIFIED_SET = new Set();
```

- `notifyIfMatched` 在弹窗前将 `candidateId` 写入 `NOTIFIED_SET`
- 若 `candidateId` 已存在，直接跳过
- 页面刷新后集合清空，符合"本次浏览会话"的语义

### 4. 集成点

在 `analyzeResume` 的回调中（`handlePageChange` 内），`createResultCard` 之后调用 `notifyIfMatched(candidateId, result, config)`。

---

## 错误处理

| 场景 | 行为 |
|------|------|
| 用户拒绝通知权限 | `requestNotifyPermission` 返回 denied，后续 `notifyIfMatched` 静默跳过，console 打印一条日志 |
| 浏览器不支持 Notification API | 静默跳过，不报错 |
| AI 返回异常 / 网络超时 | 走现有 fallback 逻辑，`worth_viewing` 为 false，不触发通知 |
| 同一人重复打开 | `NOTIFIED_SET` 拦截，不重复弹窗 |

---

## 测试策略

- 单元测试：在 `test-config.js` 中验证 `deserializeConfig` 对新增字段的兼容（旧配置无 `enableDesktopNotify` 时应回退到 `true`）
- Mock 测试：Mock `window.Notification`，验证 `notifyIfMatched` 在四种条件下的调用情况（开/关配置、匹配/不匹配、有/无权限、已/未通知）
