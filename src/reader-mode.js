// Minimalist in-page reading mode overlay (inspired by Chrome's built-in Reading Mode).
// Rendered in Light DOM with strict scoped styles so Narro's CSS.highlights, caretPositionFromPoint,
// text selection, and floating toolbar (z-index 2147483647) all work seamlessly on top of it.
import { findContentRoot } from './text.js';

export const READER_HOST_ID = 'narro-reader-mode';
const READER_STYLE_ID = 'narro-reader-mode-style';
const READER_PREFS_KEY = 'readerModePrefs';

const THEMES = ['auto', 'light', 'sepia', 'dark'];
const THEME_LABELS = { auto: 'Theme: Auto', light: 'Theme: Light', sepia: 'Theme: Sepia', dark: 'Theme: Dark' };
const MIN_FONT = 15;
const MAX_FONT = 28;
const DEFAULT_PREFS = { fontSize: 19, theme: 'auto' };

const STRIP_SELECTOR = [
  'script', 'style', 'noscript', 'template', 'iframe', 'object', 'embed',
  'form', 'button', 'input', 'select', 'textarea', 'canvas', 'audio', 'video',
  'nav', 'aside', 'footer',
  '[role="navigation"]', '[role="complementary"]', '[role="banner"]',
  '[role="contentinfo"]', '[role="search"]', '[role="dialog"]', '[role="alert"]',
  '[hidden]', '[aria-hidden="true"]',
  '#ai-reader-host', `#${READER_HOST_ID}`,
].join(', ');

const ALLOWED_TAGS = new Set([
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'P', 'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'HEADER',
  'UL', 'OL', 'LI', 'DL', 'DT', 'DD',
  'BLOCKQUOTE', 'PRE', 'CODE', 'KBD', 'SAMP',
  'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'CAPTION',
  'FIGURE', 'FIGCAPTION', 'IMG', 'HR', 'BR',
  'A', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'INS', 'MARK', 'SMALL', 'SUB', 'SUP', 'SPAN', 'ABBR', 'TIME', 'Q', 'CITE',
]);

const isVisible = (el) => !el.closest?.('[hidden], [aria-hidden="true"]')
  && (!el.checkVisibility || el.checkVisibility({ visibilityProperty: true }));

function cleanTitle(doc, root) {
  const heading = root.querySelector?.('h1') || doc.querySelector('article h1, main h1, h1');
  const h1Text = heading && isVisible(heading) ? heading.textContent.trim().replace(/\s+/g, ' ') : '';
  if (h1Text) return h1Text;
  return (doc.title || '').trim();
}

function sanitizeNode(node, doc) {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.data);
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const tag = node.tagName.toUpperCase();
  if (node.matches?.(STRIP_SELECTOR)) return null;
  if (node.checkVisibility && !node.checkVisibility({ visibilityProperty: true })
    && doc.defaultView?.getComputedStyle?.(node)?.display !== 'contents') return null;

  // Unwrap unknown/wrapper elements while preserving their readable children.
  if (!ALLOWED_TAGS.has(tag)) {
    const frag = doc.createDocumentFragment();
    for (const child of node.childNodes) {
      const cleaned = sanitizeNode(child, doc);
      if (cleaned) frag.append(cleaned);
    }
    return frag.childNodes.length ? frag : null;
  }

  if (tag === 'IMG') {
    const src = node.currentSrc || node.getAttribute('src') || '';
    if (!src || src.startsWith('javascript:')) return null;
    const img = doc.createElement('img');
    img.src = src;
    const alt = node.getAttribute('alt');
    if (alt) img.alt = alt;
    img.loading = 'lazy';
    return img;
  }

  if (tag === 'BR' || tag === 'HR') return doc.createElement(tag.toLowerCase());

  const out = doc.createElement(tag.toLowerCase());
  if (tag === 'A') {
    const href = node.getAttribute('href') || '';
    if (/^(https?:|mailto:|#)/i.test(href)) {
      out.href = href;
      if (!href.startsWith('#')) {
        out.target = '_blank';
        out.rel = 'noopener noreferrer';
      }
    }
  } else if (tag === 'TD' || tag === 'TH') {
    const colspan = node.getAttribute('colspan');
    const rowspan = node.getAttribute('rowspan');
    if (colspan) out.setAttribute('colspan', colspan);
    if (rowspan) out.setAttribute('rowspan', rowspan);
  }

  for (const child of node.childNodes) {
    const cleaned = sanitizeNode(child, doc);
    if (cleaned) out.append(cleaned);
  }

  // Drop empty non-media containers so the reading layout stays clean.
  if (!out.textContent.trim() && !out.querySelector('img, hr')) return null;
  return out;
}

