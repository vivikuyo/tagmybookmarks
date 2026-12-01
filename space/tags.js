// 标签管理视图：全量标签表 + 批量重命名/合并/删除 + 颜色 + 撤销
import { PALETTE, colorFor, isExplicitColor, resolveColorValue } from '../lib/palette.js';
import { escapeTag, quoteTag } from '../lib/query.js';
import { PATH_SEP } from '../lib/index.js';

const $ = (sel) => document.querySelector(sel);

let state = { tags: [], colors: {}, aliases: {}, dirTags: [], blockedDirs: [], excludedDirs: [], privacy: null };
let dirKeyword = '';
let dirFilter = 'all';
let selected = new Set();
let filter = 'all';
let keyword = '';
let pollTimer = null;
let busy = false;

const toastEl = () => $('#toast');

function toast(text, isErr = false) {
  const el = toastEl();
  el.textContent = text;
  el.className = 'toast' + (isErr ? ' err' : '');
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (el.hidden = true), 3200);
}

function send(msg) {
  return chrome.runtime.sendMessage(msg).then((r) => {
    if (!r) throw new Error('后台无响应，试着重载扩展');
    if (r.error) throw new Error(r.error);
    return r;
  });
}

// ------------------------------------------------------------ 弹窗

let modalResolve = null;

export function modal({ title, desc = '', input = null, okText = '确定', cancelText = '取消' }) {
  const box = $('#modal');
  $('#modalTitle').textContent = title;
  $('#modalDesc').textContent = desc;
  const inp = $('#modalInput');
  if (input === null) {
    inp.hidden = true;
    inp.value = '';
  } else {
    inp.hidden = false;
    inp.value = input;
  }
  $('#modalOk').textContent = okText;
  $('#modalCancel').textContent = cancelText;
  box.hidden = false;
  // 有输入框就聚焦输入框；纯确认框把焦点放到「确定」上，这样回车和空格都能直接触发
  if (input !== null) setTimeout(() => inp.focus(), 50);
  else setTimeout(() => $('#modalOk').focus(), 50);

  return new Promise((resolve) => {
    modalResolve = resolve;
  });
}

function closeModal(value) {
  $('#modal').hidden = true;
  const r = modalResolve;
  modalResolve = null;
  if (r) r(value);
}

// ------------------------------------------------------------ 渲染

function matches(tag, count) {
  if (keyword && !tag.toLowerCase().includes(keyword.toLowerCase())) return false;
  if (filter === 'nocolor') return !isExplicitColor(tag, state.colors);
  if (filter === 'rare') return count === 1;
  return true;
}

// 图标：标签墙每个 chip 内就地带「重命名 / 删除」，不用把鼠标挪到右侧操作列
function chipActions(t) {
  const acts = document.createElement('span');
  acts.className = 'chip-acts';
  const renameBtn = document.createElement('button');
  renameBtn.type = 'button';
  renameBtn.textContent = '重命名';
  renameBtn.title = '把这个标签改名（所有书签标题里一起改）';
  renameBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    doReplace([t.tag]);
  });
  const purgeBtn = document.createElement('button');
  purgeBtn.type = 'button';
  purgeBtn.className = 'danger-text';
  purgeBtn.textContent = '删除';
  purgeBtn.title = '把这个标签从所有书签标题里摘掉';
  purgeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    doPurge([t.tag]);
  });
  acts.append(renameBtn, purgeBtn);
  return acts;
}

/** 标签墙：所有 chip 统一尺寸，chip 内就地放勾选框/颜色点/名字/计数/重命名/删除 */
export function render() {
  const wall = $('#tagWall');
  if (!wall) return;
  wall.textContent = '';

  const list = state.tags.filter((t) => matches(t.tag, t.count));
  $('#tagSummary').textContent = `${state.tags.length} 个标签 · 显示 ${list.length} 个 · 已选 ${selected.size} 个`;

  for (const t of list) {
    const chip = document.createElement('div');
    chip.className = 'tagchip';
    if (selected.has(t.tag)) chip.classList.add('on');
    chip.title = `${t.tag}：${t.count} 条书签`;

    const ck = document.createElement('input');
    ck.type = 'checkbox';
    ck.className = 'bm-cb chip-ck';
    ck.checked = selected.has(t.tag);
    ck.title = '勾选后可用上方批量操作（重命名 / 合并到 / 删除标签）';
    ck.addEventListener('change', () => {
      if (ck.checked) selected.add(t.tag);
      else selected.delete(t.tag);
      chip.classList.toggle('on', ck.checked);
      refreshSelectionMeta();
    });

    // 颜色点：点开调色板（原表格里的「颜色」列）
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'dot';
    dot.style.background = colorFor(t.tag, state.colors);
    dot.title = isExplicitColor(t.tag, state.colors) ? '已手动设色（点开改色）' : '按标签名取色（点开可改色）';
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      openPalette(t.tag, dot);
    });

    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'chip-name';
    name.textContent = t.tag;
    name.title = '查看这个标签下的书签';
    name.addEventListener('click', () => openDrawer(t.tag));

    const n = document.createElement('span');
    n.className = 'chip-n';
    n.textContent = String(t.count);

    chip.append(ck, dot, name, n, chipActions(t));
    wall.append(chip);
  }

  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'empty chipwall-empty';
    p.textContent = state.tags.length ? '没有符合筛选条件的标签' : '还没有任何标签。去侧边栏给书签打几个标签吧。';
    wall.append(p);
  }

  updateBulkBar();
}

// 全选本页 = 当前可见的标签（跟随搜索与筛选）；取消只清这些，不碰被筛掉的已选项
function visibleTags() {
  return state.tags.filter((t) => matches(t.tag, t.count));
}

function toggleVisible(on) {
  const list = visibleTags();
  for (const t of list) {
    if (on) selected.add(t.tag);
    else selected.delete(t.tag);
  }
  render();
}



// 勾一行之后，表头三态、计数、批量条都要跟上（不重绘整表，避免闪）
function refreshSelectionMeta() {
  const list = visibleTags();
  $('#tagSummary').textContent = `${state.tags.length} 个标签 · 显示 ${list.length} 个 · 已选 ${selected.size} 个`;
  updateBulkBar();
}

