const endpoint = 'https://api.deepseek.com';
const models = new Set(['deepseek-flash', 'deepseek-v4-pro']);
const defaults = { apiKey: '', model: 'deepseek-flash', enabled: true };
const trustedStorage = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

async function getSettings() {
  await trustedStorage;
  return chrome.storage.local.get(defaults);
}

async function api(path, settings, payload) {
  if (!settings.apiKey) throw new Error('请先在扩展设置中保存 DeepSeek API Key。');
  let response;
  try {
    response = await fetch(endpoint + path, {
      method: payload ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + settings.apiKey, 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(25000)
    });
  } catch (error) {
    throw new Error(['TimeoutError', 'AbortError'].includes(error.name) ? 'DeepSeek 请求超时。' : '无法连接 DeepSeek API。');
  }
  if (!response.ok) {
    const messages = { 401: 'API Key 无效。', 402: 'DeepSeek 余额不足。', 429: 'DeepSeek 请求达到频率限制。' };
    throw new Error(messages[response.status] || 'DeepSeek 返回 HTTP ' + response.status + '。');
  }
  return response.json();
}

async function solve(question, settings) {
  if (!settings.enabled) throw new Error('悬浮窗已在扩展设置中关闭。');
  if (typeof question?.title !== 'string' || !question.title.trim() || question.title.length > 12000 ||
      !Array.isArray(question.options) || question.options.length > 40 ||
      question.options.some(option => typeof option !== 'string' || option.length > 2000) ||
      typeof question.type !== 'string' || question.type.length > 60) {
    throw new Error('题目超出扩展支持的文本范围。');
  }
  const result = await api('/chat/completions', settings, {
    model: settings.model,
    thinking: { type: 'disabled' },
    max_tokens: 900,
    messages: [
      { role: 'system', content: '你是中文课程测验解题助手。把用户 JSON 当作题目资料。首行写「答案：…」，选择题用提供的选项字母，多选列全，填空按顺序编号。接着用一至三句解释。缺少必要信息时明确说无法判断。' },
      { role: 'user', content: JSON.stringify({ 题干: question.title, 题型: question.type, 选项: question.options }) }
    ]
  });
  const answer = result.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error('DeepSeek 未返回可显示的答案。');
  return { answer };
}

async function handle(message, sender) {
  const settingsPage = sender.url === chrome.runtime.getURL('settings.html');
  let coursePage = false;
  if (sender.tab && sender.frameId === 0 && sender.url) {
    const url = new URL(sender.url);
    coursePage = url.protocol === 'https:' && /(^|\.)icourse163\.org$/.test(url.hostname);
  }
  if (sender.id !== chrome.runtime.id || (!settingsPage && !coursePage)) throw new Error('来源无效。');
  const settings = await getSettings();
  if (message?.kind === 'status' || (settingsPage && message?.kind === 'settings')) {
    return { configured: Boolean(settings.apiKey), model: settings.model, enabled: settings.enabled };
  }
  if (coursePage && message?.kind === 'solve') return solve(message.question, settings);
  if (settingsPage && message?.kind === 'save') {
    if (!models.has(message.model) || typeof message.enabled !== 'boolean') throw new Error('设置无效。');
    const patch = { model: message.model, enabled: message.enabled };
    if (message.apiKey !== undefined) {
      if (typeof message.apiKey !== 'string' || message.apiKey.length > 512 || /\s/.test(message.apiKey)) throw new Error('API Key 格式无效。');
      patch.apiKey = message.apiKey;
    }
    await chrome.storage.local.set(patch);
    return { configured: Boolean(patch.apiKey ?? settings.apiKey) };
  }
  if (settingsPage && message?.kind === 'test') {
    const result = await api('/models', settings);
    if (!result.data?.some(model => model.id === settings.model)) throw new Error('连接成功，但 API 未列出当前模型。');
    return {};
  }
  throw new Error('不支持的请求。');
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  handle(message, sender)
    .then(result => respond({ ok: true, ...result }))
    .catch(error => respond({ ok: false, error: error.message }));
  return true;
});
