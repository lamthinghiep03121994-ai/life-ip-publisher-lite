import { evaluate } from './driver.mjs';
export const douyinTopics = (tabId) => evaluate(tabId, `[...new Set([...document.querySelectorAll('[data-mention]')].map(e=>e.innerText.trim()).filter(Boolean))]`);