function clearSelectionOnFilterChange() {
  if (!selected.size) return;
  selected.clear();
  toast('筛选条件已变，已清空选择');
}

function updateBulkBar() {
  const bar = $('#bulkBar');
  bar.hidden = false; // 常驻：出现/消失不再推挤表格

  const list = visibleTags();

  const pageBtn = $('#tagAllPage');
  if (pageBtn) {
    pageBtn.disabled = list.length === 0;
    pageBtn.title = `选中本页 ${list.length} 个标签`;
  }

  // 没有选择时按钮置灰（不隐藏），布局不动
  const needSel = selected.size > 0;
  for (const btn of bar.querySelectorAll('[data-bulk]')) btn.disabled = !needSel;
}

// ------------------------------------------------------------ 颜色弹层

/** 往 #pop 里铺调色板；选完关闭并回调。clearText 是「恢复默认」那颗按钮的文案 */
function fillPalettePop(onPick, clearText) {
  const pop = $('#pop');
  pop.textContent = '';
  pop.hidden = false;

  const grid = document.createElement('div');
  grid.className = 'pop-grid';
  PALETTE.forEach((p, i) => {
    const b = document.createElement('button');
    b.className = 'pop-swatch';
    b.style.background = p.hex;
    b.title = p.name || p.hex;
    b.addEventListener('click', async () => {
      pop.hidden = true;
      await onPick(String(i));
    });
    grid.append(b);
  });

  const foot = document.createElement('div');
  foot.className = 'pop-foot';

  // 自定义 hex：#RRGGBB
  const hex = document.createElement('input');
  hex.className = 'input hex';
  hex.placeholder = '#1a7f37';
  hex.maxLength = 7;
  const hexGo = document.createElement('button');
  hexGo.className = 'btn small';
  hexGo.textContent = '自定义';
  hexGo.addEventListener('click', async () => {
    const v = hex.value.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) {
      toast('颜色要写成 #RRGGBB，比如 #1a7f37', true);
      hex.focus();
      return;
    }
    pop.hidden = true;
    await onPick(v.toLowerCase());
  });
  hex.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') hexGo.click();
  });

  const clear = document.createElement('button');
  clear.className = 'btn ghost small';
  clear.textContent = clearText;
  clear.addEventListener('click', async () => {
    pop.hidden = true;
    await onPick('');
  });
  foot.append(hex, hexGo, clear);

  pop.append(grid, foot);
}

function placePalettePop(anchor) {
  const pop = $('#pop');
  const rect = anchor.getBoundingClientRect();
  pop.style.left = Math.min(rect.left, window.innerWidth - 220) + 'px';
  pop.style.top = rect.bottom + 6 + 'px';
}

function openPalette(tag, anchor) {
  fillPalettePop((v) => setColor(tag, v), '恢复默认色');
  placePalettePop(anchor);
}

// 点空白处收起调色板：没有这段，换了颜色点别处弹层会一直挂着
document.addEventListener('click', (e) => {
  const pop = $('#pop');
  if (!pop || pop.hidden) return;
  const t = e.target;
  if (t && t.closest && (t.closest('#pop') || t.closest('.fake-color'))) return;
  pop.hidden = true;
});

async function setColor(tag, value) {
  try {
    await send({ type: 'color:set', tag, value });
    await refresh();
    toast(value ? `已设色 ${tag}` : `${tag} 恢复默认色`);
  } catch (e) {
    toast(e.message, true);
  }
}

// ------------------------------------------------------------ 详情抽屉

let drawerTag = null;
let drawerIsDir = false;
let drawerDirKey = null; // 目录标签的 tagKey：抽屉直接按它取书签，不靠 @名 查询

async function openDrawer(tag, isDir = false, dirKey = null) {
  const drawer = $('#drawer');
  drawerTag = tag; // 右键操作后按它重开抽屉刷新
  drawerIsDir = isDir;
  drawerDirKey = dirKey;
  $('#drawerTitle').textContent = isDir ? `@${tag}` : `#${tag}`;
  const body = $('#drawerBody');
  body.textContent = '加载中…';
  drawer.hidden = false;

  try {
    const r = isDir && dirKey
      ? await send({ type: 'dir:rows', key: dirKey })
      : await send({ type: 'query', expr: (isDir ? '@' : '#') + quoteTag(tag), includePrivate: true });
    body.textContent = '';
    const head = document.createElement('p');
    head.className = 'hint';
    head.textContent = `${r.total} 条书签`;
    body.append(head);

    const ul = document.createElement('ul');
    ul.className = 'drawer-list';
    for (const item of (r.items || []).slice(0, 30)) {
      const li = document.createElement('li');
      const t = document.createElement('div');
      t.className = 't';
      t.textContent = item.title || item.url;
      const meta = document.createElement('div');
      meta.className = 'u';
      meta.textContent = `${item.tags.map((x) => '#' + x).join(' ')}${item.tags.length ? ' · ' : ''}${item.tags.length ? '' : ''}${item.url}`;
      li.append(t, meta);
      li.addEventListener('click', () => chrome.tabs.create({ url: item.url }));
      li.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openDrawerCtx(e.clientX, e.clientY, item, li);
      });
      ul.append(li);
    }
    body.append(ul);
    if (r.total > 30) {
      const more = document.createElement('p');
      more.className = 'hint';
      more.textContent = `只列前 30 条，共 ${r.total} 条`;
      body.append(more);
    }
  } catch (e) {
    body.textContent = e.message;
  }
}

/** 抽屉内右键菜单：复制网址 / 重命名 / 删除（.bm-ctx 与书签页同一套样式） */
function closeDrawerCtx() {
  const el = document.querySelector('.bm-ctx');
  if (el) el.remove();
}

function openDrawerCtx(x, y, item, li) {
  closeDrawerCtx();
  const el = document.createElement('div');
  el.className = 'bm-ctx';
  const items = [
    { label: '复制网址', run: () => copyDrawerUrl(item.url) },
    { label: '编辑网址', run: () => editDrawerUrl(li, item) },
    { label: '重命名（标签保留）', run: () => renameDrawerItem(item) },
    '-',
    { label: '删除（进回收站）', danger: true, run: () => deleteDrawerItem(item) },
  ];
  for (const it of items) {
    if (it === '-') {
      const hr = document.createElement('div');
      hr.className = 'bm-ctx-sep';
      el.append(hr);
      continue;
    }
    const b = document.createElement('button');
    b.textContent = it.label;
    if (it.danger) b.classList.add('danger');
    b.addEventListener('click', () => {
      closeDrawerCtx();
      it.run();
    });
    el.append(b);
  }
  document.body.append(el);
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 8))}px`;
  el.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 8))}px`;
}