/**
 * Extracts the main readable article from `doc` into `{ title, body }`, where `body` is a clean
 * DocumentFragment ready to mount inside the minimalist reading view, or null if nothing readable exists.
 */
export function extractReadableContent(doc = document) {
  const root = findContentRoot(doc);
  if (!root) return null;

  const body = doc.createDocumentFragment();

  if (root.tagName === 'PRE') {
    const lines = root.textContent.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const p = doc.createElement('p');
      p.textContent = trimmed;
      body.append(p);
    }
    if (!body.childNodes.length) return null;
    const fileTitle = (doc.title || '').trim();
    return { title: fileTitle, body };
  }

  const title = cleanTitle(doc, root);
  for (const child of root.childNodes) {
    const cleaned = sanitizeNode(child, doc);
    if (cleaned) body.append(cleaned);
  }

  if (!body.textContent.trim()) return null;

  // Avoid duplicating the article title if the extracted body already starts with the same <h1>.
  const firstH1 = body.querySelector('h1');
  const firstH1Text = firstH1?.textContent.trim().replace(/\s+/g, ' ');
  const showTitle = title && (!firstH1Text || firstH1Text !== title);
  return { title: showTitle ? title : '', body };
}

const READER_CSS = `
#${READER_HOST_ID} {
  all: initial;
  display: block !important;
  position: fixed !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100vh !important;
  height: 100dvh !important;
  max-height: 100dvh !important;
  z-index: 2147483645 !important;
  overflow-y: scroll !important;
  overflow-x: hidden !important;
  scrollbar-width: auto !important;
  scrollbar-color: auto !important;
  color-scheme: light dark;
  box-sizing: border-box !important;
  outline: none !important;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
  --nr-bg: #ffffff;
  --nr-fg: #1f1f22;
  --nr-muted: #6b6b70;
  --nr-surface: rgba(0, 0, 0, 0.05);
  --nr-border: rgba(0, 0, 0, 0.1);
  --nr-link: #1d6ce0;
  --nr-bar-bg: rgba(255, 255, 255, 0.78);
  --nr-scroll-track: transparent;
  --nr-scroll-track-hover: rgba(0, 0, 0, 0.03);
  --nr-scroll-track-border: rgba(0, 0, 0, 0.14);
  --nr-scroll-thumb: rgba(0, 0, 0, 0.42);
  --nr-scroll-thumb-hover: rgba(0, 0, 0, 0.54);
  --nr-font: 19px;
  background: var(--nr-bg);
  color: var(--nr-fg);
}
#${READER_HOST_ID}[data-theme="light"] {
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  #${READER_HOST_ID}[data-theme="auto"] {
    color-scheme: dark;
    --nr-bg: #1e1e20;
    --nr-fg: #e2e2e5;
    --nr-muted: #9a9aa2;
    --nr-surface: rgba(255, 255, 255, 0.07);
    --nr-border: rgba(255, 255, 255, 0.12);
    --nr-link: #7ab0ff;
    --nr-bar-bg: rgba(34, 34, 38, 0.78);
    --nr-scroll-track-hover: rgba(255, 255, 255, 0.03);
    --nr-scroll-track-border: rgba(255, 255, 255, 0.14);
    --nr-scroll-thumb: rgba(255, 255, 255, 0.48);
    --nr-scroll-thumb-hover: rgba(255, 255, 255, 0.58);
  }
}
#${READER_HOST_ID}[data-theme="dark"] {
  color-scheme: dark;
  --nr-bg: #1e1e20;
  --nr-fg: #e2e2e5;
  --nr-muted: #9a9aa2;
  --nr-surface: rgba(255, 255, 255, 0.07);
  --nr-border: rgba(255, 255, 255, 0.12);
  --nr-link: #7ab0ff;
  --nr-bar-bg: rgba(34, 34, 38, 0.78);
  --nr-scroll-track-hover: rgba(255, 255, 255, 0.03);
  --nr-scroll-track-border: rgba(255, 255, 255, 0.14);
  --nr-scroll-thumb: rgba(255, 255, 255, 0.48);
  --nr-scroll-thumb-hover: rgba(255, 255, 255, 0.58);
}
#${READER_HOST_ID}[data-theme="sepia"] {
  color-scheme: light;
  --nr-bg: #f6efe0;
  --nr-fg: #3b2f21;
  --nr-muted: #786552;
  --nr-surface: rgba(59, 47, 33, 0.06);
  --nr-border: rgba(59, 47, 33, 0.14);
  --nr-link: #8f4f1d;
  --nr-bar-bg: rgba(246, 239, 224, 0.85);
  --nr-scroll-track-hover: rgba(59, 47, 33, 0.03);
  --nr-scroll-track-border: rgba(59, 47, 33, 0.14);
  --nr-scroll-thumb: rgba(59, 47, 33, 0.40);
  --nr-scroll-thumb-hover: rgba(59, 47, 33, 0.52);
}
#${READER_HOST_ID}::-webkit-scrollbar {
  display: block !important;
  width: 14px !important;
  height: 14px !important;
  background: transparent !important;
}
#${READER_HOST_ID}::-webkit-scrollbar-button {
  display: none !important;
  width: 0 !important;
  height: 0 !important;
}
#${READER_HOST_ID}::-webkit-scrollbar-track {
  background: var(--nr-scroll-track) !important;
  border-left: 1px solid transparent !important;
}
#${READER_HOST_ID}::-webkit-scrollbar-track:hover {
  background: var(--nr-scroll-track-hover) !important;
  border-left: 1px solid var(--nr-scroll-track-border) !important;
}
#${READER_HOST_ID}::-webkit-scrollbar-thumb {
  min-height: 44px !important;
  background-color: var(--nr-scroll-thumb) !important;
  border-radius: 999px !important;
  border: 3px solid transparent !important;
  border-left-width: 6px !important;
  border-right-width: 2px !important;
  background-clip: content-box !important;
}
#${READER_HOST_ID}::-webkit-scrollbar-thumb:hover,
#${READER_HOST_ID}::-webkit-scrollbar-thumb:active {
  background-color: var(--nr-scroll-thumb-hover) !important;
  border: 2px solid transparent !important;
  border-left-width: 3px !important;
  border-right-width: 1px !important;
  background-clip: content-box !important;
}
#${READER_HOST_ID}, #${READER_HOST_ID} * {
  box-sizing: border-box;
}
#${READER_HOST_ID} .nr-controls {
  position: fixed;
  top: 14px;
  right: 22px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  background: var(--nr-bar-bg);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--nr-border);
  border-radius: 999px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
  user-select: none;
}
#${READER_HOST_ID} .nr-btn {
  all: unset;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 30px;
  padding: 0 7px;
  border-radius: 999px;
  font: 600 13px/1 system-ui, sans-serif;
  color: var(--nr-fg);
  transition: background 0.15s ease;
}
#${READER_HOST_ID} .nr-btn:hover { background: var(--nr-surface); }
#${READER_HOST_ID} .nr-btn:focus-visible { outline: 2px solid #4fb56e; outline-offset: 1px; }
#${READER_HOST_ID} .nr-btn svg { width: 16px; height: 16px; fill: currentColor; }
#${READER_HOST_ID} .nr-sep {
  width: 1px;
  height: 16px;
  margin: 0 3px;
  background: var(--nr-border);
}
#${READER_HOST_ID} .nr-article {
  max-width: 700px;
  margin: 0 auto;
  padding: 64px 28px 140px;
  font-size: var(--nr-font);
  line-height: 1.78;
  color: var(--nr-fg);
  overflow-wrap: break-word;
}
#${READER_HOST_ID} .nr-title,
#${READER_HOST_ID} .nr-article h1 {
  font-size: 1.75em;
  line-height: 1.3;
  font-weight: 700;
  margin: 0 0 0.75em;
  letter-spacing: -0.02em;
  color: var(--nr-fg);
}
#${READER_HOST_ID} .nr-article h2 { font-size: 1.38em; line-height: 1.35; font-weight: 700; margin: 1.5em 0 0.6em; color: var(--nr-fg); }
#${READER_HOST_ID} .nr-article h3 { font-size: 1.18em; line-height: 1.4; font-weight: 600; margin: 1.3em 0 0.5em; color: var(--nr-fg); }
#${READER_HOST_ID} .nr-article h4,
#${READER_HOST_ID} .nr-article h5,
#${READER_HOST_ID} .nr-article h6 { font-size: 1.05em; line-height: 1.4; font-weight: 600; margin: 1.2em 0 0.45em; color: var(--nr-fg); }
#${READER_HOST_ID} .nr-article p { margin: 0 0 1.05em; }
#${READER_HOST_ID} .nr-article ul,
#${READER_HOST_ID} .nr-article ol { margin: 0 0 1.05em; padding-left: 1.6em; }
#${READER_HOST_ID} .nr-article li { margin: 0.35em 0; }
#${READER_HOST_ID} .nr-article blockquote {
  margin: 1.2em 0;
  padding: 0.3em 0 0.3em 1em;
  border-left: 3px solid var(--nr-border);
  color: var(--nr-muted);
}
#${READER_HOST_ID} .nr-article pre {
  margin: 1.2em 0;
  padding: 14px 16px;
  overflow-x: auto;
  border-radius: 10px;
  background: var(--nr-surface);
  font: 0.84em/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
#${READER_HOST_ID} .nr-article code {
  padding: 0.12em 0.35em;
  border-radius: 5px;
  background: var(--nr-surface);
  font: 0.86em/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
#${READER_HOST_ID} .nr-article pre code { padding: 0; background: none; font-size: 1em; }
#${READER_HOST_ID} .nr-article a { color: var(--nr-link); text-decoration: underline; text-underline-offset: 2px; }
#${READER_HOST_ID} .nr-article img { display: block; max-width: 100%; height: auto; margin: 1.2em auto; border-radius: 8px; }
#${READER_HOST_ID} .nr-article figure { margin: 1.2em 0; }
#${READER_HOST_ID} .nr-article figcaption { margin-top: 0.4em; text-align: center; font-size: 0.85em; color: var(--nr-muted); }
#${READER_HOST_ID} .nr-article hr { border: 0; border-top: 1px solid var(--nr-border); margin: 1.6em 0; }
#${READER_HOST_ID} .nr-article table { width: 100%; border-collapse: collapse; margin: 1.2em 0; font-size: 0.9em; }
#${READER_HOST_ID} .nr-article th,
#${READER_HOST_ID} .nr-article td { padding: 8px 10px; border: 1px solid var(--nr-border); text-align: left; }
#${READER_HOST_ID} .nr-article th { background: var(--nr-surface); font-weight: 600; }
`;

