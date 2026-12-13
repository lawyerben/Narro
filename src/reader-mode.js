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
  overflow-y: auto !important;
  overflow-x: hidden !important;
  scrollbar-width: none !important;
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
  --nr-font: 19px;
  background: var(--nr-bg);
  color: var(--nr-fg);
}
#${READER_HOST_ID}::-webkit-scrollbar {
  display: none !important;
  width: 0 !important;
  height: 0 !important;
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

const SCROLLBAR_HOST_ID = 'narro-reader-scrollbar';
const MIN_THUMB_PX = 40;
const TRACK_PAD_PX = 4;

const SCROLLBAR_CSS = `
:host { color-scheme: light dark; }
.track {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: 14px;
  box-sizing: border-box;
  border-left: 1px solid transparent;
  background: transparent;
  user-select: none;
  touch-action: none;
  transition: border-color 120ms ease, background-color 120ms ease;
  --sb-thumb: rgba(0, 0, 0, 0.38);
  --sb-thumb-hover: rgba(0, 0, 0, 0.52);
  --sb-border: rgba(0, 0, 0, 0.14);
  --sb-track-hover: rgba(0, 0, 0, 0.02);
}
.track[hidden] { display: none; }
@media (prefers-color-scheme: dark) {
  .track[data-theme="auto"] {
    --sb-thumb: rgba(255, 255, 255, 0.50);
    --sb-thumb-hover: rgba(255, 255, 255, 0.58);
    --sb-border: rgba(255, 255, 255, 0.14);
    --sb-track-hover: rgba(255, 255, 255, 0.02);
  }
}
.track[data-theme="dark"] {
  --sb-thumb: rgba(255, 255, 255, 0.50);
  --sb-thumb-hover: rgba(255, 255, 255, 0.58);
  --sb-border: rgba(255, 255, 255, 0.14);
  --sb-track-hover: rgba(255, 255, 255, 0.02);
}
.track[data-theme="sepia"] {
  --sb-thumb: rgba(59, 47, 33, 0.38);
  --sb-thumb-hover: rgba(59, 47, 33, 0.52);
  --sb-border: rgba(59, 47, 33, 0.14);
  --sb-track-hover: rgba(59, 47, 33, 0.02);
}
.track:hover,
.track.dragging {
  border-left-color: var(--sb-border);
  background: var(--sb-track-hover);
}
.thumb {
  position: absolute;
  top: 0;
  right: 2px;
  width: 6px;
  border-radius: 999px;
  background: var(--sb-thumb);
  transition: width 120ms ease, right 120ms ease, background-color 120ms ease;
}
.track:hover .thumb,
.track.dragging .thumb {
  width: 9px;
  right: 1px;
  background: var(--sb-thumb-hover);
}
`;