/** 抽屉里就地改网址：把那一行的 .u 换成输入框，回车保存 / Esc 取消 */
function editDrawerUrl(li, item) {
  if (!li) return;
  const u = li.querySelector('.u');
  if (!u) return;
  const input = document.createElement('input');
  input.className = 'bm-url-edit';
  input.value = item.url || '';
  input.spellcheck = false;
  u.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const cancel = () => {
    if (done) return;
    done = true;
    input.replaceWith(u);
  };
  const commit = async () => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    input.replaceWith(u);
    if (!v || v === item.url) return;
    try {
      await send({ type: 'node:url', id: item.nodeIds[0], url: v });
      toast('已更新网址');
      await refresh();
      if (drawerTag) openDrawer(drawerTag, drawerIsDir, drawerDirKey);
    } catch (e) {
      toast(e.message || '保存失败', true);
    }
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
  });
  input.addEventListener('blur', cancel);
}

async function copyDrawerUrl(url) {
  try {
    await navigator.clipboard.writeText(url);
    toast('已复制网址');
  } catch {
    toast('复制失败，请手动复制', true);
  }
}

async function renameDrawerItem(item) {
  const v = await modal({
    title: '重命名书签',
    desc: '只改标题，标签保留。多个位置时改的是最靠前的那条。',
    input: item.title || '',
    okText: '确定',
  });
  if (v === null || !v.trim() || v.trim() === item.title) return;
  try {
    await send({ type: 'node:rename', id: item.nodeIds[0], title: v.trim() });
    toast('已重命名（标签保留）');
    await refresh();
    if (drawerTag) openDrawer(drawerTag, drawerIsDir, drawerDirKey);
  } catch (e) {
    toast(e.message, true);
  }
}

async function deleteDrawerItem(item) {
  try {
    const r = await send({ type: 'delete', ids: [item.nodeIds[0]] });
    if (r && r.needTrash) {
      toast('先到「书签」页设置回收站，再回来删除', true);
      return;
    }
    toast('已删除（进回收站，可撤销）');
    await refresh();
    if (drawerTag) openDrawer(drawerTag, drawerIsDir, drawerDirKey);
  } catch (e) {
    toast(e.message, true);
  }
}

// ------------------------------------------------------------ 批量动作

async function doReplace(tags) {
  const label = tags.length > 1 ? `把 ${tags.length} 个标签合并到` : `把「${tags[0]}」重命名为`;
  const priv = (state.privacy && state.privacy.tags) || [];
  const inPriv = tags.filter((t) => priv.some((p) => String(p).toLowerCase() === String(t).toLowerCase()));
  const privNote = inPriv.length
    ? `\n其中 ${inPriv.join('、')} 在隐私组：改名后这些书签仍然隐藏；若并入公开标签，目标会一并进入隐私组。`
    : '';
  const to = await modal({
    title: label,
    desc: '输入新的标签名。若该标签已存在，则相当于合并（不会出现两个同名标签）。\n下一步只是预览影响，确认之后才改写。' + privNote,
    input: tags.length === 1 ? tags[0] : '',
    okText: '下一步',
  });
  if (to === null) return;
  const target = String(to || '').trim();
  if (!target) return;

  let est;
  try {
    est = await send({ type: 'tags:merge', froms: tags, to: target, dryRun: true });
  } catch (e) {
    toast(e.message, true);
    return;
  }

  if (!est.nodes) {
    toast(`没有书签用到这些标签，无需改写（${est.unchangedKeys} 个标签集合不变）`);
    return;
  }

  const ok = await modal({
    title: '确认改写',
    desc:
      `将改写 ${est.nodes} 条书签（涉及 ${est.keys} 个标签集合），预计 ${(est.ms / 1000).toFixed(1)} 秒。\n` +
      (est.mergedIntoExisting ? `其中 ${est.mergedIntoExisting} 个集合里目标标签已存在，会去重合并。\n` : '') +
      `示例：\n${(est.samples || []).map((s) => '· ' + s.before + '  →  ' + s.after).join('\n')}`,
    input: null,
    okText: '执行',
  });
  if (ok === null) return;

  await runOp({ type: 'tags:merge', froms: tags, to: target }, `改写 ${est.nodes} 条`);
}

async function doPurge(tags) {
  const priv = (state.privacy && state.privacy.tags) || [];
  const inPriv = tags.filter((t) => priv.some((p) => String(p).toLowerCase() === String(t).toLowerCase()));
  const privNote = inPriv.length
    ? `\n注意：${inPriv.join('、')} 在隐私组，删除后这些书签会重新出现在侧边栏（管理台本来就看得到）。`
    : '';
  const ok = await modal({
    title: `删除标签 ${tags.join(' / ')}`,
    desc: '只摘掉标签，书签本身保留。此操作会改写用到这些标签的书签标题。' + privNote,
    input: null,
    okText: '删除',
  });
  if (ok === null) return;
  await runOp({ type: 'tags:purge', tags }, `删除标签 ${tags.join('/')}`);
}

/** 跑一个批量：Fire 出去 + 并行轮询进度，最后取回报告 */
async function runOp(msg, hint) {
  if (busy) return;
  busy = true;
  setBusyUI(true);

  const box = $('#batchProgress');
  box.hidden = false;
  $('#batchLabel').textContent = hint;
  $('#batchNums').textContent = '准备中…';
  $('#progressFill').style.width = '0%';

  const runner = send(msg);
  startPolling();

  try {
    const r = await runner;
    stopPolling();
    const bits = [];
    if (r.written) bits.push(`已写 ${r.written} 条`);
    if (r.failed) bits.push(`失败 ${r.failed} 条`);
    if (r.aborted) bits.push(`已取消（完成 ${r.done}/${r.total}）`);
    if (r.skipped || r.unchangedKeys) bits.push(`跳过 ${r.unchangedKeys || 0} 组`);
    toast(bits.length ? bits.join('，') + '，可撤销' : '没有需要改写的内容');
  } catch (e) {
    stopPolling();
    toast(e.message, true);
  } finally {
    busy = false;
    setBusyUI(false);
    setTimeout(() => (box.hidden = true), 600);
    await refresh();
  }
}

