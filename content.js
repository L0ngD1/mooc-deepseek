(() => {
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;bottom:20px;right:20px;z-index:2147483647;width:min(380px,calc(100vw - 40px))';
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `
    <style>
      *{box-sizing:border-box}
      :host{color-scheme:light}
      section{font:14px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;color:#172c34;background:#f7faf9;border:1px solid #9fb4b3;border-radius:12px;box-shadow:0 8px 30px #1d343633;overflow:hidden}
      header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:#e4efed}
      button{border:1px solid #9fb4b3;border-radius:6px;background:white;color:#19463e;padding:4px 7px;cursor:pointer;font:inherit}
      button:focus-visible{outline:2px solid #006950;outline-offset:2px}
      .buttons{display:flex;gap:5px}
      #status{margin:0;padding:9px 12px;color:#526365}
      ol{list-style:none;margin:0;padding:0 12px;max-height:min(53vh,440px);overflow:auto;overscroll-behavior:contain}
      li{padding:9px 0;border-top:1px solid #dfe8e6;overflow-wrap:anywhere}
      li strong{color:#006950}
      .title{display:block;color:#526365;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .answer{margin:4px 0 0;white-space:pre-wrap}
    </style>
    <section aria-label="MOOC 答案窗">
      <header><strong>DeepSeek 参考答案</strong><div class="buttons"><button id="retry" type="button" hidden>重试</button><button id="toggle" type="button" aria-expanded="true" aria-controls="content">收起</button></div></header>
      <div id="content"><p id="status" role="status"></p><ol id="answers"></ol></div>
    </section>
  `;
  const summary = shadow.getElementById('status');
  const list = shadow.getElementById('answers');
  const retry = shadow.getElementById('retry');
  const toggle = shadow.getElementById('toggle');
  const entries = new Map();
  let pendingScan;
  let questions = [];
  let route = '';
  let settings;
  let requesting = false;
  let updating = false;
  let pausedByRateLimit = false;
  let sessionBlocked = false;

  toggle.addEventListener('click', () => {
    const body = shadow.getElementById('content');
    body.hidden = !body.hidden;
    toggle.textContent = body.hidden ? '展开' : '收起';
    toggle.setAttribute('aria-expanded', String(!body.hidden));
  });

  retry.addEventListener('click', async () => {
    pausedByRateLimit = false;
    sessionBlocked = false;
    for (const entry of entries.values()) if (entry.state === 'error') entry.state = 'waiting';
    await refreshSettings();
  });

  async function send(message) {
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw new Error(result?.error || '扩展通信失败，请刷新页面。');
    return result;
  }

  function render() {
    if (questions.length === 0 || settings?.enabled === false) {
      host.remove();
      return;
    }
    if (!host.isConnected) document.documentElement.append(host);
    let complete = 0;
    let errors = 0;
    const rows = questions.map(({ question, entry }) => {
      const row = document.createElement('li');
      const label = document.createElement('strong');
      const title = document.createElement('span');
      const detail = document.createElement('p');
      label.textContent = '第 ' + question.number + ' 题';
      title.className = 'title';
      title.textContent = question.title;
      title.title = question.title;
      detail.className = 'answer';
      if (entry.state === 'done') complete++;
      if (entry.state === 'error') errors++;
      detail.textContent = entry.answer || entry.error ||
        (entry.state === 'image' ? '含图片或图形，当前版本需要手动判断。'
          : entry.state === 'loading' ? '正在获取答案…' : '等待处理');
      row.append(label, title, detail);
      return row;
    });
    list.replaceChildren(...rows);
    retry.hidden = !errors && !sessionBlocked;
    summary.textContent = sessionBlocked ? '已暂停，请检查 API 设置或余额后重试。'
      : pausedByRateLimit ? '已暂停，请稍后重试。'
      : !settings?.configured ? '请点击浏览器扩展图标，保存 DeepSeek API Key。'
      : '已生成 ' + complete + ' / ' + questions.length + ' 题' + (errors ? ' · ' + errors + ' 题失败' : '');
  }

  function scan() {
    const nextRoute = location.pathname + location.search + location.hash;
    if (route !== nextRoute) {
      entries.clear();
      pausedByRateLimit = false;
      sessionBlocked = false;
      route = nextRoute;
    }
    const nextQuestions = readMoocQuestions(document, location.pathname + location.hash);
    const nextEntries = nextQuestions.map(question => {
      const key = JSON.stringify([question.title, question.type, question.options, question.hasImage]);
      if (!entries.has(key)) entries.set(key, { question, state: question.hasImage ? 'image' : 'waiting' });
      return { question, entry: entries.get(key) };
    });
    // Keep results for earlier pages of a paginated quiz until its URL changes.
    if (entries.size > 300) {
      const onPage = new Set(nextEntries.map(item => item.entry));
      for (const [key, entry] of entries) if (!onPage.has(entry)) entries.delete(key);
    }
    const changed = nextEntries.length !== questions.length ||
      nextEntries.some((item, index) => item.entry !== questions[index].entry ||
        item.question.number !== questions[index].question.number);
    questions = nextEntries;
    if (changed) render();
    if (questions.length && !settings) void refreshSettings();
    else if (changed) void work();
  }

  async function refreshSettings() {
    if (updating || !questions.length) return;
    updating = true;
    try {
      const before = settings;
      settings = await send({ kind: 'status' });
      if (!before || settings.configured !== before.configured || settings.enabled !== before.enabled ||
          settings.model !== before.model) {
        if (before && settings.model !== before.model) {
          for (const entry of entries.values()) {
            if (entry.state === 'image') continue;
            Object.assign(entry, { state: 'waiting', answer: undefined, error: undefined });
          }
        }
        if (before && settings.configured && !before.configured) sessionBlocked = false;
        render();
      }
    } catch (error) {
      if (!host.isConnected) render();
      summary.textContent = error.message;
    } finally {
      updating = false;
    }
    void work();
  }

  async function work() {
    if (requesting || updating || !settings?.enabled || !settings.configured || pausedByRateLimit || sessionBlocked) return;
    const next = questions.find(item => item.entry.state === 'waiting')?.entry;
    if (!next) return;
    requesting = true;
    const model = settings.model;
    next.state = 'loading';
    next.error = undefined;
    render();
    try {
      const result = await send({ kind: 'solve', question: next.question });
      if (settings.model === model) Object.assign(next, { state: 'done', answer: result.answer });
    } catch (error) {
      if (settings.model === model && questions.some(item => item.entry === next)) {
        Object.assign(next, { state: 'error', error: error.message });
        pausedByRateLimit = error.message.includes('频率限制');
        sessionBlocked = /API Key|余额不足|通信失败|context invalidated|Receiving end/i.test(error.message);
      } else if (next.state === 'loading') {
        next.state = 'waiting';
      }
    } finally {
      requesting = false;
      render();
      void work();
    }
  }

  const schedule = () => { clearTimeout(pendingScan); pendingScan = setTimeout(scan, 220); };
  new MutationObserver(records => {
    if (records.every(record => record.type === 'childList' &&
      [...record.addedNodes, ...record.removedNodes].every(node => node === host))) return;
    schedule();
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  window.addEventListener('hashchange', schedule);
  window.addEventListener('popstate', schedule);
  window.addEventListener('focus', () => { scan(); void refreshSettings(); });
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      scan();
      if (questions.length) void refreshSettings();
    }
  }, 3000);
  scan();
})();
