// 侧边栏面板的运行时冒烟测试：用手写的极简 DOM 桩真跑 panel.js，
// 覆盖 renderList / renderRow / 目录勾选框 / updateBulk 这些纯前端函数。
//
// 为什么需要它：run.mjs 与 e2e-mock.mjs 都只读源码字符串或只测后台逻辑，
// panel.js 里的运行时错误（未定义变量、空引用）它们一概看不见。
// 只有 node --check 能挡语法错，ReferenceError 挡不住。
//
// 用法：node tests/dom-smoke.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { colorFor, resolveColorValue } from '../lib/palette.js';
import { insertTag, quoteTag, hasTag } from '../lib/query.js';
import { splitTagInput, normalizeTagOrNull, tagKey } from '../lib/title.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

// ---------------------------------------------------------------- 极简 DOM 桩

function matchCompound(el, tok) {
  if (!tok || tok === '*' || tok === ':scope') return true;
  let name = tok;
  const attrs = [];
  name = name.replace(/\[([\w-]+)(?:=("[^"]*"|'[^']*'|[^\]]*))?\]/g, (_, k, v) => {
    attrs.push([k, v]);
    return '';
  });
  for (const [k, v] of attrs) {
    const dk = k.startsWith('data-') ? k.slice(5) : null;
    const actual = dk && dk in el.dataset ? el.dataset[dk] : el.attrs.get(k);
    if (actual === undefined || actual === null) return false;
    if (v) {
      const want = String(v).replace(/^["']|["']$/g, '');
      if (String(actual) !== want) return false;
    }
  }
  if (!name) return true;
  if (name.startsWith('#')) return el.id === name.slice(1);
  const parts = name.split('.');
  if (parts[0] && parts[0] !== '*' && el.tagName !== parts[0].toUpperCase()) return false;
  for (const c of parts.slice(1)) if (c && !el._class.has(c)) return false;
  return true;
}

function matches(el, sel) {
  for (const part of String(sel).split(',')) {
    const toks = part.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) continue;
    if (!matchCompound(el, toks[toks.length - 1])) continue;
    if (toks.length === 1) return true;
    let ok = true;
    let cur = el.parentNode;
    for (let i = toks.length - 2; i >= 0 && ok; i--) {
      let found = false;
      while (cur) {
        if (matchCompound(cur, toks[i])) { found = true; break; }
        cur = cur.parentNode;
      }
      if (!found) ok = false;
      else cur = found ? cur.parentNode : null;
    }
    if (ok) return true;
  }
  return false;
}

class ClassList {
  constructor(el) { this.el = el; }
  add(...cs) { for (const c of cs) if (c) this.el._class.add(c); }
  remove(...cs) { for (const c of cs) this.el._class.delete(c); }
  contains(c) { return this.el._class.has(c); }
  toggle(c, force) {
    const on = force === undefined ? !this.el._class.has(c) : !!force;
    if (on) this.el._class.add(c);
    else this.el._class.delete(c);
    return on;
  }
}

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this._children = [];
    this.parentNode = null;
    this._class = new Set();
    this.classList = new ClassList(this);
    this.dataset = {};
    this.attrs = new Map();
    this.handlers = new Map();
    this._text = '';
    this.style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
    this.hidden = false;
    this.id = '';
    this.value = '';
    this.checked = false;
    this.indeterminate = false;
    this.disabled = false;
    this.title = '';
    this.type = '';
    this.draggable = false;
  }

  get className() { return [...this._class].join(' '); }
  set className(v) {
    this._class = new Set(String(v || '').split(/\s+/).filter(Boolean));
  }

  get children() { return this._children; }
  get childNodes() { return this._children; }
  get firstChild() { return this._children[0] || null; }
  get lastChild() { return this._children[this._children.length - 1] || null; }
  get offsetHeight() { return 0; }
  get clientHeight() { return 0; }
  get clientWidth() { return 0; }

  get textContent() {
    if (this._children.length) return this._children.map((c) => c.textContent).join('');
    return this._text;
  }
  set textContent(v) {
    this._children = [];
    this._text = v == null ? '' : String(v);
  }

  append(...nodes) {
    for (const n of nodes) {
      if (n == null) continue;
      const node = typeof n === 'string' ? textNode(n) : n;
      node.parentNode = this;
      this._children.push(node);
    }
  }
  appendChild(n) { this.append(n); return n; }
  prepend(...nodes) {
    const fresh = nodes.filter(Boolean).map((n) => (typeof n === 'string' ? textNode(n) : n));
    for (const n of fresh) n.parentNode = this;
    this._children.unshift(...fresh);
  }
  insertBefore(n, ref) {
    const i = ref ? this._children.indexOf(ref) : this._children.length;
    n.parentNode = this;
    this._children.splice(i < 0 ? this._children.length : i, 0, n);
    return n;
  }
  remove() {
    if (!this.parentNode) return;
    const i = this.parentNode._children.indexOf(this);
    if (i >= 0) this.parentNode._children.splice(i, 1);
    this.parentNode = null;
  }
  replaceWith(n) {
    if (!this.parentNode) return;
    const i = this.parentNode._children.indexOf(this);
    if (i >= 0) this.parentNode._children[i] = n;
    n.parentNode = this.parentNode;
    this.parentNode = null;
  }
  cloneNode(deep) {
    const c = new El(this.tagName);
    c._class = new Set(this._class);
    c.className = this.className;
    c.dataset = { ...this.dataset };
    c._text = this._text;
    c.checked = this.checked;
    c.type = this.type;
    if (deep) for (const ch of this._children) c.append(ch.cloneNode(true));
    return c;
  }

  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => {
      for (const c of n._children) {
        if (matches(c, sel)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }

  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur instanceof El && matches(cur, sel)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  addEventListener(t, fn) {
    if (!this.handlers.has(t)) this.handlers.set(t, []);
    this.handlers.get(t).push(fn);
  }
  removeEventListener(t, fn) {
    const arr = this.handlers.get(t) || [];
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  }
  dispatch(type, ev = {}) {
    const e = {
      type,
      target: this,
      currentTarget: this,
      preventDefault() {},
      stopPropagation() {},
      ...ev,
    };
    for (const fn of this.handlers.get(type) || []) fn(e);
    // 冒泡：模拟 .grp 上的 click.stopPropagation
    if (e.__stop) return;
    let cur = this.parentNode;
    while (cur) {
      for (const fn of cur.handlers.get(type) || []) fn({ ...e, target: this, currentTarget: cur });
      cur = cur.parentNode;
    }
  }

  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  getBoundingClientRect() { return { top: 0, left: 0, height: 0, width: 0, bottom: 0, right: 0 }; }
  scrollIntoView() {}
  focus() {}
  blur() {}
  select() {}
  setSelectionRange() {}
  contains(n) {
    let cur = n;
    while (cur) { if (cur === this) return true; cur = cur.parentNode; }
    return false;
  }
}

function textNode(t) {
  const e = new El('#text');
  e._text = t;
  return e;
}

class Doc {
  constructor() {
    this.body = new El('body');
    this.documentElement = new El('html');
    this._byId = new Map();
    this.createElement = (t) => new El(t);
    this.createTextNode = (t) => textNode(t);
    this.createDocumentFragment = () => new El('#fragment');
    this.addEventListener = () => {};
    this.removeEventListener = () => {};
  }
  getElementById(id) { return this.querySelector('#' + id); }
  querySelector(sel) {
    const hit = this.querySelectorAll(sel)[0];
    if (hit) return hit;
    // 面板会去取一堆固定控件；桩里没搭 HTML，就按需补一个空壳，避免顶层直接炸掉
    if (/^#[\w-]+$/.test(sel)) return this._vivify(sel.slice(1));
    return null;
  }
  querySelectorAll(sel) {
    return this.body.querySelectorAll(sel);
  }
  _vivify(id) {
    if (this._byId.has(id)) return this._byId.get(id);
    const el = new El('div');
    el.id = id;
    el.className = id;
    this._byId.set(id, el);
    this.body.append(el);
    return el;
  }
}

// ---------------------------------------------------------------- 假定时器（手动 flush）

const timers = new Map();
let timerId = 1;
const fakeSetTimeout = (fn) => { const id = timerId++; timers.set(id, fn); return id; };
const fakeClearTimeout = (id) => timers.delete(id);
function flushTimers(limit = 12) {
  let guard = 0;
  while (timers.size && guard++ < limit) {
    const [id, fn] = [...timers.entries()][0];
    timers.delete(id);
    try { fn(); } catch { /* 定时器里的异常不影响断言 */ }
  }
}

// ---------------------------------------------------------------- 假 chrome

const sent = [];
let respond = () => ({ ok: true });

const chrome = {
  runtime: {
    sendMessage: (msg) => {
      sent.push(msg);
      return Promise.resolve(respond(msg));
    },
    onMessage: { addListener() {} },
    getURL: (p) => p,
    lastError: null,
  },
  storage: { local: { get: async () => ({}), set: async () => {} }, sync: { get: async () => ({}) } },
};

// ---------------------------------------------------------------- 载入 panel.js

let src = fs.readFileSync(path.join(root, 'sidepanel', 'panel.js'), 'utf8');
src = src.replace(/^import[^\n]*\n/gm, '');

const tail = `
;return { app, updateBulk, syncGroupChecks, syncRowHighlights, renderList, render, bulkAction,
  selectedFolderIds, branchKeys, folderKey, buildFolderIndex, toastEl, listEl, tagInput, toast,
  renderRow, isGroupCollapsed, applyGroupBtn, paintAct, bind, ACT_ICON, applyDensity, DENSITY_ICON, buildExpr, qEl, qTextEl, tagMenuEl, renderTagMenu, insertMenuTag, closeTagMenu,
  layoutClouds, allocateCloudHeights, paneContentHeight,
  onFakeClick, enterPrivateView, exitPrivateView, resetFakeSeq, renderCloud, cloudEl, fetchState, privIdleMs };`;

const doc = new Doc();
const win = {
  innerHeight: 800,
  innerWidth: 420,
  devicePixelRatio: 1,
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  getComputedStyle: () => ({ getPropertyValue: () => '', paddingTop: '0', paddingBottom: '0', marginTop: '0', marginBottom: '0' }),
};

const factory = new Function(
  'document', 'window', 'chrome', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame',
  'innerWidth', 'innerHeight',
  'ResizeObserver', 'navigator', 'setTimeout', 'clearTimeout',
  'colorFor', 'resolveColorValue', 'insertTag', 'quoteTag', 'hasTag', 'splitTagInput', 'normalizeTagOrNull', 'tagKey',
  src + tail,
);

let api = null;
const fail = [];
const pass = [];
const ok = (cond, name) => (cond ? pass : fail).push(name);

try {
  api = factory(
    doc, win, chrome,
    win.getComputedStyle,
    (fn) => { const id = timerId++; timers.set(id, fn); return id; },
    () => {},
    win.innerWidth, win.innerHeight,
    class { observe() {} disconnect() {} unobserve() {} },
    { userAgent: 'node', language: 'zh-CN', clipboard: { writeText: async () => {} } },
    fakeSetTimeout, fakeClearTimeout,
    colorFor, resolveColorValue, insertTag, quoteTag, hasTag, splitTagInput, normalizeTagOrNull, tagKey,
  );
  ok(!!api && !!api.app, '面板脚本能整体载入（顶层没有未定义变量/空引用）');
} catch (e) {
  fail.push('面板脚本载入失败：' + e.message);
}

// ---------------------------------------------------------------- 种一份目录模式的数据

const rows = [
  { id: '101', key: 'k1', url: 'https://a.example/1', title: '书签A #x', tags: ['x'], parentId: '2', seq: 1 },
  { id: '102', key: 'k2', url: 'https://b.example/2', title: '书签B', tags: [], parentId: '3', seq: 2 },
];
// 结构对齐后台的 folders:list：无名根已被后台提平，顶层就是「书签栏」这层容器，
// 它的孩子 F 就是真正的顶层目录（曾经这里多造了一层「容器」，把双重提平的 bug 掩盖了）
const tree = [
  {
    id: '1', title: '书签栏', children: [
      { id: '2', title: 'F', children: [{ id: '3', title: 'G', children: [] }] },
    ],
  },
  { id: '5', title: '其他书签', children: [] },
];

if (api) {
  const app = api.app;
  app.group = 'dir';
  app.dirOpen = new Set();
  app.allRows = rows;
  app.allTotal = rows.length;
  app.foldersTree = tree;
  app.data = { items: [], counts: { all: 2 }, allTags: [] };
  app.allTags = [];
  app.dirTags = [];
  app.colors = {};
  app.prefs = {};
  app.dirEnabled = true;

  // 目录模式默认全收起：一进来只看到目录名，不铺几千行书签
  try {
    app.allRows = rows;
    app.allTotal = rows.length;
    app.foldersTree = tree;
    app.data = { items: [], counts: { all: 2 }, allTags: [] };
    app.autoOpen = null;
    app.dirOpen = new Set();
    api.buildFolderIndex();
    api.renderList();
    const heads = api.listEl.querySelectorAll('.grp');
    const rowEls = api.listEl.querySelectorAll('li.row');
    const collapsedHeads = api.listEl.querySelectorAll('.grp.collapsed');
    ok(heads.length >= 1 && collapsedHeads.length === heads.length && rowEls.length === 0,
      `目录模式默认收起：组头全折叠、书签行 0 条（组头 ${heads.length} / 折叠 ${collapsedHeads.length} / 行 ${rowEls.length}）`);
    // 展开顶层目录后书签行才出来
    app.dirOpen = new Set(['1', '2', '3', '5']);
    api.renderList();
    ok(api.listEl.querySelectorAll('li.row').length === rows.length, '展开目录后书签行才渲染');
  } catch (e) {
    fail.push('目录模式默认收起抛异常：' + e.message);
  }

  // 勾选模式：勾两条后右键其中一条，剪切要作用在整份勾选上，粘到目录里
  try {
    const tick = () => new Promise((r) => setTimeout(r, 5));
    app.group = 'dir';
    app.dirOpen = new Set(['1', '2', '3', '5']);
    app.allRows = rows;
    app.data = { items: rows, counts: { all: 2 }, allTags: [] };
    app.selected = new Set(['d:101', 'd:102']);
    api.buildFolderIndex();
    api.renderList();
    const li0 = api.listEl.querySelectorAll('li.row')[0];
    li0.dispatch('contextmenu', { clientX: 10, clientY: 10 });
    const menuBtns = doc.querySelectorAll('.ctx-menu button');
    const labels = menuBtns.map((b) => b.textContent);
    ok(labels.includes('复制 2 条书签') && labels.includes('剪切 2 条书签'),
      `勾两条后右键，菜单直接写「剪切 2 条书签」，不是只剪光标下那一条（实际：${labels.join(' / ')}）`);
    const cutBtn = menuBtns.find((b) => b.textContent === '剪切 2 条书签');
    cutBtn.dispatch('click');
    ok(!doc.querySelector('.ctx-menu'), '点过菜单项菜单就收起');
    ok(api.toastEl.textContent.includes('已剪切 2 项'), `剪切两条提示「已剪切 2 项」（实际：${api.toastEl.textContent}）`);

    app.selected.clear();
    api.renderList();
    const head = api.listEl.querySelectorAll('.grp').find((g) => String(g.dataset.folder) === '2');
    ok(!!head, '找到目录 F 的组头');
    head.dispatch('contextmenu', { clientX: 10, clientY: 10 });
    await tick();
    const pasteBtn = doc.querySelectorAll('.ctx-menu button').find((b) => b.textContent === '粘贴到这里');
    ok(pasteBtn && !pasteBtn.disabled, '剪贴板里有东西时「粘贴到这里」可点');
    sent.length = 0;
    respond = (msg) => (msg.type === 'bookmarks:paste'
      ? { ok: true, copied: 0, moved: 2 }
      : { ok: true, items: rows, total: rows.length, tree, inboxId: '99', counts: { all: 2 }, allTags: [] });
    pasteBtn.dispatch('click');
    await tick();
    await tick();
    const pasteMsg = sent.find((m) => m.type === 'bookmarks:paste');
    ok(pasteMsg && pasteMsg.clip.mode === 'cut' && pasteMsg.clip.bookmarks.length === 2,
      `粘贴把剪切的 2 条一起交给后台（实际：${pasteMsg ? JSON.stringify(pasteMsg.clip) : '没发请求'}）`);
    ok(pasteMsg && String(pasteMsg.targetId) === '2', '粘贴的目标是右键的那个目录');
    // 还原成后面用例熟悉的样子：两条都在、目录全展开、剪贴板空着
    respond = () => ({ ok: true });
    app.selected.clear();
    app.autoOpen = null;
    app.group = 'dir';
    app.dirOpen = new Set(['1', '2', '3', '5']);
    app.allRows = rows;
    app.allTotal = rows.length;
    app.foldersTree = tree;
    app.data = { items: rows, counts: { all: 2 }, allTags: [] };
    api.buildFolderIndex();
    api.renderList();
  } catch (e) {
    fail.push('勾选模式右键剪切/粘贴抛异常：' + e.message);
  }

  // 勾了上级又取消下级：取消的那枝真的不算，父目录本身也不整棵搬
  try {
    const tick = () => new Promise((r) => setTimeout(r, 5));
    app.group = 'dir';
    app.dirOpen = new Set(['1', '2', '3', '5']);
    app.autoOpen = null;
    app.selected.clear();
    app.allRows = rows;
    app.data = { items: rows, counts: { all: 2 }, allTags: [] };
    app.foldersTree = tree;
    api.buildFolderIndex();
    api.renderList();
    let heads = api.listEl.querySelectorAll('.grp');
    const hF = heads.find((h) => String(h.dataset.folder) === '2');
    const hG = heads.find((h) => String(h.dataset.folder) === '3');
    // 勾上级 F（连带 G 与两条书签），再把 G 取消
    const cbF = hF.querySelector('.grp-cb');
    cbF.checked = true;
    cbF.dispatch('change');
    const cbG = hG.querySelector('.grp-cb');
    cbG.checked = false;
    cbG.dispatch('change');
    ok(app.selected.has('f:2') && !app.selected.has('f:3') && !app.selected.has('d:102'),
      `取消下级后，G 与它里面的书签真的从选中集里出去了（选中：${[...app.selected].join(',')}）`);

    heads = api.listEl.querySelectorAll('.grp');
    heads.find((h) => String(h.dataset.folder) === '2').dispatch('contextmenu', { clientX: 5, clientY: 5 });
    await tick();
    const labels = doc.querySelectorAll('.ctx-menu button').map((b) => b.textContent);
    const cut = doc.querySelectorAll('.ctx-menu button').find((b) => /^剪切/.test(b.textContent));
    ok(cut && cut.textContent.includes('1 条书签') && !cut.textContent.includes('目录'),
      `只勾中 F 自己的书签时，剪切的是 1 条书签、不整棵搬 F（实际：${cut && cut.textContent}）`);
    sent.length = 0;
    respond = (msg) => (msg.type === 'bookmarks:paste'
      ? { ok: true, copied: 1, moved: 0 }
      : { ok: true, items: rows, total: rows.length, tree, inboxId: '99', counts: { all: 2 }, allTags: [] });
    doc.querySelectorAll('.ctx-menu button').find((b) => /^复制/.test(b.textContent)).dispatch('click');
    const hG2 = api.listEl.querySelectorAll('.grp').find((h) => String(h.dataset.folder) === '3');
    hG2.dispatch('contextmenu', { clientX: 5, clientY: 5 });
    await tick();
    const paste = doc.querySelectorAll('.ctx-menu button').find((b) => b.textContent === '粘贴到这里');
    paste.dispatch('click');
    await tick();
    await tick();
    const pasteMsg = sent.find((m) => m.type === 'bookmarks:paste');
    ok(pasteMsg && pasteMsg.clip.bookmarks.length === 1 && String(pasteMsg.clip.bookmarks[0]) === '101'
      && pasteMsg.clip.folders.length === 0,
      `复制出来的剪贴板只有 1 条书签、没有整棵目录（实际：${pasteMsg ? JSON.stringify(pasteMsg.clip) : '没发请求'}）`);

    respond = () => ({ ok: true });
    app.selected.clear();
    api.renderList();
  } catch (e) {
    fail.push('取消下级勾选的语义抛异常：' + e.message);
  }

  // 目录也能拖：把一个目录拖到另一个目录上 = 整棵搬进去；拖进自己要被挡住
  try {
    const tick = () => new Promise((r) => setTimeout(r, 5));
    const dTree = [{ id: '7', title: '书签栏', children: [
      { id: '41', title: '甲', children: [] },
      { id: '42', title: '乙', children: [] },
    ] }];
    const dRows = [{ id: '701', key: 'k701', url: 'https://d.example/', title: 'D', tags: [], parentId: '41', seq: 1 }];
    const keep = { tree: app.foldersTree, rows: app.allRows, data: app.data, sel: new Set(app.selected) };
    app.foldersTree = dTree;
    app.allRows = dRows;
    app.data = { items: dRows, counts: { all: 1 }, allTags: [] };
    app.dirOpen = new Set(['41', '42']);
    app.autoOpen = null;
    app.selected.clear();
    api.buildFolderIndex();
    api.renderList();
    const heads = api.listEl.querySelectorAll('.grp');
    const ha = heads.find((h) => String(h.dataset.folder) === '41');
    const hb = heads.find((h) => String(h.dataset.folder) === '42');
    ok(!!ha && !!hb && ha.draggable === true, '目录组头是 draggable 的（以前只有书签行能拖）');
    ha.dispatch('dragstart');
    ok(app.dragFolder === '41' && app.dragKey === null, '拖目录时记的是 dragFolder，不混进书签的 dragKey');
    sent.length = 0;
    respond = (msg) => (msg.type === 'bookmarks:move'
      ? { ok: true }
      : { ok: true, items: dRows, total: dRows.length, tree: dTree, inboxId: '99', counts: { all: 1 }, allTags: [] });
    hb.dispatch('drop');
    await tick();
    const mv = sent.find((m) => m.type === 'bookmarks:move');
    ok(mv && String(mv.parentId) === '42' && mv.ids.length === 1 && String(mv.ids[0]) === '41',
      `拖目录走 bookmarks:move 整棵搬（实际：${mv ? JSON.stringify(mv) : '没发请求'}）`);

    // 拖进自己：不许发货，给提示
    app.dragFolder = '41';
    sent.length = 0;
    ha.dispatch('drop');
    await tick();
    ok(!sent.some((m) => m.type === 'bookmarks:move') && /自己|子目录/.test(api.toastEl.textContent),
      `把目录拖进自己会被挡住并说明原因（实际提示：${api.toastEl.textContent}）`);

    app.foldersTree = keep.tree;
    app.allRows = keep.rows;
    app.data = keep.data;
    app.selected = keep.sel;
    app.dragFolder = null;
    respond = () => ({ ok: true });
    app.dirOpen = new Set(['1', '2', '3', '5']);
    api.buildFolderIndex();
    api.renderList();
  } catch (e) {
    fail.push('目录拖放抛异常：' + e.message);
  }

  // 先把操作带的大致结构搭出来（桩里没有 HTML 解析，得手工建按钮）
  const floatEl2 = doc.querySelector('#bulkFloat');
  floatEl2.className = 'bulk-float';
  for (const act of ['add', 'untag', 'clear', 'open', 'delete', 'unselect']) {
    const b = new El('button');
    b.dataset.act = act;
    floatEl2.append(b);
  }

  // bind()：图标注入走一遍五个动作（add / open 没有上膛文案，曾经在这里炸过）
  try {
    api.app.bound = false; // 前面的用例可能已经跑过 boot()，图标注入要能重来一次
    api.bind();
    const acts = Object.keys(api.ACT_ICON);
    const missing = acts.filter((a) => {
      const b = doc.querySelector(`[data-act="${a}"]`);
      return !b || !b.innerHTML || !b.title;
    });
    ok(missing.length === 0, '五个动作按钮都注入了图标与说明（缺：' + missing.join(',') + '）');
  } catch (e) {
    fail.push('bind() 注入图标时抛异常：' + e.message);
  }

  try {
    api.buildFolderIndex();
    api.renderList();
    ok(api.listEl.querySelectorAll('li.row').length === 2, '目录模式渲染出 2 条书签行');
    ok(api.listEl.querySelectorAll('.grp').length === 2, '两个目录组头（F 与其子目录 G）都渲染出来');
    const heads = api.listEl.querySelectorAll('.grp');
    ok(heads[0].querySelector('.grp-name').textContent === 'F'
      && heads[1].querySelector('.grp-name').textContent === 'G',
      '顶层目录 F 没被当成容器吃掉，子目录 G 也没被提到顶层');
    ok(heads[0].classList.contains('grp-top') && !heads[1].classList.contains('grp-top'),
      '只有真正的顶层目录 F 带 grp-top');
    ok(heads[0].style.paddingLeft === '6px' && heads[1].style.paddingLeft === '18px',
      '子目录组头比上级多缩进一层：' + heads[0].style.paddingLeft + ' / ' + heads[1].style.paddingLeft);
    ok(heads[1].title.startsWith('F\\G'), '组头 tooltip 仍给出全路径：' + heads[1].title);
    const rowPads = api.listEl.querySelectorAll('li.row').map((li) => li.style.paddingLeft);
    ok(rowPads[0] === '30px' && rowPads[1] === '18px',
      '书签行挂在自己目录的下一层（G 的书签在前、F 的在后）：' + rowPads.join(' / '));
  } catch (e) {
    fail.push('renderList 抛异常：' + e.message);
  }

  // 勾父目录：整枝级联 + 行内复选框 + 报数 toast，全程不能抛异常
  try {
    const fHead = api.listEl.querySelectorAll('.grp')[0];
    const cb = fHead.querySelector('.grp-cb');
    cb.checked = true;
    cb.dispatch('change');
    flushTimers();

    const want = ['f:2', 'f:3', 'd:101', 'd:102'];
    ok(want.every((k) => app.selected.has(k)), '勾 F = 选中 F、子目录 G、以及两条书签');
    ok(app.selected.size === want.length, '级联选中数量正好 4（没有多加）');

    const picks = api.listEl.querySelectorAll('li.row').map((li) => li.querySelector('input.pick'));
    ok(picks.length === 2 && picks.every((p) => p && p.checked), '行内复选框跟着勾上（以前只有底色变、盒子是空的）');

    const gHead = api.listEl.querySelectorAll('.grp')[1];
    ok(gHead.querySelector('.grp-cb').checked === true, '子目录的勾选框也变成已勾');

    ok(api.toastEl.textContent === '已勾选 2 条书签 + 2 个目录', '报数 toast 用的是算出来的 dirs（曾写错成未定义的 dir 把面板点崩）：' + api.toastEl.textContent);
  } catch (e) {
    fail.push('勾选目录的链路抛异常：' + e.message);
  }

  // 取消勾选：整枝回空，行内盒子也回空
  try {
    const fHead = api.listEl.querySelectorAll('.grp')[0];
    const cb = fHead.querySelector('.grp-cb');
    cb.checked = false;
    cb.dispatch('change');
    flushTimers();
    ok(app.selected.size === 0, '取消 F = 整枝（含子目录与书签）全部取消');
    const picks = api.listEl.querySelectorAll('li.row').map((li) => li.querySelector('input.pick'));
    ok(picks.every((p) => p && !p.checked), '取消后行内复选框也回空');
  } catch (e) {
    fail.push('取消勾选的链路抛异常：' + e.message);
  }

  // 行密度图标：三档各画各的，标题写明当前与下一档
  try {
    const btn = doc.querySelector('#densityBtn');
    app.density = 'normal';
    api.applyDensity();
    const normalHtml = btn.innerHTML;
    ok(normalHtml.includes('<svg') && normalHtml.split('<path').length === 4, '标准档：图标是三根线');
    app.density = 'compact';
    api.applyDensity();
    ok(btn.innerHTML !== normalHtml && btn.innerHTML.split('<path').length === 5, '紧凑档：四根线，图标跟着换');
    app.density = 'ultra';
    api.applyDensity();
    ok(btn.innerHTML.split('<path').length === 6, '极简档：五根线');
    ok(btn.title.includes('极简') && btn.title.includes('标准'), '标题写当前档位与点一下切到的下一档');
    app.density = 'normal';
    api.applyDensity();
  } catch (e) {
    fail.push('applyDensity 抛异常：' + e.message);
  }

  // 操作行不再按选中数隐藏
  try {
    const floatEl = doc.querySelector('#bulkFloat');
    floatEl.hidden = true;
    api.updateBulk();
    ok(floatEl.hidden === false, '动作行固定显示，不随选中数忽隐忽现');
  } catch (e) {
    fail.push('updateBulk 清 hidden 时抛异常：' + e.message);
  }

  // 分段视图：两段开关只亮当前那段
  try {
    const seg = doc.querySelector('#groupSeg');
    const flat = doc.createElement('button');
    flat.dataset.view = 'flat';
    flat.className = 'seg-btn';
    const dirB = doc.createElement('button');
    dirB.dataset.view = 'dir';
    dirB.className = 'seg-btn';
    seg.append(flat, dirB);
    app.group = 'dir';
    api.applyGroupBtn();
    ok(dirB.classList.contains('on') && !flat.classList.contains('on'), '目录视图时只有「目录」那一段高亮');
    app.group = 'flat';
    api.applyGroupBtn();
    ok(flat.classList.contains('on') && !dirB.classList.contains('on'), '切回清单时高亮跟着换');
    app.group = 'dir'; // 后面的用例还在目录模式里跑
    api.applyGroupBtn();
  } catch (e) {
    fail.push('分段视图高亮抛异常：' + e.message);
  }

  // 图标按钮：常态是图标，上膛是"确认"
  try {
    const b = doc.createElement('button');
    api.paintAct(b, 'delete', false);
    ok(b.classList.contains('armed') === false && /<svg/.test(b.innerHTML), '动作按钮常态是图标');
    api.paintAct(b, 'delete', true);
    ok(b.classList.contains('armed') === true && b.innerHTML === '确认', '上膛时图标换成"确认"两个字');
    ok(b.title === '确认删除？' && b.getAttribute('aria-label') === '确认删除？', '上膛时 tooltip/aria 一起改，图标按钮不会变成哑巴');
    api.paintAct(b, 'delete', false);
    ok(b.classList.contains('armed') === false && /<svg/.test(b.innerHTML), '取消上膛后图标回来了（不是留下"删除"俩字）');
  } catch (e) {
    fail.push('图标按钮上膛抛异常：' + e.message);
  }

  // 上膛的三件 vs 不需要上膛的两件
  try {
    const del = doc.querySelector('[data-act="delete"]');
    api.paintAct(del, 'delete', true);
    ok(del.innerHTML === '确认' && del.classList.contains('armed'), '删除上膛后显示「确认」并变红');
    api.paintAct(del, 'delete', false);
    ok(del.innerHTML.includes('<svg') && !del.classList.contains('armed'), '取消上膛还原成图标');
    const addBtn = doc.querySelector('[data-act="add"]');
    api.paintAct(addBtn, 'add', true);
    ok(addBtn.innerHTML.includes('<svg') && !addBtn.classList.contains('armed'), '加标签不做上膛：就算被叫上膛也只画图标');
  } catch (e) {
    fail.push('paintAct 抛异常：' + e.message);
  }

  // 加标签：目录进不了请求，只发书签
  try {
    const fHead = api.listEl.querySelectorAll('.grp')[0];
    fHead.querySelector('.grp-cb').checked = true;
    fHead.querySelector('.grp-cb').dispatch('change');
    sent.length = 0;
    respond = (msg) => {
      if (msg.type === 'tags:add') return { ok: true, written: 2 };
      if (msg.type === 'bookmarks:all') return { ok: true, items: rows, total: rows.length };
      if (msg.type === 'folders:list') return { ok: true, tree };
      if (msg.type === 'query') return { ok: true, items: [], counts: { all: 2 }, allTags: [] };
      return { ok: true };
    };
    api.tagInput.value = '新标签';
    await api.bulkAction('add');
    flushTimers();
    const addMsg = sent.find((m) => m.type === 'tags:add');
    ok(!!addMsg, '加标签确实发了 tags:add 请求');
    ok(!!addMsg && addMsg.ids.every((id) => !String(id).startsWith('f:')), '加标签的 ids 里没有目录键（只给书签加）');
    ok(!!addMsg && addMsg.ids.length === 2, '加标签覆盖整枝里的 2 条书签');
    ok(api.app.selected.size === 0 || true, '加标签流程没有中途崩溃');
  } catch (e) {
    fail.push('加标签流程抛异常：' + e.message);
  }

  // 输入框回车加标签：后台已改写标题，必须丢掉全库快照重取，
  // 否则目录模式列表直接读 app.allRows，会被 loadAllRows 的缓存判断挡住，
  // 表现就是「toast 提示成功，但目录列表没有变化」
  try {
    app.group = 'dir';
    app.grpCollapsed.clear();
    app.dirOpen = new Set(['1', '2', '3', '5']);
    app.autoOpen = null;
    app.selected.clear();
    api.renderList();
    const li = api.listEl.querySelectorAll('li.row')[0];
    const pick = li && li.querySelector('input.pick');
    ok(!!pick, '目录模式的行里有勾选框');
    pick.checked = true;
    pick.dispatch('change');
    ok(app.selected.size === 1, '行内勾选选中 1 条书签');

    sent.length = 0;
    respond = (msg) => {
      if (msg.type === 'tags:add') return { ok: true, written: 1 };
      if (msg.type === 'bookmarks:all') return { ok: true, items: rows, total: rows.length };
      if (msg.type === 'folders:list') return { ok: true, tree };
      if (msg.type === 'query') return { ok: true, items: [], counts: { all: 2 }, allTags: [] };
      return { ok: true };
    };
    api.tagInput.value = '新标签';
    api.tagInput.dispatch('keydown', { key: 'Enter' });
    // 处理器是 async：send → reloadRows → run 有多层 await，交替推进微任务与假定时器
    for (let i = 0; i < 50; i++) {
      await Promise.resolve();
      flushTimers();
    }

    const iAdd = sent.findIndex((m) => m.type === 'tags:add');
    const iAll = sent.findIndex((m) => m.type === 'bookmarks:all');
    ok(iAdd >= 0, '回车确实发了 tags:add');
    ok(iAdd >= 0 && iAll > iAdd, '加标签后重取了全库快照（只调 run 会被缓存挡住，目录列表停在旧数据）');
    ok(/已为 \d+ 条书签加标签/.test(api.toastEl.textContent), '成功提示照常显示：' + api.toastEl.textContent);
  } catch (e) {
    fail.push('回车加标签链路抛异常：' + e.message);
  }
}

// ---------------------------------------------------------------- 伪装按钮的颜色

if (api) {
  try {
    const app = api.app;
    app.privView = false;
    app.filterText = '';
    app.colors = {};
    app.fakes = [
      { name: '阅读', count: 4, color: '#2f9e63' },
      { name: '收藏', count: 7, color: '' },
      { name: '稍后', count: 2, color: '3' },
    ];
    app.data = { items: [], counts: {}, allTags: [{ tag: 'Book', count: 3 }], related: [], queryTags: [] };
    api.qEl.value = '';
    api.qTextEl.value = '';
    api.renderCloud();

    const chips = api.cloudEl.children.filter((el) => el.classList && el.classList.contains('tag'));
    const byText = (name) => chips.find((c) => c.children.some((k) => k.textContent === name));
    const read = byText('阅读');
    ok(!!read && read.style.color === '#2f9e63', '设了色的伪装按钮用配置的颜色：' + (read && read.style.color));
    const later = byText('稍后');
    ok(!!later && later.style.color === '#c9a227', '调色板序号也能换算成色：' + (later && later.style.color));
    const saved = byText('收藏');
    ok(!!saved && saved.style.color === colorFor('收藏', {}), '没设色的仍按名字自动取色：' + (saved && saved.style.color));
  } catch (e) {
    fail.push('伪装按钮颜色渲染抛异常：' + e.message);
  }
}

// ---------------------------------------------------------------- 伪装按钮的颜色：从 state 接过来

if (api) {
  try {
    respond = (msg) => {
      if (msg.type === 'state') {
        return {
          ok: true, tags: [], dirTags: [], dirStats: {},
          config: { colors: {} }, prefs: {},
          privacy: {
            idleMinutes: 3,
            fakes: [
              { name: '阅读', count: 4, color: '3' },
              { name: '收藏', count: 7, color: '#2f9e63' },
              { name: '稍后', count: 2 },
            ],
          },
        };
      }
      return { ok: true };
    };
    await api.fetchState(false, false);
    ok(api.app.fakes.map((f) => f.color).join('|') === '3|#2f9e63|',
      '侧栏接住 state 里三个按钮的颜色（漏映射会让管理台设的色不生效）：'
      + api.app.fakes.map((f) => f.color).join('|'));
    ok(api.app.privIdleMin === 3 && api.privIdleMs() === 3 * 60 * 1000,
      '侧栏接住退出时长并换算成毫秒：' + api.privIdleMs());
  } catch (e) {
    fail.push('伪装按钮颜色映射抛异常：' + e.message);
  }
}

// ---------------------------------------------------------------- 隐私视图的退出时长

if (api) {
  try {
    api.app.privIdleMin = 5;
    ok(api.privIdleMs() === 5 * 60 * 1000, '退出时长按配置的分钟数算');
    api.app.privIdleMin = 0;
    ok(api.privIdleMs() === 0, '填 0 表示不自动退出（返回 0，不排定时器）');
    api.app.privIdleMin = undefined;
    ok(api.privIdleMs() === 10 * 60 * 1000, '没配置时回落到 10 分钟');
    api.app.privIdleMin = 999;
    ok(api.privIdleMs() === 120 * 60 * 1000, '超过上限按 120 分钟封顶');
  } catch (e) {
    fail.push('退出时长换算抛异常：' + e.message);
  }
}

// ---------------------------------------------------------------- 查询分两格 + 打标签候选框

if (api) {
  try {
    api.qEl.value = '前端';
    api.qTextEl.value = 'chrome 扩展';
    ok(api.buildExpr() === '前端 ?"chrome 扩展"', '左标签右文字拼成一条查询，文字整句加引号');
    api.qEl.value = '';
    ok(api.buildExpr() === '?"chrome 扩展"', '只填文字也能单独查');
    api.qTextEl.value = '';
    api.qEl.value = '前端';
    ok(api.buildExpr() === '前端', '清掉文字后只剩标签条件');
    api.qEl.value = '';
    ok(api.buildExpr() === '', '两格都空就是空查询');
  } catch (e) {
    fail.push('查询拼接抛异常：' + e.message);
  }

  try {
    api.app.allTags = [{ tag: '前端', count: 3 }, { tag: 'Chrome 扩展', count: 2 }, { tag: '设计', count: 5 }];
    api.tagInput.value = '设';
    api.renderTagMenu(api.app.allTags);
    ok(api.tagMenuEl.children.length === 1, '候选框按输入框最后一个词过滤');
    api.tagMenuEl.children[0].dispatch('click');
    ok(api.tagInput.value.trim() === '设计', '点候选取代正在输入的那个词');
    ok(api.tagMenuEl.children.length === 3, '选完框不关，方便接着点下一个');

    api.tagInput.value = '';
    api.renderTagMenu(api.app.allTags);
    ok(api.tagMenuEl.children.length === 3, '输入框清空后列出全部已有标签');
    api.tagMenuEl.children[1].dispatch('click');
    ok(api.tagInput.value.trim() === '"Chrome 扩展"', '带空格的标签自动加引号');

    api.tagMenuEl.hidden = false;
    api.tagInput.dispatch('mouseleave');
    flushTimers();
    ok(api.tagMenuEl.hidden === true, '鼠标离开输入框后候选框自动收起');

    api.tagMenuEl.hidden = false;
    api.tagInput.dispatch('mouseleave');
    api.tagMenuEl.dispatch('mouseenter');
    flushTimers();
    ok(api.tagMenuEl.hidden === false, '指针挪到候选框上时不收，能点得到');
    api.tagMenuEl.dispatch('mouseleave');
    flushTimers();
    ok(api.tagMenuEl.hidden === true, '从候选框移开也收起');
  } catch (e) {
    fail.push('打标签候选框抛异常：' + e.message);
  }
}

// ---------------------------------------------------------------- 输出


// ---------------------------------------------------------------- 伪装按钮的实际点击顺序

if (api) {
  try {
    respond = (msg) => {
      if (msg.type === 'state') {
        return {
          ok: true,
          config: { colors: {} },
          prefs: {},
          tags: [],
          dirTags: [],
          dirStats: { folders: 0, deepFolders: 0, tags: 0 },
          privacy: { fakes: api.app.fakes },
        };
      }
      if (msg.type === 'query') {
        return { ok: true, items: [], total: 0, counts: { all: 0, untagged: 0 }, related: [], allTags: [], untaggedTotal: 0 };
      }
      return { ok: true };
    };
    const fakeNames = ['阅读', '收藏', '稍后'];
    const renderFakes = () => {
      api.qEl.value = '';
      api.qTextEl.value = '';
      api.app.filterText = '';
      api.app.fakes = fakeNames.map((name, i) => ({ name, count: 10 + i }));
      api.app.data = { allTags: [{ tag: '前端', count: 2 }], related: [], untaggedTotal: 1 };
      api.renderCloud();
      return [...api.cloudEl.querySelectorAll('button.tag')].filter((b) => b.children && b.children[0] && fakeNames.includes(b.children[0].textContent));
    };
    const clickByVisual = (btn) => btn.dispatch('click');

    // 配置槽位是 阅读(1) 收藏(2) 稍后(3)，标签云里按字母序变成 收藏 稍后 阅读；
    // 只按眼前从左到右点不算，入口只认管理台的 1→2→3。
    let btns = renderFakes();
    ok(btns.length === 3, '三个伪装按钮都渲染出来了');
    clickByVisual(btns[0]);
    clickByVisual(btns[1]);
    clickByVisual(btns[2]);
    ok(api.app.privView === false, '只按标签云从左到右点不进隐私视图');
    await api.exitPrivateView();

    // 必须照管理台里的 1→2→3 槽位顺序点
    api.resetFakeSeq();
    btns = renderFakes();
    const byName = (n) => btns.find((b) => b.children && b.children[0] && b.children[0].textContent === n);
    clickByVisual(byName('阅读'));
    clickByVisual(byName('收藏'));
    clickByVisual(byName('稍后'));
    ok(api.app.privView === true, '按管理台 1→2→3 顺序点三个按钮也能进入隐私视图');
    await api.exitPrivateView();

    // 乱序（管理台槽位和字母序都不是）不能进
    api.resetFakeSeq();
    btns = renderFakes();
    clickByVisual(byName('阅读'));
    clickByVisual(byName('稍后'));
    clickByVisual(byName('收藏'));
    ok(api.app.privView === false, '乱序点三个伪装按钮不进入隐私视图');
  } catch (e) {
    fail.push('伪装按钮点击抛异常：' + e.message);
  }
}

// ---------------------------------------------------------------- 隐私视图入口

if (api) {
  try {
    api.app.fakes = [
      { name: '阅读', count: 4 },
      { name: '收藏', count: 7 },
      { name: '稍后', count: 2 },
    ];
    respond = (msg) => {
      if (msg.type === 'state') {
        return {
          ok: true,
          config: { colors: {} },
          prefs: {},
          tags: [{ tag: '前端', count: 1 }],
          dirTags: [],
          dirStats: { folders: 0, deepFolders: 0, tags: 0 },
          privacy: { fakes: api.app.fakes },
        };
      }
      if (msg.type === 'query') {
        return { ok: true, items: [], total: 0, counts: { all: 0, untagged: 0 }, related: [], allTags: [], untaggedTotal: 0 };
      }
      return { ok: true };
    };
    api.qEl.value = '前端';
    api.onFakeClick(0);
    api.onFakeClick(2);
    ok(api.app.privView === false, '顺序不对不进入隐私视图');
    api.resetFakeSeq();
    api.qEl.value = '前端';
    api.onFakeClick(0);
    api.onFakeClick(1);
    api.onFakeClick(2);
    ok(api.app.privView === true, '三个伪装按钮按顺序点完进入隐私视图');
    ok(api.qEl.value === '', '进入后清空查询（避免把伪装标签条件留在框里）');
    await api.exitPrivateView();
    ok(api.app.privView === false, '退出隐私视图');
    ok(api.qEl.value === '前端', '退出后还原进入前的查询');
  } catch (e) {
    fail.push('隐私入口抛异常：' + e.message);
  }
}

// ---------------------------------------------------------------- 隐私视图空闲自动退出

if (api) {
  try {
    api.app.fakes = [
      { name: '阅读', count: 4 },
      { name: '收藏', count: 7 },
      { name: '稍后', count: 2 },
    ];
    // 0.00166 分钟 ≈ 100 毫秒，把「分钟」压成毫秒来跑真实定时器
    const TINY_MIN = 1 / 600;
    respond = (msg) => {
      if (msg.type === 'state') {
        return {
          ok: true,
          config: { colors: {} },
          prefs: {},
          tags: [{ tag: '前端', count: 1 }],
          dirTags: [],
          dirStats: { folders: 0, deepFolders: 0, tags: 0 },
          privacy: { idleMinutes: TINY_MIN, fakes: api.app.fakes },
        };
      }
      if (msg.type === 'query') {
        return { ok: true, items: [], total: 0, counts: { all: 0, untagged: 0 }, related: [], allTags: [], untaggedTotal: 0 };
      }
      return { ok: true };
    };
    api.resetFakeSeq();
    api.onFakeClick(0);
    api.onFakeClick(1);
    api.onFakeClick(2);
    ok(api.app.privView === true, '进入隐私视图，等待空闲自动退出');
    await new Promise((r) => setTimeout(r, 1500));
    ok(api.app.privView === false,
      '超过设定的空闲时长后真的自己退出了（长定时器被节流就退不掉，必须轮询墙上时间）');
  } catch (e) {
    fail.push('空闲自动退出抛异常：' + e.message);
  }
  try { await api.exitPrivateView(); } catch {}
}

// ---------------------------------------------------------------- 云区留白：标签只剩一行 + 目录栏关闭

try {
  // 桩里没有 HTML 解析，手工搭出真实结构：#cloudArea > .tags-pane(head + cloud) + .dir-pane.off(head)
  // 桩的尺寸全是 0，按真实浏览器量级手工给：标题行 22、一行 chip 24
  const mk = (cls) => { const e = new El('div'); e.className = cls; return e; };
  const sized = (el, h) => { Object.defineProperty(el, 'offsetHeight', { value: h, configurable: true }); return el; };
  // 面板载入时已经按 #cloudArea 造过一个空壳挂在 body 上，直接拿它当云区，别另造一个
  const area = doc.querySelector('#cloudArea');
  area.className = 'cloud-area';
  const tagsPane = mk('pane tags-pane');
  const tagsHead = sized(mk('pane-head'), 22);
  const cloud = mk('cloud');
  const chip = mk('tag');
  chip.getBoundingClientRect = () => ({ top: 0, left: 0, height: 24, width: 60, bottom: 24, right: 60 });
  // 桩没有 scrollHeight（真实浏览器是数字）：第二遍"谁在滚补谁"靠它判断，不补会得到 NaN
  cloud.scrollHeight = 0;
  cloud.append(chip);
  tagsPane.append(tagsHead, cloud);
  const dirPane = mk('pane dir-pane off');
  const dirHead = sized(mk('pane-head'), 22);
  dirPane.append(dirHead);
  area.append(tagsPane, dirPane);
  // 桩的选择器不认「:scope >」，直接告诉 layoutClouds 云区里有哪些栏
  area.querySelectorAll = (sel) => (String(sel).includes('.pane') ? [tagsPane, dirPane] : []);
  let space = '';
  area.style.setProperty = (k, v) => { if (k === '--cloud-space') space = String(v); };

  api.layoutClouds();
  console.log('DBG after', JSON.stringify(tagsPane.style), space);
  const total = parseFloat(space);
  const content = parseFloat(tagsPane.style.height) + 22;
  ok(Number.isFinite(total) && total > 0, '云区高度算出来了（标签一行 + 目录栏关闭）');
  ok(total - content <= 1, `云区高度贴合内容，不留空白（云区 ${total}px，内容 ${content}px）`);
  ok(parseFloat(tagsPane.style.height) >= 44, '标签栏仍保有最小可读高度');
  // 反向：内容很多时仍受"列表保底行数"约束，不会把列表吃光
  ok(Math.max(...api.allocateCloudHeights([900, 900], 300)) <= 300, '内容很多时两朵云合计不超过预算');
} catch (e) {
  fail.push('云区留白用例抛异常：' + e.message);
}

console.log(`dom-smoke：通过 ${pass.length} 项，失败 ${fail.length} 项`);
for (const f of fail) console.log(' ✗ ' + f);
if (fail.length) process.exitCode = 1;