function setBusyUI(on) {
  document.querySelectorAll('[data-bulk]').forEach((b) => (b.disabled = on));
  const wall = $('#tagWall');
  if (wall) wall.classList.toggle('busy', on);
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(async () => {
    try {
      const p = await send({ type: 'bulk:progress' });
      if (!p.batch) return;
      const pct = Math.round((p.batch.done / Math.max(1, p.batch.total)) * 100);
      $('#progressFill').style.width = pct + '%';
      $('#batchNums').textContent = `${p.batch.done} / ${p.batch.total}${p.batch.failed ? ` · 失败 ${p.batch.failed}` : ''}`;
      $('#batchLabel').textContent = p.batch.label;
    } catch {}
  }, 250);
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

// ------------------------------------------------------------ 撤销 / 日志

// 与书签页同口径：默认折叠显示最近 5 条，点「更多」展开到 10 条，再点「收起」
const UNDO_SHOW = 5;
const UNDO_MAX = 10;
let undoExpanded = false;

async function renderUndo() {
  const box = $('#undoBox');
  const ul = $('#undoList');
  try {
    const r = await send({ type: 'undo:list' });
    const more = $('#undoMore');
    ul.textContent = '';
    if (!r.items || !r.items.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const show = undoExpanded ? UNDO_MAX : UNDO_SHOW;
    for (const it of r.items.slice().reverse().slice(0, show)) {
      const li = document.createElement('li');
      const time = new Date(it.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      const txt = document.createElement('span');
      txt.textContent = `${time} ${it.label} · ${it.count} 条`;
      const btn = document.createElement('button');
      btn.className = 'btn ghost small';
      btn.textContent = '撤销';
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const res = await send({ type: 'undo:apply', index: it.index });
          const bits = [`回滚 ${res.restored} 条`];
          if (res.skipped) bits.push(`跳过 ${res.skipped} 条（已被改动）`);
          if (res.missing) bits.push(`已不存在 ${res.missing} 条`);
          toast(bits.join('，'));
          await refresh();
        } catch (e) {
          toast(e.message, true);
          btn.disabled = false;
        }
      });
      li.append(txt, btn);
      ul.append(li);
    }
    if (more) {
      more.hidden = r.items.length <= UNDO_SHOW;
      more.textContent = undoExpanded ? '收起' : `更多（${Math.min(r.items.length, UNDO_MAX)}）`;
    }
  } catch {
    box.hidden = true;
  }
}

async function renderJournal() {
  try {
    const r = await send({ type: 'journal:read' });
    const bar = $('#journalBar');
    if (!r.journal) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    $('#journalText').textContent = `上次批量「${r.journal.label}」中断在 ${r.journal.done}/${r.journal.total}。重跑一遍是安全的（已改过的会跳过）。`;
    const btn = $('#btnResume');
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await runOp(r.journal.spec, r.journal.label);
      } finally {
        btn.disabled = false;
      }
    };
  } catch {}
}

// ------------------------------------------------------------ 别名

// 目录标签：名字只读（改文件夹名去原生管理器），颜色可设
function matchesDir(tag, count) {
  if (dirKeyword && !tag.toLowerCase().includes(dirKeyword.toLowerCase())) return false;
  if (dirFilter === 'nocolor') return !isExplicitColor(tag, state.colors);
  if (dirFilter === 'rare') return count === 1;
  return true;
}

function renderDirTags() {
  const box = $('#dirTagRows');
  if (!box) return;
  box.textContent = '';
  const all = state.dirTags || [];
  const list = all.filter((t) => matchesDir(t.tag, t.count));
  const sum = $('#dirSummary');
  if (sum) {
    const deep = (state.dirStats && state.dirStats.deepFolders) || 0;
    const emptyish = Math.max(0, deep - all.length);
    const parts = [];
    if (all.length) parts.push(`${all.length} 个目录 · 显示 ${list.length} 个`);
    if (emptyish) parts.push(`${emptyish} 个文件夹没有书签未被投影`);
    sum.textContent = parts.join(' · ');
  }
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = all.length
      ? '当前搜索/筛选下没有目录标签。'
      : '书签栏里还没有带书签的子文件夹。建了文件夹并放书签进去，这里就会出现对应的 @标签。';
    box.append(p);
    return;
  }
  for (const t of list) {
    const row = document.createElement('span');
    row.className = 'dir-chip';
    const dot = document.createElement('button');
    dot.className = 'dir-dot';
    dot.style.background = colorFor(t.tag, state.colors);
    dot.title = '设置颜色';
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      openPalette(t.tag, dot);
    });
    const name = document.createElement('code');
    name.textContent = '@' + t.tag;
    name.title = '查看这个目录下的书签';
    name.style.cursor = 'pointer';
    name.addEventListener('click', () => openDrawer(t.tag, true, t.key));
    const cnt = document.createElement('span');
    cnt.className = 'c';
    cnt.textContent = t.count;
    const blk = document.createElement('button');
    blk.className = 'btn ghost small sep';
    blk.textContent = '隐藏';
    blk.title = '只隐藏这个目录名；@查询仍然有效';
    blk.addEventListener('click', async (e) => {
      e.stopPropagation();
      await blockDir(t.tag, false);
    });

    const blkAll = document.createElement('button');
    blkAll.className = 'btn ghost small';
    blkAll.textContent = '隐藏整枝';
    blkAll.title = '连同这个文件夹下面的所有下级目录一起隐藏';
    blkAll.addEventListener('click', async (e) => {
      e.stopPropagation();
      await blockDir(t.tag, true);
    });

    const ex = document.createElement('button');
    ex.className = 'btn ghost small danger-text';
    ex.textContent = '排除';
    ex.title = '整棵子树都不进索引（搜不到、不统计），适合回收站这类不想被检索的目录';
    ex.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const r = await send({ type: 'dirs:exclude', tag: t.tag, excluded: true });
        const added = (r && r.added) || [t.tag];
        toast(r && r.ambiguous ? `同名 ${added.length} 处，均已按路径排除` : `已排除：${added[0]}`);
        await refresh();
      } catch (err) {
        toast(err.message, true);
      }
    });

    row.append(dot, name, cnt, blk, blkAll, ex);
    box.append(row);
  }
}

