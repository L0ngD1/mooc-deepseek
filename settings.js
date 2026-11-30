const form = document.getElementById('settings');
const key = document.getElementById('key');
const model = document.getElementById('model');
const enabled = document.getElementById('enabled');
const status = document.getElementById('status');
const controls = Array.from(form.elements);

async function send(message) {
  const result = await chrome.runtime.sendMessage(message);
  if (!result?.ok) throw new Error(result?.error || '无法读取扩展设置。');
  return result;
}

function showKeyState(configured) {
  key.value = '';
  key.placeholder = configured ? '已保存，输入可替换' : 'sk-…';
}

async function run(action) {
  controls.forEach(control => { control.disabled = true; });
  try {
    status.textContent = await action();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
}

async function save(remove = false) {
  const entered = key.value.trim();
  const result = await send({
    kind: 'save',
    model: model.value,
    enabled: enabled.checked,
    apiKey: remove ? '' : entered || undefined
  });
  showKeyState(result.configured);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  void run(async () => { await save(); return '已保存。返回测验页面即可使用。'; });
});
document.getElementById('test').onclick = () => run(async () => {
  await save();
  await send({ kind: 'test' });
  return '连接正常，当前模型可用。';
});
document.getElementById('remove').onclick = () => run(async () => {
  await save(true);
  return '已清除 API Key。';
});
void run(async () => {
  const result = await send({ kind: 'settings' });
  model.value = result.model;
  enabled.checked = result.enabled;
  showKeyState(result.configured);
  return result.configured ? '已保存 API Key。' : '请输入你的 DeepSeek API Key。';
});
