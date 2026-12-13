import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const baseDom = new JSDOM('<!doctype html><html><head></head><body></body></html>');
globalThis.Node = baseDom.window.Node;
globalThis.NodeFilter = baseDom.window.NodeFilter;
globalThis.document = baseDom.window.document;

const { extractReadableContent, createReaderMode, READER_HOST_ID } = await import('../src/reader-mode.js');
const contentBundle = (await build({
  entryPoints: ['src/content.js'], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome116',
})).outputFiles[0].text;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('extractReadableContent cleans noise, preserves readable markup, and avoids duplicate h1', () => {
  const dom = new JSDOM(`<!doctype html><html><head><title>Fallback Title</title></head><body>
    <nav><a href="/home">Home</a></nav>
    <article>
      <h1>Main Article Heading</h1>
      <p style="color:red" class="ad-wrap">First readable paragraph with <a href="https://example.com/a">a link</a> and <a href="javascript:alert(1)">bad link</a>.</p>
      <script>window.evil = true;</script>
      <aside>Sidebar ads</aside>
      <div hidden>Hidden text</div>
      <ul><li>Bullet one.</li><li>Bullet two.</li></ul>
    </article>
    <footer>Site footer</footer>
  </body></html>`);

  const extracted = extractReadableContent(dom.window.document);
  assert.ok(extracted);
  assert.equal(extracted.title, '', 'avoids duplicating h1 already present in article body');

  const container = dom.window.document.createElement('div');
  container.append(extracted.body);

  assert.equal(container.querySelector('h1')?.textContent, 'Main Article Heading');
  assert.equal(container.querySelector('script, nav, aside, footer'), null);
  assert.doesNotMatch(container.textContent, /Sidebar ads|Hidden text|Home|Site footer/);

  const p = container.querySelector('p');
  assert.ok(p);
  assert.equal(p.getAttribute('style'), null);
  assert.equal(p.getAttribute('class'), null);
  const links = [...p.querySelectorAll('a')];
  assert.equal(links[0].getAttribute('href'), 'https://example.com/a');
  assert.equal(links[0].getAttribute('target'), '_blank');
  assert.equal(links[1].getAttribute('href'), null, 'javascript: links are stripped');
  assert.equal(container.querySelectorAll('li').length, 2);
  dom.window.close();

  // When <h1> lives outside <article>, extractReadableContent supplies it as extracted.title.
  const dom2 = new JSDOM(`<!doctype html><html><head><title>Page Title</title></head><body>
    <header><h1>External Heading</h1></header>
    <article><p>Body paragraph without an inline heading.</p></article>
  </body></html>`);
  const extracted2 = extractReadableContent(dom2.window.document);
  assert.ok(extracted2);
  assert.equal(extracted2.title, 'External Heading');
  dom2.window.close();
});

test('extractReadableContent converts plain-text <pre> documents into paragraphs', () => {
  const dom = new JSDOM(`<!doctype html><html><head><title>notes.txt</title></head><body><pre>First line of notes.

Second line of notes.</pre></body></html>`);

  const extracted = extractReadableContent(dom.window.document);
  assert.ok(extracted);
  assert.equal(extracted.title, 'notes.txt');

  const container = dom.window.document.createElement('div');
  container.append(extracted.body);
  const paras = [...container.querySelectorAll('p')].map((p) => p.textContent);
  assert.deepEqual(paras, ['First line of notes.', 'Second line of notes.']);
  dom.window.close();
});

test('createReaderMode opens overlay, adjusts font size and theme, and restores overflow on close', async () => {
  const dom = new JSDOM(`<!doctype html><html><head><title>Doc</title></head><body>
    <article><h1>Hello</h1><p>Readable sentence one. Readable sentence two.</p></article>
  </body></html>`);
  const doc = dom.window.document;
  doc.documentElement.style.overflow = 'auto';

  let closedCallbacks = 0;
  const rm = createReaderMode({ doc, onClose: () => { closedCallbacks++; } });
  const opened = await rm.open();
  assert.equal(opened, true);
  assert.equal(rm.isOpen(), true);
  assert.equal(doc.documentElement.style.overflow, 'hidden');

  const host = doc.getElementById(READER_HOST_ID);
  assert.ok(host);
  assert.equal(host.dataset.theme, 'auto');
  assert.equal(host.style.getPropertyValue('--nr-font'), '19px');

  // Increase font size up to max clamp (28px).
  const inc = host.querySelector('.nr-inc');
  for (let i = 0; i < 20; i++) inc.click();
  assert.equal(host.style.getPropertyValue('--nr-font'), '28px');

  // Decrease font size down to min clamp (15px).
  const dec = host.querySelector('.nr-dec');
  for (let i = 0; i < 30; i++) dec.click();
  assert.equal(host.style.getPropertyValue('--nr-font'), '15px');

  // Cycle themes: auto -> light -> sepia -> dark -> auto.
  const themeBtn = host.querySelector('.nr-theme');
  themeBtn.click();
  assert.equal(host.dataset.theme, 'light');
  themeBtn.click();
  assert.equal(host.dataset.theme, 'sepia');
  themeBtn.click();
  assert.equal(host.dataset.theme, 'dark');
  themeBtn.click();
  assert.equal(host.dataset.theme, 'auto');

  // Closing via built-in button removes overlay, restores overflow, and notifies parent.
  host.querySelector('.nr-close').click();
  assert.equal(rm.isOpen(), false);
  assert.equal(doc.getElementById(READER_HOST_ID), null);
  assert.equal(doc.documentElement.style.overflow, 'auto');
  assert.equal(closedCallbacks, 1);
  dom.window.close();
});