function renderExcludedDirs() {
  const wrap = $('#dirExcluded');
  const rows = $('#dirExcludedRows');
  if (!wrap || !rows) return;
  const list = state.excludedDirs || [];
  wrap.hidden = !list.length;
  rows.textContent = '';
  if (!list.length) return;

  const all = document.createElement('button');
  all.className = 'btn ghost small';
  all.textContent = '全部恢复';
  all.addEventListener('click', async () => {
    try {
      for (const n of list.slice()) await send({ type: 'dirs:exclude', tag: n, excluded: false });
      toast('已全部恢复索引');
      await refresh();
    } catch (err) {
      toast(err.message, true);
    }
  });

  for (const name of list) {
    const chip = document.createElement('span');
    chip.className = 'dir-chip';
    const code = document.createElement('code');
    const slash = String(name).lastIndexOf(PATH_SEP);
    code.textContent = slash >= 0 ? String(name).slice(slash + 1) : name;
    code.title = String(name).split(PATH_SEP).join('/');
    if (slash >= 0) {
      const where = document.createElement('span');
      where.className = 'hint';
      where.textContent = ` ${String(name).slice(0, slash).split(PATH_SEP).join('/')} › `;
      chip.append(where);
    }
    const restore = document.createElement('button');
    restore.className = 'btn ghost small';
    restore.textContent = '恢复';
    restore.addEventListener('click', async () => {
      try {
        await send({ type: 'dirs:exclude', tag: name, excluded: false });
        toast(`已恢复 ${name}`);
        await refresh();
      } catch (err) {
        toast(err.message, true);
      }
    });
    chip.append(code, restore);
    rows.append(chip);
  }
  rows.append(all);
}

// 搜索框的 × ：有内容才显示，点掉清空并立刻重绘
function bindSearchClear() {
  document.querySelectorAll('.search').forEach((wrap) => {
    const input = wrap.querySelector('input');
    const x = wrap.querySelector('.search-x');
    if (!input || !x) return;
    const sync = () => wrap.classList.toggle('has', !!input.value);
    sync();
    input.addEventListener('input', sync);
    x.addEventListener('click', () => {
      input.value = '';
      sync();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
  });
}

async function blockDir(tag, cascade) {
  try {
    const r = await send({ type: 'dirs:block', tag, blocked: true, cascade: !!cascade });
    const added = (r && r.added) || [tag];
    toast(cascade ? `已隐藏整枝：${added.length} 个目录` : `已隐藏 ${tag}`);
    await refresh();
  } catch (err) {
    toast(err.message, true);
  }
}

function renderBlockedDirs() {
  const wrap = $('#dirBlocked');
  const rows = $('#dirBlockedRows');
  if (!wrap || !rows) return;
  const list = state.blockedDirs || [];
  wrap.hidden = !list.length;
  rows.textContent = '';
  if (list.length > 1) {
    const all = document.createElement('button');
    all.className = 'btn ghost small';
    all.textContent = '全部恢复';
    all.addEventListener('click', async () => {
      try {
        for (const n of list.slice()) await send({ type: 'dirs:block', tag: n, blocked: false });
        toast('已全部恢复显示');
        await refresh();
      } catch (err) {
        toast(err.message, true);
      }
    });
    rows.append(all);
  }
  for (const name of list) {
    const chip = document.createElement('span');
    chip.className = 'dir-chip';
    const code = document.createElement('code');
    code.textContent = '@' + name;
    const restore = document.createElement('button');
    restore.className = 'btn ghost small';
    restore.textContent = '恢复';
    restore.addEventListener('click', async () => {
      try {
        await send({ type: 'dirs:block', tag: name, blocked: false });
        toast(`已恢复 ${name}`);
        await refresh();
      } catch (err) {
        toast(err.message, true);
      }
    });
    chip.append(code, restore);
    rows.append(chip);
  }
}

function renderAliases() {
  const rows = $('#aliasRows');
  if (!rows) return;
  rows.textContent = '';
  const entries = Object.entries(state.aliases || {}).sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  );

  if (!entries.length) {
    const li = document.createElement('li');
    li.className = 'alias-empty';
    li.textContent = '还没有别名。常用场景：给长标签起个短的查询名。';
    rows.append(li);
  }

  for (const [alias, target] of entries) {
    const li = document.createElement('li');
    const a = document.createElement('span');
    a.className = 'alias-a';
    a.textContent = alias;
    const arr = document.createElement('span');
    arr.className = 'arr';
    arr.textContent = '→';
    const t = document.createElement('span');
    t.className = 'alias-t';
    t.textContent = target;
    const del = document.createElement('button');
    del.className = 'btn ghost small danger-text';
    del.textContent = '删除';
    del.addEventListener('click', async () => {
      try {
        await send({ type: 'alias:set', alias, target: '' });
        toast(`已删除别名 ${alias}`);
        await refresh();
      } catch (e) {
        toast(e.message, true);
      }
    });
    li.append(a, arr, t, del);
    rows.append(li);
  }

  // 规范标签候选 = 现有全部标签
  const dl = $('#tagDatalist');
  if (dl) {
    dl.textContent = '';
    for (const t of state.tags) {
      const opt = document.createElement('option');
      opt.value = t.tag;
      dl.append(opt);
    }
  }
}

function bindAlias() {
  const add = $('#btnAliasAdd');
  if (!add) return;
  add.addEventListener('click', async () => {
    const alias = $('#aliasName').value.trim();
    const target = $('#aliasTarget').value.trim();
    if (!alias || !target) {
      toast('别名和规范标签都要填', true);
      return;
    }
    try {
      await send({ type: 'alias:set', alias, target });
      $('#aliasName').value = '';
      $('#aliasTarget').value = '';
      toast(`已添加：${alias} → ${target}`);
      await refresh();
    } catch (e) {
      toast(e.message, true);
    }
  });
  for (const id of ['#aliasName', '#aliasTarget']) {
    $(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') add.click();
    });
  }
}