export function createReaderMode({ doc = document, onClose } = {}) {
  let overlay = null;
  let articleEl = null;
  let styleEl = null;
  let prevOverflow = '';
  let prefs = { ...DEFAULT_PREFS };

  function loadPrefs() {
    const get = globalThis.chrome?.storage?.local?.get;
    if (!get) return Promise.resolve();
    return globalThis.chrome.storage.local.get(READER_PREFS_KEY)
      .then((stored) => {
        const saved = stored?.[READER_PREFS_KEY];
        if (saved && typeof saved === 'object') {
          if (Number.isFinite(saved.fontSize)) prefs.fontSize = Math.min(MAX_FONT, Math.max(MIN_FONT, saved.fontSize));
          if (THEMES.includes(saved.theme)) prefs.theme = saved.theme;
        }
      })
      .catch(() => {});
  }

  function savePrefs() {
    globalThis.chrome?.storage?.local?.set({ [READER_PREFS_KEY]: prefs }).catch?.(() => {});
  }

  function applyPrefs() {
    if (!overlay) return;
    overlay.dataset.theme = prefs.theme;
    overlay.style.setProperty('--nr-font', `${prefs.fontSize}px`);
    const themeBtn = overlay.querySelector('.nr-theme');
    if (themeBtn) themeBtn.title = THEME_LABELS[prefs.theme];
  }

  async function open() {
    if (overlay) return true;
    const extracted = extractReadableContent(doc);
    if (!extracted) return false;

    await loadPrefs();

    if (!styleEl || !styleEl.isConnected) {
      styleEl = doc.createElement('style');
      styleEl.id = READER_STYLE_ID;
      styleEl.textContent = READER_CSS;
      (doc.head || doc.documentElement).append(styleEl);
    }

    overlay = doc.createElement('div');
    overlay.id = READER_HOST_ID;
    overlay.tabIndex = -1;
    overlay.setAttribute('role', 'region');
    overlay.setAttribute('aria-label', 'Reading mode');

    const controls = doc.createElement('div');
    controls.className = 'nr-controls';
    controls.innerHTML = `
      <button type="button" class="nr-btn nr-dec" title="Smaller text" aria-label="Smaller text">A-</button>
      <button type="button" class="nr-btn nr-inc" title="Larger text" aria-label="Larger text">A+</button>
      <span class="nr-sep" aria-hidden="true"></span>
      <button type="button" class="nr-btn nr-theme" title="Theme" aria-label="Switch theme">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.39 5.39 0 0 1-4.4 2.26 5.4 5.4 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z"/></svg>
      </button>
      <span class="nr-sep" aria-hidden="true"></span>
      <button type="button" class="nr-btn nr-close" title="Exit reading mode" aria-label="Exit reading mode">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7l-1.4-1.4L9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/></svg>
      </button>
    `;

    articleEl = doc.createElement('article');
    articleEl.className = 'nr-article';
    if (extracted.title) {
      const h1 = doc.createElement('h1');
      h1.className = 'nr-title';
      h1.textContent = extracted.title;
      articleEl.append(h1);
    }
    articleEl.append(extracted.body);

    overlay.append(controls, articleEl);
    applyPrefs();

    controls.querySelector('.nr-dec').onclick = () => {
      prefs.fontSize = Math.max(MIN_FONT, prefs.fontSize - 1);
      applyPrefs();
      savePrefs();
    };
    controls.querySelector('.nr-inc').onclick = () => {
      prefs.fontSize = Math.min(MAX_FONT, prefs.fontSize + 1);
      applyPrefs();
      savePrefs();
    };
    controls.querySelector('.nr-theme').onclick = () => {
      prefs.theme = THEMES[(THEMES.indexOf(prefs.theme) + 1) % THEMES.length];
      applyPrefs();
      savePrefs();
    };
    controls.querySelector('.nr-close').onclick = () => {
      close();
      onClose?.();
    };

    prevOverflow = doc.documentElement.style.overflow;
    doc.documentElement.style.overflow = 'hidden';
    doc.documentElement.append(overlay);
    overlay.focus?.({ preventScroll: true });
    return true;
  }

  function close() {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    articleEl = null;
    doc.documentElement.style.overflow = prevOverflow;
  }

  return {
    open,
    close,
    isOpen: () => !!overlay,
    articleElement: () => articleEl,
    scrollContainer: () => overlay,
    containsTarget: (target) => !!overlay?.querySelector('.nr-controls')?.contains(target),
  };
}