function isDarkBackground(el, win) {
  const bg = win?.getComputedStyle?.(el)?.backgroundColor || '';
  const m = bg.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (!m) return false;
  return (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000 < 128;
}

function createOverlayScrollbar(doc, scrollEl, contentEl) {
  const win = doc.defaultView || globalThis;
  const host = doc.createElement('div');
  host.id = SCROLLBAR_HOST_ID;
  host.style.cssText = 'all: initial; position: fixed; top: 0; right: 0; height: 100vh; height: 100dvh; width: 14px; z-index: 2147483646; pointer-events: none;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>${SCROLLBAR_CSS}</style><div class="track" hidden><div class="thumb"></div></div>`;
  const track = root.querySelector('.track');
  const thumb = root.querySelector('.thumb');

  let metrics = { maxScroll: 0, availH: 0, thumbH: 0, maxTop: 0 };

  function update() {
    const clientH = scrollEl.clientHeight;
    const scrollH = scrollEl.scrollHeight;
    const maxScroll = scrollH - clientH;
    if (maxScroll <= 1 || clientH <= 0) {
      track.hidden = true;
      host.style.pointerEvents = 'none';
      metrics = { maxScroll: 0, availH: 0, thumbH: 0, maxTop: 0 };
      return;
    }
    const availH = Math.max(0, clientH - TRACK_PAD_PX * 2);
    const thumbH = Math.max(MIN_THUMB_PX, Math.min(availH, Math.round((clientH / scrollH) * availH)));
    const maxTop = Math.max(0, availH - thumbH);
    const ratio = Math.min(1, Math.max(0, scrollEl.scrollTop / maxScroll));
    const top = TRACK_PAD_PX + ratio * maxTop;
    metrics = { maxScroll, availH, thumbH, maxTop };
    thumb.style.height = `${thumbH}px`;
    thumb.style.transform = `translateY(${top}px)`;
    track.hidden = false;
    host.style.pointerEvents = 'auto';
  }

  function setTheme(theme) {
    const effective = theme !== 'sepia' && isDarkBackground(scrollEl, win) ? 'dark' : theme;
    track.dataset.theme = effective;
  }

  let drag = null;
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || metrics.maxScroll <= 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.target === thumb) {
      drag = { startY: e.clientY, startScrollTop: scrollEl.scrollTop };
    } else {
      const targetTop = Math.max(0, Math.min(metrics.maxTop, e.clientY - TRACK_PAD_PX - metrics.thumbH / 2));
      scrollEl.scrollTop = metrics.maxTop > 0 ? (targetTop / metrics.maxTop) * metrics.maxScroll : 0;
      drag = { startY: e.clientY, startScrollTop: scrollEl.scrollTop };
    }
    track.classList.add('dragging');
    track.setPointerCapture?.(e.pointerId);
  });

  track.addEventListener('pointermove', (e) => {
    if (!drag || metrics.maxTop <= 0) return;
    e.preventDefault();
    const deltaY = e.clientY - drag.startY;
    scrollEl.scrollTop = drag.startScrollTop + (deltaY / metrics.maxTop) * metrics.maxScroll;
  });

  const endDrag = (e) => {
    if (!drag) return;
    drag = null;
    track.classList.remove('dragging');
    if (e?.pointerId != null) track.releasePointerCapture?.(e.pointerId);
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  const onScroll = () => update();
  scrollEl.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener?.('resize', onScroll, { passive: true });

  let ro = null;
  if (typeof win.ResizeObserver === 'function') {
    ro = new win.ResizeObserver(onScroll);
    ro.observe(scrollEl);
    ro.observe(contentEl);
  }

  doc.documentElement.append(host);
  let themeTimer = null;

  return {
    host,
    update,
    setTheme,
    scheduleSync(theme) {
      clearTimeout(themeTimer);
      themeTimer = setTimeout(() => { setTheme(theme); update(); }, 150);
    },
    destroy() {
      clearTimeout(themeTimer);
      scrollEl.removeEventListener('scroll', onScroll);
      win.removeEventListener?.('resize', onScroll);
      ro?.disconnect();
      host.remove();
    },
  };
}

export function createReaderMode({ doc = document, onClose } = {}) {
  let overlay = null;
  let articleEl = null;
  let scrollbar = null;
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
    scrollbar?.setTheme(prefs.theme);
    scrollbar?.update();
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
    scrollbar = createOverlayScrollbar(doc, overlay, articleEl);
    applyPrefs();
    scrollbar.scheduleSync(prefs.theme);
    doc.defaultView?.requestAnimationFrame?.(() => {
      scrollbar?.setTheme(prefs.theme);
      scrollbar?.update();
    });
    overlay.focus?.({ preventScroll: true });
    return true;
  }

  function close() {
    if (!overlay) return;
    scrollbar?.destroy();
    scrollbar = null;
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
    containsTarget: (target) => !!overlay?.querySelector('.nr-controls')?.contains(target)
      || target === scrollbar?.host
      || !!scrollbar?.host?.contains?.(target),
  };
}
