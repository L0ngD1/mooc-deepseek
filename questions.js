globalThis.readMoocQuestions = function readMoocQuestions(document, path) {
  if (!/\/(?:learn|quiz|test|exam|newExam)/i.test(path) || /\/(?:quiz|exam)(?:Result|Review)|\/learn\/testlist/i.test(path)) return [];
  const clean = text => text.replace(/[\u200b-\u200f\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  const visible = element => Boolean(element?.getClientRects().length) && getComputedStyle(element).visibility === 'visible';
  const read = element => visible(element) ? clean(element.innerText || '') : '';
  const image = element => Array.from(element?.querySelectorAll('img,canvas') || []).some(visible);
  const select = (root, selectors) => selectors.map(selector => root.querySelector(selector)).find(visible);
  const roots = Array.from(document.querySelectorAll('.u-questionItem,[class*="questionBody"]')).filter(visible);
  const questions = [];
  for (const root of roots) {
    if (roots.some(other => other !== root && root.contains(other))) continue;
    const titleNode = select(root, ['.j-title .j-richTxt', '.j-title .f-richEditorText', '[class*="questionInfo"]', '.j-title']);
    const title = read(titleNode);
    if (!title && !image(titleNode)) continue;
    const legacyOptions = root.querySelectorAll('.choices li');
    const candidates = legacyOptions.length ? legacyOptions : root.querySelectorAll('[class*="optionBody"]');
    const options = Array.from(candidates).filter(visible);
    const type = read(select(root, ['.j-type', '.type', '[class*="questionType"]'])).slice(0, 60);
    const explicitNumber = read(select(root, ['.j-index', '.j-number', '[class*="questionIndex"]', '[class*="questionNo"]']));
    const number = explicitNumber.match(/\d+/)?.[0] || title.match(/^(?:第\s*)?(\d+)\s*[.．、)）题]/)?.[1];
    questions.push({
      number: number || String(questions.length + 1),
      title,
      type,
      hasImage: image(titleNode) || options.some(image),
      options: options.map((option, index) => {
        const text = read(option);
        return /^[A-Z]\s*[.．、:：)）]/i.test(text) ? text : String.fromCharCode(65 + index) + '. ' + text;
      })
    });
  }
  return questions;
};