// ------------------------------------------------------------ 隐私组

function privTagCount(name) {
  const k = String(name).toLowerCase();
  const t = state.tags.find((x) => String(x.tag).toLowerCase() === k);
  return t ? t.count : 0;
}

function renderPrivacy() {
  const p = state.privacy;
  privSuggestSelected.clear();
  syncPrivAddLabel();
  hidePrivTagSuggest();
  if (!p) return;

  const tagBox = $('#privTagRows');
  if (tagBox) {
    tagBox.textContent = '';
    if (!p.tags.length) {
      const h = document.createElement('span');
      h.className = 'hint';
      h.textContent = '还没有隐私标签。';
      tagBox.append(h);
    }
    for (const name of p.tags) {
      const chip = document.createElement('span');
      chip.className = 'dir-chip priv-tag-chip';
      const code = document.createElement('code');
      code.textContent = name;
      const cnt = document.createElement('span');
      cnt.className = 'c';
      cnt.textContent = privTagCount(name);
      const rm = document.createElement('button');
      rm.className = 'btn ghost small danger-text';
      rm.textContent = '移出';
      rm.addEventListener('click', () => savePrivacy({ tags: p.tags.filter((x) => x !== name) }));
      chip.append(code, cnt, rm);
      tagBox.append(chip);
    }
    const meta = $('#privTagMeta');
    if (meta) meta.textContent = `· ${p.tags.length} 个`;
  }

  const dirBox = $('#privDirRows');
  if (dirBox) {
    dirBox.textContent = '';
    if (!p.dirs.length) {
      const h = document.createElement('span');
      h.className = 'hint';
      h.textContent = '还没有隐私目录。';
      dirBox.append(h);
    }
    for (const path of p.dirs) {
      const chip = document.createElement('span');
      chip.className = 'dir-chip';
      const code = document.createElement('code');
      code.textContent = String(path).split(PATH_SEP).join(' › ');
      const rm = document.createElement('button');
      rm.className = 'btn ghost small danger-text';
      rm.textContent = '移出';
      rm.addEventListener('click', () => savePrivacy({ dirs: p.dirs.filter((x) => x !== path) }));
      chip.append(code, rm);
      dirBox.append(chip);
    }
    const meta = $('#privDirMeta');
    if (meta) meta.textContent = `· ${p.dirs.length} 个 · 整枝生效`;
  }

  const sel = $('#privDirSelect');
  if (sel) {
    const keep = sel.value;
    sel.textContent = '';
    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = '选择目录…';
    sel.append(opt0);
    for (const path of p.allDirs || []) {
      if (p.dirs.includes(path)) continue;
      const o = document.createElement('option');
      o.value = path;
      o.textContent = String(path).split(PATH_SEP).join(' › ');
      sel.append(o);
    }
    if (keep) sel.value = keep;
  }

  const warn = $('#privWarn');
  if (warn) {
    const bits = [];
    if (p.invalidDirs && p.invalidDirs.length) bits.push(`路径已失效（目录改名或移动了）：${p.invalidDirs.map((x) => String(x).split(PATH_SEP).join(' › ')).join('、')}`);
    if (p.missingTags && p.missingTags.length) bits.push(`标签已不存在：${p.missingTags.join('、')}`);
    warn.textContent = bits.join('；');
    warn.hidden = !bits.length;
  }

  const idle = $('#privIdle');
  if (idle) idle.value = String(p.idleMinutes == null ? 10 : p.idleMinutes);
  const fakeBox = $('#privFakeRows');
  if (fakeBox) {
    fakeBox.textContent = '';
    for (let i = 0; i < 3; i++) {
      const f = (p.fakes && p.fakes[i]) || { name: '', count: 0 };
      const row = document.createElement('div');
      row.className = 'priv-fake';
      const idx = document.createElement('span');
      idx.className = 'idx';
      idx.textContent = String(i + 1);
      const name = document.createElement('input');
      name.className = 'input name fake-name';
      name.value = f.name || '';
      name.placeholder = `第 ${i + 1} 个按钮名`;
      const count = document.createElement('input');
      count.className = 'input count fake-count';
      count.type = 'number';
      count.min = '0';
      count.max = '9999';
      count.value = String(f.count || 0);
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'fake-color';
      paintFakeSwatch(sw, f.color || '');
      sw.addEventListener('click', (e) => {
        e.stopPropagation();
        openFakePalette(sw, i);
      });
      row.append(idx, name, count, sw);
      fakeBox.append(row);
    }
  }
}

async function savePrivacy(patch) {
  try {
    await send({ type: 'privacy:set', ...patch });
    toast('已更新隐私组');
    await refresh();
  } catch (e) {
    toast(e.message, true);
  }
}

// 隐私标签候选浮层：照侧边栏「打标签」候选框做彩色胶囊，不用浏览器原生 datalist
let privSuggestItems = [];
let privSuggestActive = -1;
let privSuggestSelected = new Set(); // 候选里已经点选的标签（保留原始大小写），支持一次加入多个

function hasPrivSelected(name) {
  const k = String(name).toLowerCase();
  return [...privSuggestSelected].some((x) => String(x).toLowerCase() === k);
}

function togglePrivSelected(name) {
  const k = String(name).toLowerCase();
  const cur = [...privSuggestSelected].find((x) => String(x).toLowerCase() === k);
  if (cur) privSuggestSelected.delete(cur);
  else privSuggestSelected.add(String(name));
  return !cur;
}

function syncPrivAddLabel() {
  const btn = $('#privTagAdd');
  if (!btn) return;
  const n = privSuggestSelected.size;
  btn.textContent = n ? `加入 ${n} 个` : '加入';
}

function privSuggestEl() {
  return $('#privTagSuggest');
}

function privSuggestInput() {
  return $('#privTagInput');
}

function hidePrivTagSuggest() {
  const box = privSuggestEl();
  if (box) box.hidden = true;
  privSuggestActive = -1;
}