test('popup header places Reading mode button on the same row and removes the Narro title text', async () => {
  const html = await readFile(new URL('../src/options.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html);
  const header = dom.window.document.querySelector('header');
  assert.ok(header);
  assert.equal(header.querySelector('h1'), null, 'Narro heading removed');
  assert.doesNotMatch(header.textContent, /\bNarro\b/);
  const buttons = [...header.querySelectorAll('.actions button')];
  assert.deepEqual(buttons.map((b) => b.id), ['reader', 'pick', 'read']);
  assert.equal(buttons[0].textContent.trim(), 'Reading mode');
  assert.equal(buttons[0].getAttribute('aria-pressed'), 'false');
  dom.window.close();
});

test('content script toggles reading mode via popup action, toolbar button, and Escape key', async () => {
  const dom = new JSDOM(`<!doctype html><html><head><title>Article</title></head><body>
    <article><h1>Story</h1><p>First sentence in article. Second sentence in article.</p></article>
  </body></html>`, {
    url: 'https://example.com/story', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const { window } = dom;
  const listeners = new Set();
  const messages = [];
  window.structuredClone = structuredClone;
  window.CSS = { highlights: new Map() };
  window.Highlight = class { constructor(...ranges) { this.ranges = ranges; } };
  window.Range.prototype.getBoundingClientRect = () => ({ top: 10, bottom: 30, left: 10, right: 200, width: 190, height: 20 });
  window.Range.prototype.getClientRects = () => [window.Range.prototype.getBoundingClientRect()];
  const attachShadow = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (options) { return attachShadow.call(this, { ...options, mode: 'open' }); };
  window.chrome = {
    runtime: {
      id: 'narro',
      onMessage: { addListener: (l) => listeners.add(l), removeListener: (l) => listeners.delete(l) },
      sendMessage: async (m) => { messages.push(m); return { ok: true }; },
    },
    storage: {
      local: { get: async () => ({ settings: { engine: 'openai', rate: 1 } }), set: async () => {} },
      onChanged: { addListener() {} },
    },
  };
  window.eval(contentBundle);

  const sendControl = (action) => {
    for (const l of listeners) l({ type: 'control', action }, {}, () => {});
  };
  const ping = () => {
    let response;
    for (const l of listeners) l({ type: 'ping' }, {}, (res) => { response = { ...res }; });
    return response;
  };
  const root = () => window.document.getElementById('ai-reader-host')?.shadowRoot;

  try {
    assert.deepEqual(ping(), { pong: true, readerMode: false });

    // Open via popup control message.
    sendControl('reader-mode');
    await wait(50);

    assert.ok(window.document.getElementById(READER_HOST_ID), 'reading mode overlay is mounted');
    assert.deepEqual(ping(), { pong: true, readerMode: true });
    const toolbar = root();
    assert.ok(toolbar, 'floating toolbar is shown');
    const readerBtn = toolbar.querySelector('.reader');
    assert.ok(readerBtn, 'toolbar has reading mode button');
    assert.equal(readerBtn.classList.contains('active'), true);
    assert.equal(toolbar.querySelector('.pos-total').textContent, '3'); // h1 + 2 sentences

    // Close via toolbar button.
    readerBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(50);
    assert.equal(window.document.getElementById(READER_HOST_ID), null);
    assert.equal(readerBtn.classList.contains('active'), false);
    assert.deepEqual(ping(), { pong: true, readerMode: false });

    // Reopen via toolbar button, then close via Escape key.
    readerBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(50);
    assert.ok(window.document.getElementById(READER_HOST_ID));
    assert.equal(readerBtn.classList.contains('active'), true);
    assert.deepEqual(ping(), { pong: true, readerMode: true });

    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(50);
    assert.equal(window.document.getElementById(READER_HOST_ID), null);
    assert.equal(readerBtn.classList.contains('active'), false);
    assert.deepEqual(ping(), { pong: true, readerMode: false });
  } finally {
    sendControl('stop');
    dom.window.close();
  }
});