function renderPrivTagSuggest() {
  const box = privSuggestEl();
  const input = privSuggestInput();
  if (!box || !input) return;
  const used = new Set(((state.privacy && state.privacy.tags) || []).map((x) => String(x).toLowerCase()));
  const needle = input.value.trim().toLowerCase();
  const items = state.tags
    .filter((t) => !used.has(String(t.tag).toLowerCase()))
    .filter((t) => !needle || String(t.tag).toLowerCase().includes(needle))
    .slice(0, 200);

  box.textContent = '';
  privSuggestActive = -1;
  if (!items.length) {
    const h = document.createElement('span');
    h.className = 'priv-suggest-empty';
    h.textContent = needle && used.has(needle) ? '这个标签已经在隐私组里了' : '没有匹配的标签';
    box.append(h);
  } else {
    items.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'priv-suggest-chip';
      b.style.setProperty('--tc', colorFor(t.tag, state.colors));
      b.title = `${t.tag}：${t.count} 条书签`;
      const on = hasPrivSelected(t.tag);
      b.classList.toggle('on', on);
      const n = document.createElement('span');
      n.textContent = t.tag;
      const c = document.createElement('span');
      c.className = 'n';
      c.textContent = t.count;
      b.append(n, c);
      // 多选：点一下选中，再点一下取消；选完统一用「加入 N 个」提交
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        const picked = togglePrivSelected(t.tag);
        b.classList.toggle('on', picked);
        b.title = picked ? `再点一下取消 ${t.tag}` : `${t.tag}：${t.count} 条书签`;
        syncPrivAddLabel();
        input.focus();
      });
      box.append(b);
    });
  }
  privSuggestItems = items;
  box.hidden = false;
  // 放得下就整列展开：按到窗口底部的剩余空间限高，真的放不下才在框内滚动
  const below = (window.innerHeight || 600) - box.getBoundingClientRect().top - 10;
  box.style.maxHeight = `${Math.max(60, Math.floor(below))}px`;
}

function movePrivTagSuggest(delta) {
  const box = privSuggestEl();
  if (!box || box.hidden || !privSuggestItems.length) return false;
  const buttons = [...box.querySelectorAll('.priv-suggest-chip')];
  if (privSuggestActive < 0) privSuggestActive = delta > 0 ? 0 : buttons.length - 1;
  else privSuggestActive = (privSuggestActive + delta + buttons.length) % buttons.length;
  buttons.forEach((b, i) => b.classList.toggle('active', i === privSuggestActive));
  buttons[privSuggestActive].scrollIntoView({ block: 'nearest' });
  return true;
}

// 伪装按钮的色块：没设色时画斜纹表示「自动」，设了就把实色铺上
function paintFakeSwatch(btn, color) {
  const hex = resolveColorValue(color);
  btn.dataset.color = color || '';
  btn.classList.toggle('auto', !hex);
  btn.style.background = hex || '';
  btn.title = hex ? `按钮颜色 ${hex}` : '按钮颜色：自动（按名字取色）';
}

/** 读回三行输入；slot/color 用来把某一行的颜色替换成刚选的值 */
function fakeRowValues(slot, color) {
  const names = [...document.querySelectorAll('.fake-name')].map((x) => x.value.trim());
  const counts = [...document.querySelectorAll('.fake-count')].map((x) => Number(x.value) || 0);
  const colors = [...document.querySelectorAll('.fake-color')].map((x) => x.dataset.color || '');
  if (slot != null) colors[slot] = color == null ? '' : String(color);
  return { names, counts, colors };
}

function buildFakes(v) {
  return v.names.map((name, i) => ({ name, count: v.counts[i], color: v.colors[i] }));
}

function openFakePalette(swatch, slot) {
  fillPalettePop(async (value) => {
    const v = fakeRowValues(slot, value);
    if (v.names.some((n) => !n)) {
      toast('先填满三个伪装按钮的名字，再设颜色', true);
      return;
    }
    paintFakeSwatch(swatch, value);
    await savePrivacy({ fakes: buildFakes(v) });
  }, '自动取色');
  placePalettePop(swatch);
}

function bindPrivacy() {
  const addTag = $('#privTagAdd');
  if (addTag) {
    const input = $('#privTagInput');
    const doAdd = () => {
      const p = state.privacy;
      if (!p) return;
      const typed = input.value.trim();
      const picked = privSuggestSelected.size ? [...privSuggestSelected] : (typed ? [typed] : []);
      if (!picked.length) {
        toast('先选候选标签，或输入标签名');
        return;
      }
      const used = new Set(p.tags.map((x) => x.toLowerCase()));
      const fresh = [];
      for (const name of picked) {
        const k = String(name).toLowerCase();
        if (used.has(k) || fresh.some((x) => x.toLowerCase() === k)) continue;
        fresh.push(name);
      }
      if (!fresh.length) {
        toast('已经在隐私组里了');
        return;
      }
      input.value = '';
      privSuggestSelected.clear();
      syncPrivAddLabel();
      hidePrivTagSuggest();
      savePrivacy({ tags: [...p.tags, ...fresh] });
    };
    addTag.addEventListener('click', doAdd);
    input.addEventListener('focus', renderPrivTagSuggest);
    input.addEventListener('input', renderPrivTagSuggest);
    input.addEventListener('blur', () => setTimeout(hidePrivTagSuggest, 120));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (movePrivTagSuggest(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
        return;
      }
      if (e.key === 'Escape') {
        hidePrivTagSuggest();
        return;
      }
      if (e.key === 'Tab') {
        hidePrivTagSuggest();
        return;
      }
      if (e.key === 'Enter') {
        if (!privSuggestEl().hidden && privSuggestActive >= 0 && privSuggestItems[privSuggestActive]) {
          // 回车只切换高亮候选，最后统一按「加入 N 个」提交
          e.preventDefault();
          const item = privSuggestItems[privSuggestActive];
          const tag = item.tag;
          const picked = togglePrivSelected(tag);
          const btn = privSuggestEl().querySelectorAll('.priv-suggest-chip')[privSuggestActive];
          if (btn) {
            btn.classList.toggle('on', picked);
            btn.title = picked ? `再点一下取消 ${tag}` : `${tag}：${item.count} 条书签`;
          }
          syncPrivAddLabel();
          return;
        }
        doAdd();
      }
    });
  }

  const field = $('.priv-tag-field');
  if (field) {
    document.addEventListener('pointerdown', (e) => {
      if (!privSuggestEl() || privSuggestEl().hidden) return;
      if (!field.contains(e.target)) hidePrivTagSuggest();
    });
  }

  const addDir = $('#privDirAdd');
  if (addDir) {
    addDir.addEventListener('click', () => {
      const p = state.privacy;
      const path = $('#privDirSelect').value;
      if (!path || !p) return;
      savePrivacy({ dirs: [...p.dirs, path] });
    });
  }


  const idleEl = $('#privIdle');
  const saveFakes = $('#privFakeSave');
  if (saveFakes) {
    saveFakes.addEventListener('click', () => {
      const v = fakeRowValues();
      if (v.names.some((n) => !n)) {
        toast('三个伪装按钮都要填名字', true);
        return;
      }
      savePrivacy({ fakes: buildFakes(v) });
    });
  }

  // 退出时长单独一块，单独保存：改时长不必连带重写三个入口名
  const saveIdle = $('#privIdleSave');
  if (saveIdle) {
    const readIdle = () => {
      const raw = idleEl ? String(idleEl.value).trim() : '';
      if (raw === '') return null;
      const min = Number(raw);
      if (!Number.isFinite(min) || min < 0 || min > 120) return NaN;
      return Math.round(min);
    };
    saveIdle.addEventListener('click', () => {
      const min = readIdle();
      if (min === null || Number.isNaN(min)) {
        toast('退出时长要填 0 到 120 之间的分钟数（0 表示不自动退出）', true);
        if (idleEl) idleEl.focus();
        return;
      }
      savePrivacy({ idleMinutes: min });
    });
    if (idleEl) {
      idleEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        saveIdle.click();
      });
    }
  }
}

// ------------------------------------------------------------ 生命周期

export async function refresh() {
  const st = await send({ type: 'state', includePrivate: true });
  state.tags = st.tags || [];
  state.colors = (st.config && st.config.colors) || {};
  state.aliases = (st.config && st.config.aliases) || {};

  // 清掉已经不存在的选中项
  const alive = new Set(state.tags.map((t) => t.tag));
  for (const t of [...selected]) if (!alive.has(t)) selected.delete(t);

  render();
  state.dirTags = st.dirTags || [];
  state.blockedDirs = st.blockedDirs || [];
  state.excludedDirs = st.excludedDirs || [];
  state.dirStats = st.dirStats || { folders: 0, deepFolders: 0, tags: 0 };
  state.privacy = st.privacy || null;
  renderDirTags();
  renderBlockedDirs();
  renderExcludedDirs();
  renderAliases();
  renderPrivacy();
  await renderUndo();
  await renderJournal();
}

chrome.runtime.onMessage.addListener((m) => {
  if (m && m.type === 'app:changed') refresh();
});

export function init() {
  bindAlias();
  bindPrivacy();
  const undoMore = $('#undoMore');
  if (undoMore) {
    undoMore.addEventListener('click', () => {
      undoExpanded = !undoExpanded;
      renderUndo().catch(() => {});
    });
  }
  const allPage = $('#tagAllPage');
  if (allPage) allPage.addEventListener('click', () => toggleVisible(true));
  $('#tagSearch').addEventListener('input', (e) => {
    keyword = e.target.value.trim();
    clearSelectionOnFilterChange();
    render();
  });
  bindSearchClear();

  const dirSearch = $('#dirSearch');
  if (dirSearch) {
    dirSearch.addEventListener('input', (e) => {
      dirKeyword = e.target.value.trim();
      renderDirTags();
    });
  }
  const dirFilters = $('#dirFilters');
  if (dirFilters) {
    dirFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-f]');
      if (!btn) return;
      dirFilter = btn.dataset.f;
      dirFilters.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
      renderDirTags();
    });
  }

  $('#tagFilters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-f]');
    if (!btn) return;
    filter = btn.dataset.f;
    $('#tagFilters').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
    clearSelectionOnFilterChange();
    render();
  });

  $('#bulkBar').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bulk]');
    if (!btn) return;
    const tags = [...selected];
    if (btn.dataset.bulk === 'clear') {
      selected.clear();
      render();
      return;
    }
    if (!tags.length) return;
    if (btn.dataset.bulk === 'rename' || btn.dataset.bulk === 'merge') await doReplace(tags);
    if (btn.dataset.bulk === 'purge') await doPurge(tags);
  });

  $('#btnCancelBatch').addEventListener('click', async () => {
    try {
      await send({ type: 'bulk:cancel' });
      toast('已请求取消，当前这 20 条写完就停');
    } catch (e) {
      toast(e.message, true);
    }
  });

  $('#drawerClose').addEventListener('click', () => ($('#drawer').hidden = true));
  // 点击抽屉外空白自动关闭：用 mousedown（chip 的 click 开抽屉发生在 mousedown 之后，不会刚开就关）
  document.addEventListener('mousedown', (e) => {
    const drawer = $('#drawer');
    if (!drawer.hidden && !drawer.contains(e.target)) drawer.hidden = true;
  });
  // 右键菜单开着时，点别处收起
  document.addEventListener('mousedown', (e) => {
    const ctx = document.querySelector('.bm-ctx');
    if (ctx && !ctx.contains(e.target)) closeDrawerCtx();
  });

  $('#modalCancel').addEventListener('click', () => closeModal(null));
  $('#modalOk').addEventListener('click', () => {
    const inp = $('#modalInput');
    closeModal(inp.hidden ? true : inp.value);
  });
  // 回车确认 / Esc 取消：绑在整个弹窗上，输入框和纯确认框都生效
  // （焦点在「取消」上时不抢，回车就走取消，和系统对话框一致）
  $('#modal').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal(null);
      return;
    }
    if (e.key !== 'Enter') return;
    if (e.target === $('#modalCancel')) return;
    e.preventDefault();
    $('#modalOk').click();
  });

  document.addEventListener('click', (e) => {
    const pop = $('#pop');
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.dot')) pop.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('#pop').hidden = true;
      $('#drawer').hidden = true;
      if (!$('#modal').hidden) closeModal(null);
    }
  });
}
