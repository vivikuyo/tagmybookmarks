import { colorFor } from '../lib/palette.js';
import { splitTagInput, normalizeTagOrNull } from '../lib/title.js';
import { quoteTag } from '../lib/query.js';

const $ = (s) => document.querySelector(s);
const ptitleInput = $('#ptitle');
const purlInput = $('#purl');
const tagInput = $('#tagInput');
const btnCollect = $('#btnCollect');
const toastEl = $('#toast');
const destPick = $('#destPick');
const destPickText = $('#destPickText');
const destPage = $('#destPage');
const mainView = $('#mainView');
const destBack = $('#destBack');
const destHead = $('#destHead');
const destSearch = $('#destSearch');
const destList = $('#destList');
const destNewBtn = $('#destNew');
const destNewRow = $('#destNewRow');
const destNewParentEl = $('#destNewParent');
const destNewName = $('#destNewName');
const destNewOk = $('#destNewOk');
const destNewCancel = $('#destNewCancel');
const previewEl = $('#tagPreview');
const tagMenuEl = $('#tagMenu');

const DEST_KEY = 'ui:dest';

let page = { url: '', title: '', collected: 0, tags: [], ids: [], places: [], activeId: '' };
let inboxFolderId = ''; // 收件箱 id：已收藏时「移动到」选到收件箱要用
let placesOpen = false;  // 多个收藏位置的折叠条是否摊开
let baseline = null;     // 打开弹窗时这一页的原样，用来「撤销修改」
let anchorId = '';       // 改过网址的那一条：已不属于本页，但还留在这儿继续编辑
let colors = {};
let foldersFlat = [];
let destId = '';        // 当前收藏位置：'' = TagSpace 收件箱
let destRows = [];      // 目录面板当前渲染出来的行（含收件箱）
let destIdx = -1;       // ↑↓ 高亮的下标
let destFailed = false; // 目录没取到：面板里给一行重试
let pageDirty = false; // 名称/网址被手动改过：刷新时不要拿后台的值盖掉
let allTagList = []; // 全库标签 + 条数（标签候选）
let menuIdx = -1;    // 候选里 ↑↓ 选中的下标

function toast(text, isErr = false) {
  toastEl.textContent = text;
  toastEl.className = 'toast' + (isErr ? ' err' : '');
  toastEl.hidden = false;
  setTimeout(() => (toastEl.hidden = true), 1800);
}

function send(msg) {
  return chrome.runtime.sendMessage(msg).then((r) => {
    if (!r) throw new Error('后台无响应');
    if (r.error) throw new Error(r.error);
    return r;
  });
}

/**
 * 这次要收藏的名字和网址：用输入框里的值（允许未收藏时手动改），
 * 空标题退回网址，空网址退回当前页原始地址。
 */
function collectTarget() {
  const url = (purlInput.value || '').trim() || page.url;
  const title = (ptitleInput.value || '').trim() || url;
  return { url, title };
}

function currentPlace() {
  return page.places.find((p) => p.id === page.activeId) || null;
}

function paintPageFields() {
  if (pageDirty) return;
  const p = page.collected ? currentPlace() : null;
  ptitleInput.value = p ? (p.title || p.url) : (page.title || page.url);
  purlInput.value = p ? p.url : page.url;
}

/** 收藏位置的路径只取末两级，太长会把这个小窗撑破 */
function placePathText(p) {
  const segs = p && p.path ? p.path.split(PATH_SEP).filter(Boolean) : [];
  return segs.length ? segs.slice(-2).join(' › ') : '（未分类）';
}

function selectPlace(id) {
  if (!page.places.some((p) => p.id === id)) return;
  page.activeId = id;
  pageDirty = false;
  paintPageFields();
  paintDestPick();
  renderPlaces();
}

/**
 * 收在几个目录本来不是常态，多收的那几处才值得提。
 * 只收了一处时整块不出现——上面「移动到」那一行已经写着它在哪个目录。
 */
function renderPlaces() {
  const box = $('#places');
  if (!box) return;
  const n = page.places.length;
  if (!page.collected || n < 2) {
    box.hidden = true;
    box.textContent = '';
    placesOpen = false;
    return;
  }
  box.hidden = false;
  box.textContent = '';
  const fold = document.createElement('button');
  fold.type = 'button';
  fold.className = 'places-fold';
  fold.title = '这个网址被收在好几个目录';
  const label = document.createElement('span');
  label.textContent = placesOpen
    ? `共 ${n} 处，收起`
    : `还收在另外 ${n - 1} 个目录，展开`;
  const arrow = document.createElement('span');
  arrow.className = 'places-arrow';
  arrow.textContent = placesOpen ? '▴' : '▾';
  fold.append(label, arrow);
  fold.addEventListener('click', () => {
    placesOpen = !placesOpen;
    renderPlaces();
  });
  box.append(fold);
  if (!placesOpen) return;
  page.places.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'place-row';
    if (p.id === page.activeId) row.dataset.active = '1';
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = 'place-pick';
    pick.title = p.path || '（未分类）';
    const mark = document.createElement('span');
    mark.className = 'place-mark';
    mark.textContent = p.id === page.activeId ? '●' : '○';
    const pathEl = document.createElement('span');
    pathEl.className = 'place-path';
    pathEl.textContent = placePathText(p);
    pick.append(mark, pathEl);
    pick.addEventListener('click', () => selectPlace(p.id));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'place-del';
    del.title = '把这一条移入回收站';
    del.textContent = '×';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      deletePlace(p.id);
    });
    row.append(pick, del);
    box.append(row);
  });
}

function takeBaseline() {
  baseline = {
    tags: [...page.tags],
    places: page.places.map((p) => ({
      id: p.id, parentId: p.parentId, path: p.path, title: p.title, url: p.url,
    })),
  };
}

/** 名称、网址、目录、标签，只要和打开时不一样就算改过 */
function hasEdits() {
  if (!baseline || !page.collected) return false;
  const cur = page.places;
  const base = baseline.places;
  if (cur.length !== base.length) return true;
  for (const b of base) {
    const p = cur.find((x) => x.id === b.id);
    if (!p) return true;
    if ((p.title || '') !== (b.title || '') || (p.url || '') !== (b.url || '') || (p.path || '') !== (b.path || '')) return true;
  }
  if (page.tags.length !== baseline.tags.length) return true;
  if (page.tags.some((t) => !baseline.tags.includes(t))) return true;
  return false;
}

function paintUndo() {
  const b = $('#btnUndo');
  if (!b) return;
  b.hidden = !hasEdits();
}

/**
 * 退回打开弹窗时的样子：网址先改回去（决定标签写哪一批），再改名称、挪回原目录，最后补回标签。
 * 每一步都幂等，没改过的条目原样不动。
 */
async function undoEdits() {
  if (!baseline || !page.collected) return;
  if (!hasEdits()) {
    toast('这次没改过什么');
    return;
  }
  let missing = 0;
  for (const b of baseline.places) {
    try {
      await send({ type: 'node:url', id: b.id, url: b.url });
    } catch {
      missing++; // 这条大概被删进回收站了，救不回来
      continue;
    }
    try { await send({ type: 'node:rename', id: b.id, title: b.title }); } catch {}
    try { await send({ type: 'bookmarks:move', ids: [b.id], parentId: b.parentId }); } catch {}
  }
  const sameTags = page.tags.length === baseline.tags.length && page.tags.every((t) => baseline.tags.includes(t));
  if (!sameTags) {
    const ids = baseline.places.map((b) => b.id);
    try {
      await send({ type: 'tags:clear', ids });
      if (baseline.tags.length) await send({ type: 'tags:add', ids, tags: baseline.tags });
    } catch {}
  }
  page.activeId = baseline.places.length ? baseline.places[0].id : '';
  pageDirty = false;
  anchorId = ''; // 网址改回去了，这条重新挂回本页
  await refresh();
  toast(missing ? `已还原，${missing} 条被删的要去回收站恢复` : '已经退回打开时的样子', !!missing);
}

async function deletePlace(id) {
  const n = page.places.length;
  const ask = n > 1
    ? '把这一条移入回收站？（标签在其他位置照样保留）'
    : '这是唯一的一条，删掉后这一页就变回未收藏了，继续？';
  if (!window.confirm(ask)) return;
  try {
    const r = await send({ type: 'delete', ids: [id] });
    if (r && r.needTrash) {
      toast('还没设置回收站，先到管理台设一下再删', true);
      return;
    }
    page.activeId = '';
    pageDirty = false;
    anchorId = '';
    await refresh();
    toast('已移入回收站，可在管理台恢复');
  } catch (e) {
    toast(e.message, true);
  }
}

async function savePageTitle() {
  const p = currentPlace();
  if (!p) return;
  const title = ptitleInput.value.trim();
  if (!title || title === p.title) {
    paintPageFields();
    return;
  }
  try {
    await send({ type: 'node:rename', id: p.id, title });
    pageDirty = false;
    await refresh();
    toast('名称已改');
  } catch (e) {
    toast(e.message, true);
    paintPageFields();
  }
}

async function savePageUrl() {
  const p = currentPlace();
  if (!p) return;
  const url = purlInput.value.trim();
  if (!url || url === p.url) {
    paintPageFields();
    return;
  }
  try {
    await send({ type: 'node:url', id: p.id, url });
    pageDirty = false;
    // 网址一改，这条就跟本页脱钩了。别把面板重置成「未收藏当前页」，
    // 改成钉在这一条上继续编辑，底栏给「回到本页」退出
    anchorId = p.id;
    page.activeId = p.id;
    await refresh();
    toast('网址已改，这条已指向新地址');
  } catch (e) {
    toast(e.message, true);
    paintPageFields();
  }
}

function tagsFromInput(value) {
  return splitTagInput(value)
    .map(normalizeTagOrNull)
    .filter(Boolean);
}

function renderTags() {
  const box = $('#tags');
  box.textContent = '';
  if (!page.tags.length) {
    // 未收藏时状态只在「收藏到」下面写一行，这里不再重复一句
    box.hidden = !page.collected;
    if (!page.collected) return;
    const tip = document.createElement('span');
    tip.className = 'empty-tip';
    tip.textContent = '还没有标签';
    box.append(tip);
    return;
  }
  box.hidden = false;
  for (const tag of page.tags) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.style.color = colorFor(tag, colors);
    const name = document.createElement('span');
    name.textContent = tag;
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '×';
    x.title = `摘掉 #${tag}`;
    x.addEventListener('click', async () => {
      try {
        await send({ type: 'tags:remove', ids: page.ids, tags: [tag] });
        await refresh();
        toast(`已摘掉 #${tag}`);
      } catch (e) {
        toast(e.message, true);
      }
    });
    chip.append(name, x);
    box.append(chip);
  }
}

// 输入即时预览：写错分隔符能马上发现，而不是提交后才看到结果
function renderPreview() {
  const tags = tagsFromInput(tagInput.value);
  previewEl.textContent = '';
  if (!tags.length) {
    previewEl.hidden = true;
    return;
  }
  previewEl.hidden = false;
  const label = document.createElement('span');
  label.className = 'sug-label';
  label.textContent = `将加入 ${tags.length} 个：`;
  previewEl.append(label);
  for (const t of tags) {
    const chip = document.createElement('span');
    chip.className = 'chip preview';
    chip.style.color = colorFor(t, colors);
    chip.textContent = t;
    previewEl.append(chip);
  }
}

const PATH_SEP = String.fromCharCode(31); // 与后台一致：内部目录路径分隔符

/** 收起态只留末两级面包屑：320px 宽放不下全路径，尾巴才是你要看的那级 */
function paintDestPick() {
  if (destFailed) {
    destPickText.textContent = '目录加载失败，点此重试';
    destPick.title = '目录加载失败，点此重试';
    return;
  }
  if (page.collected) {
    const p = currentPlace();
    const segs = p && p.path ? p.path.split(PATH_SEP).filter(Boolean) : [];
    destPickText.textContent = segs.length ? segs.slice(-2).join(' › ') : '（未分类）';
    destPick.title = segs.length ? `这条收在：${segs.join(' › ')}` : '点此把这条移到别的目录';
    return;
  }
  const f = destId ? foldersFlat.find((x) => x.id === destId) : null;
  const segs = f && f.path ? f.path.split(PATH_SEP).filter(Boolean) : [];
  destPickText.textContent = segs.length ? segs.slice(-2).join(' › ') : 'TagSpace 收件箱（默认）';
  destPick.title = segs.length ? `收藏到：${segs.join(' › ')}` : '收藏到 TagSpace 收件箱';
}

/** 命中词包成 <mark>，其余原样拼——不拼 innerHTML，目录名里带符号也不会出事 */
function markText(text, words) {
  const frag = document.createDocumentFragment();
  const head = String(text || '');
  if (!words.length || !head) {
    frag.append(head);
    return frag;
  }
  const lower = head.toLowerCase();
  const spans = [];
  for (const w of words) {
    let from = 0;
    while (from <= lower.length) {
      const at = lower.indexOf(w, from);
      if (at < 0) break;
      spans.push([at, at + w.length]);
      from = at + w.length;
    }
  }
  spans.sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]);
    else merged.push(sp.slice());
  }
  let pos = 0;
  for (const [st, ed] of merged) {
    if (st > pos) frag.append(head.slice(pos, st));
    const m = document.createElement('mark');
    m.textContent = head.slice(st, ed);
    frag.append(m);
    pos = ed;
  }
  if (pos < head.length) frag.append(head.slice(pos));
  return frag;
}

function showDestEmpty(text, retry) {
  const e = document.createElement(retry ? 'button' : 'div');
  e.className = 'dest-empty';
  e.textContent = text;
  if (retry) {
    e.type = 'button';
    e.addEventListener('click', () => loadFolders().then(() => {
      destIdx = 0;
      renderDestList();
    }).catch(() => {}));
  }
  destList.append(e);
}

function renderDestList() {
  const words = destSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inbox = { id: '', title: 'TagSpace 收件箱（默认）', path: '', depth: 0, total: 0, hay: 'tagspace 收件箱 默认' };
  destRows = [inbox, ...foldersFlat].filter((f) => words.every((w) => (f.hay || '').includes(w)));
  if (destIdx >= destRows.length) destIdx = destRows.length - 1;
  if (!destRows.length) destIdx = -1;

  destList.textContent = '';
  if (destFailed) {
    showDestEmpty('目录没取到', true);
    return;
  }
  if (!destRows.length) {
    showDestEmpty('没有匹配的目录');
    const kw = destSearch.value.trim();
    if (kw) {
      const p = destParentInfo();
      const mk = document.createElement('button');
      mk.type = 'button';
      mk.className = 'dest-empty dest-quicknew';
      mk.textContent = `＋ 在「${p.label}」下新建 “${kw}”`;
      mk.addEventListener('click', () => openNewDest(p.id, p.label, kw));
      destList.append(mk);
    }
    return;
  }
  destRows.forEach((f, i) => {
    const segs = f.path ? f.path.split(PATH_SEP).filter(Boolean) : [];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dest-item' + (f.id === destId ? ' sel' : '') + (i === destIdx ? ' on' : '');
    b.style.paddingLeft = `${6 + Math.min(f.depth || 0, 3) * 10}px`; // 缩进最多三级，全角空格缩进这套不用了
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', f.id === destId ? 'true' : 'false');

    const tick = document.createElement('span');
    tick.className = 'dest-tick';
    tick.textContent = f.id === destId ? '✓' : '';
    b.append(tick);

    if (segs.length > 1) {
      const par = document.createElement('span');
      par.className = 'dest-parent';
      par.append(markText(`${segs.slice(0, -1).slice(-2).join(' › ')} ›`, words));
      b.append(par);
    }
    const name = document.createElement('span');
    name.className = 'dest-name';
    name.append(markText((segs.length ? segs[segs.length - 1] : f.title) || '(无标题)', words));
    b.append(name);

    if (f.total > 0) {
      const c = document.createElement('span');
      c.className = 'dest-cnt';
      c.textContent = String(f.total);
      b.append(c);
    }
    if (f.id) {
      // 这一级下面再建一个：鼠标点这个「＋」，不用记快捷键
      const plus = document.createElement('span');
      plus.className = 'dest-plus';
      plus.textContent = '＋';
      plus.title = '在这个目录下新建子文件夹';
      plus.addEventListener('click', (e) => {
        e.stopPropagation();
        openNewDest(f.id, destRowLabel(f), '');
      });
      b.append(plus);
    }
    b.addEventListener('click', () => pickDest(f.id));
    destList.append(b);
  });
  const cur = destList.children[destIdx];
  if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
}

function openDest() {
  if (!destPage) return;
  closeNewDest();
  destSearch.value = '';
  destIdx = destFailed || !foldersFlat.length ? -1 : 0;
  renderDestList();
  mainView.hidden = true;   // 第二页：主视图整块藏起来，值都还在 DOM 里
  destPage.hidden = false;
  destSearch.focus();
  destSearch.select();
}

function closeDest() {
  if (!destPage || destPage.hidden) return;
  destPage.hidden = true;
  mainView.hidden = false;
}

async function pickDest(id) {
  // 已收藏：这次点目录是「移动这一条」，不改以后收藏的默认落点
  if (page.collected) {
    const p = currentPlace();
    closeDest();
    if (!p) return;
    try {
      const parentId = id || inboxFolderId;
      if (!parentId) {
        toast('收件箱还没准备好，稍等一下再试', true);
        return;
      }
      await send({ type: 'bookmarks:move', ids: [p.id], parentId });
      pageDirty = false;
      await refresh();
      toast('已经挪过去了');
    } catch (e) {
      toast(e.message, true);
    }
    return;
  }
  destId = id || '';
  chrome.storage.local.set({ [DEST_KEY]: destId }).catch(() => {});
  paintDestPick();
  closeDest();
  destPick.focus();
}

function moveDest(delta) {
  if (!destRows.length) return;
  destIdx = destIdx < 0 ? 0 : Math.min(destRows.length - 1, Math.max(0, destIdx + delta));
  renderDestList();
}

async function loadFolders() {
  let tree = [];
  // 后台 service worker 冷启动时首次消息可能失败：重试一次，避免目录面板空白
  for (let i = 0; i < 2; i++) {
    try {
      const r = await send({ type: 'folders:list' });
      tree = r.tree || [];
      if (r.inboxId) inboxFolderId = r.inboxId;
      destFailed = false;
      break;
    } catch (e) {
      if (i === 1) {
        destFailed = true;
        foldersFlat = [];
      }
    }
  }

  if (!destFailed) {
    foldersFlat = [];
    const walk = (nodes, depth) => {
      for (const n of nodes || []) {
        const segs = n.path ? n.path.split(PATH_SEP).filter(Boolean) : [];
        foldersFlat.push({
          id: n.id,
          title: n.title || '',
          path: n.path || '',
          depth,
          total: n.total,
          hay: `${segs.join(' / ')} ${n.title || ''}`.toLowerCase(), // 名字、整条路径都能搜到
        });
        walk(n.children, depth + 1);
      }
    };
    walk(tree, 0);
    try {
      const o = await chrome.storage.local.get(DEST_KEY);
      const saved = String((o && o[DEST_KEY]) || '');
      destId = saved && foldersFlat.some((f) => f.id === saved) ? saved : '';
    } catch {}
  }
  paintDestPick();
}

// ---------------------------------------------------------------- 新建目录
// 全程鼠标可达：搜索框旁「＋ 新建」建在选中目录下，行尾「＋」建这一级的子目录，
// 搜不到目录时列表里直接给一行「新建」。回车只是顺手的加速，不是唯一入口。

let destNewParentId = '';
let destNewBusy = false;

function destRowLabel(f) {
  const segs = f && f.path ? f.path.split(PATH_SEP).filter(Boolean) : [];
  return segs.length ? segs.slice(-2).join(' › ') : ((f && f.title) || 'TagSpace 收件箱（默认）');
}

function destParentInfo() {
  if (destId) {
    const f = foldersFlat.find((x) => x.id === destId);
    if (f) return { id: f.id, label: destRowLabel(f) };
  }
  return { id: '', label: 'TagSpace 收件箱（默认）' };
}

function openNewDest(parentId, parentLabel, preset) {
  if (!destNewRow) return;
  destNewParentId = parentId || '';
  destNewParentEl.textContent = `在「${parentLabel || 'TagSpace 收件箱（默认）'}」下新建：`;
  destNewName.value = preset || '';
  destNewRow.hidden = false;
  destNewName.focus();
  destNewName.select();
}

function closeNewDest() {
  if (!destNewRow || destNewRow.hidden) return;
  destNewRow.hidden = true;
  destNewName.value = '';
}

async function submitNewDest() {
  if (!destNewRow || destNewRow.hidden || destNewBusy) return;
  const name = destNewName.value.trim();
  if (!name) {
    destNewName.focus();
    toast('先写个文件夹名', true);
    return;
  }
  if (name.length > 80) {
    toast('文件夹名别超过 80 个字', true);
    return;
  }
  const parentId = destNewParentId || inboxFolderId;
  if (!parentId) {
    toast('收件箱还没准备好，稍等一下再试', true);
    return;
  }
  destNewBusy = true;
  try {
    const r = await send({ type: 'folder:create', parentId, title: name });
    closeNewDest();
    await loadFolders();
    await pickDest(r.id); // 建完直接选中它（已收藏时就是挪过去）
    toast(`已新建「${r.title || name}」`);
  } catch (e) {
    toast(e.message, true);
  } finally {
    destNewBusy = false;
  }
}

// ---------------------------------------------------------------- 标签候选
// 与侧边栏批量打标签同款：全库标签按输入框里最后一个词过滤；本页已有的、已经填进去的不重复出现

function menuNeedle() {
  const m = /([^\s,]+)$/.exec(tagInput.value || '');
  return m ? m[1].replace(/"/g, '').toLowerCase() : '';
}

function renderTagMenu() {
  try {
    paintTagMenu();
  } finally {
    fitTagMenu(); // 内容变了高度就变：每次重画后重新按剩余空间定高
  }
}

/**
 * 候选框能放多高：Chrome 工具栏弹窗最高 600px，减去候选框上方的页面信息、
 * 下方的预览/「收藏到」/底栏，剩下的都给候选框。放得下就整列展开，不出滚动条。
 */
function fitTagMenu() {
  if (!tagMenuEl || tagMenuEl.hidden) return;
  const POPUP_MAX = 600;
  let belowH = 0;
  for (let el = tagMenuEl.nextElementSibling; el; el = el.nextElementSibling) {
    if (el.id === 'toast' || el.hidden) continue; // toast 是浮层，不占高度
    belowH += el.getBoundingClientRect().height;
  }
  const top = tagMenuEl.getBoundingClientRect().top;
  const avail = POPUP_MAX - 6 - top - belowH - 8; // 8 = 候选框的下外边距
  tagMenuEl.style.maxHeight = `${Math.max(60, Math.floor(avail))}px`;
}

function paintTagMenu() {
  if (!tagMenuEl || tagMenuEl.hidden) return;
  const needle = menuNeedle();
  const skip = new Set([...page.tags, ...tagsFromInput(tagInput.value)].map((t) => t.toLowerCase()));
  const shown = allTagList.filter((t) => {
    const k = String(t.tag).toLowerCase();
    return !skip.has(k) && (!needle || k.includes(needle));
  });
  tagMenuEl.textContent = '';
  menuIdx = -1;
  if (!shown.length) {
    const p = document.createElement('div');
    p.className = 'tm-empty';
    p.textContent = needle ? '没有匹配的标签' : '还没有标签';
    tagMenuEl.append(p);
    return;
  }
  for (const t of shown) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tm-tag';
    b.style.color = colorFor(t.tag, colors);
    b.title = `${t.tag} · ${t.count} 条`;
    const name = document.createElement('span');
    name.textContent = t.tag;
    const c = document.createElement('span');
    c.className = 'c';
    c.textContent = t.count;
    b.append(name, c);
    b.addEventListener('mousedown', (e) => e.preventDefault()); // 别让输入框先失焦，否则候选跟着关
    b.addEventListener('click', () => insertMenuTag(t.tag));
    tagMenuEl.append(b);
  }
}

function openTagMenu() {
  if (!tagMenuEl) return;
  tagMenuEl.hidden = false;
  renderTagMenu();
}

function closeTagMenu() {
  if (!tagMenuEl) return;
  tagMenuEl.hidden = true;
  menuIdx = -1;
}

function menuRows() {
  return [...tagMenuEl.querySelectorAll('.tm-tag')];
}

function moveMenu(delta) {
  const rows = menuRows();
  if (!rows.length) return;
  menuIdx = (menuIdx + delta + rows.length) % rows.length;
  rows.forEach((r, i) => r.classList.toggle('active', i === menuIdx));
  rows[menuIdx].scrollIntoView({ block: 'nearest' });
}

/** 选中一个候选：替换正在输入的那个词，接在后面；框不关，可以连着选 */
function insertMenuTag(tag) {
  const cur = tagInput.value || '';
  const m = /([^\s,]*)$/.exec(cur);
  const head = m ? cur.slice(0, m.index) : cur;
  const sep = head && !/[\s,]$/.test(head) ? ' ' : '';
  tagInput.value = head + sep + quoteTag(tag) + ' ';
  renderPreview();
  tagInput.focus();
  renderTagMenu();
}

async function refresh() {
  // anchorId 有值时改成按这一条查：网址改掉了，它已经不在当前页的收藏里
  const info = await send({ type: 'page:info', url: page.url, title: page.title, id: anchorId || undefined });
  page.collected = info.collected;
  page.tags = info.tags;
  page.ids = info.ids || [];
  page.places = info.places || [];
  if (!page.places.some((p) => p.id === page.activeId)) {
    page.activeId = page.places.length ? page.places[0].id : '';
  }
  // 只有一处就说「已收藏」，别拿位置数占顶栏；多收了才把处数摆出来
  const collText = page.collected
    ? (anchorId ? '已改指向' : (page.places.length > 1 ? `已收藏（${page.places.length} 处）` : '已收藏'))
    : '未收藏';
  const collEl = $('#pcoll');
  collEl.textContent = collText;
  collEl.title = collText; // 顶栏放不下就省略号，悬停看全
  // 底栏始终有一个动作：没收藏是「收藏」，已收藏是「取消收藏」
  const foot = $('.foot');
  if (foot) foot.hidden = false;
  btnCollect.hidden = false;
  btnCollect.textContent = page.collected ? '取消收藏' : '收藏';
  btnCollect.classList.toggle('danger', page.collected > 0);
  const back = $('#btnBack');
  if (back) back.hidden = !anchorId;
  const destRow = $('#destRow');
  if (destRow) destRow.hidden = false;
  // 已收藏时这一行不是「收藏到」而是「移动到」，选了目录就把这条挪过去
  const cap = $('#destCap');
  if (cap) cap.textContent = page.collected ? '移动到' : '收藏到';
  // 已收藏也能改：名称/网址改的是下面选中的那一条
  ptitleInput.readOnly = false;
  purlInput.readOnly = false;
  if (!baseline && page.collected) takeBaseline();
  paintPageFields();
  paintDestPick();
  renderPlaces();
  renderTags();
  paintUndo();
  renderTagMenu(); // 本页标签变了，候选里的"已有标签"要跟着更新
}

async function addTags() {
  const tags = tagsFromInput(tagInput.value);
  if (!tags.length) {
    tagInput.focus();
    return;
  }
  try {
    if (!page.collected) {
      // 未收藏：按所选目录创建 + 打标签
      const parentId = destId || undefined;
      const target = collectTarget();
      const r = await send({
        type: 'bookmark:create',
        url: target.url,
        title: target.title,
        parentId,
        tags,
      });
      page.url = target.url;   // 之后的状态查询跟着改过的网址走
      page.title = target.title;
      pageDirty = false;
      tagInput.value = '';
      renderPreview();
      await refresh();
      toast(`已收藏到 ${r.place || '目录'}，加 ${tags.length} 个标签`);
      return;
    }
    const r = await send({ type: 'tags:add', ids: page.ids, tags });
    tagInput.value = '';
    renderPreview();
    await refresh();
    toast(`已加 ${tags.length} 个标签`);
  } catch (e) {
    toast(e.message, true);
  }
}

async function collectOnly() {
  // 已收藏时这颗按钮反过来用：把当前选中的这一条移进回收站
  if (page.collected) {
    const p = currentPlace();
    if (p) await deletePlace(p.id);
    return;
  }
  try {
    const target = collectTarget();
    const r = await send({
      type: 'bookmark:create',
      url: target.url,
      title: target.title,
      parentId: destId || undefined,
      tags: tagsFromInput(tagInput.value),
    });
    page.url = target.url;
    page.title = target.title;
    pageDirty = false;
    tagInput.value = '';
    renderPreview();
    await refresh();
    toast(`已收藏到 ${r.place || '目录'}`);
  } catch (e) {
    toast(e.message, true);
  }
}

async function boot() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  page.url = (tab && tab.url) || '';
  page.title = (tab && tab.title) || '';

  paintPageFields();

  try {
    const st = await send({ type: 'state' });
    colors = (st.config && st.config.colors) || {};
    allTagList = st.tags || [];
  } catch {}

  await loadFolders();
  await refresh();
  renderPreview();
}

const undoBtn = $('#btnUndo');
if (undoBtn) undoBtn.addEventListener('click', undoEdits);
const backBtn = $('#btnBack');
if (backBtn) backBtn.addEventListener('click', async () => {
  anchorId = '';
  page.activeId = '';
  await refresh();
});

ptitleInput.addEventListener('input', () => { pageDirty = true; });
purlInput.addEventListener('input', () => { pageDirty = true; });
// 已收藏时离开输入框就把改动写回那一条书签（未收藏时等按「收藏」一起提交）
ptitleInput.addEventListener('blur', () => { if (page.collected) savePageTitle(); });
purlInput.addEventListener('blur', () => { if (page.collected) savePageUrl(); });

btnCollect.addEventListener('click', collectOnly);

if (destPick) {
  destPick.addEventListener('click', openDest);
  if (destBack) destBack.addEventListener('click', closeDest);
  if (destHead) destHead.addEventListener('click', closeDest); // 顶部整条都能点着返回
  destPick.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      openDest();
    }
  });
  if (destNewBtn) {
    destNewBtn.addEventListener('click', () => {
      const p = destParentInfo();
      openNewDest(p.id, p.label, '');
    });
  }
  if (destNewOk) destNewOk.addEventListener('click', () => submitNewDest());
  if (destNewCancel) destNewCancel.addEventListener('click', closeNewDest);
  if (destNewName) {
    destNewName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitNewDest();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation(); // 只收这一行，不连面板一起关
        closeNewDest();
        destSearch.focus();
      }
    });
  }
  destSearch.addEventListener('input', () => {
    destIdx = 0;
    renderDestList();
  });
  destSearch.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      moveDest(e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const f = destRows[destIdx] || destRows[0];
      if (f) {
        pickDest(f.id);
      } else {
        const kw = destSearch.value.trim();
        if (kw) {
          const p = destParentInfo();
          openNewDest(p.id, p.label, kw);
        }
      }
      return;
    }
    if (e.key === 'Escape') {
      e.stopPropagation(); // 只收目录面板，不连弹窗一起关
      closeDest();
      destPick.focus();
    }
  });
//

}


tagInput.addEventListener('input', () => {
  renderPreview();
  renderTagMenu();
});

if (tagMenuEl) {
  tagInput.addEventListener('focus', openTagMenu);
  // 手动输入完标签后焦点还在框里，再点一下不会触发 focus，候选就打不开了。
  // 补 click 与 mouseenter 两条重开路径（侧栏 tagInput 也是这么处理的）。
  tagInput.addEventListener('click', () => {
    if (tagMenuEl.hidden) openTagMenu();
  });
  tagInput.addEventListener('mouseenter', () => {
    if (tagMenuEl.hidden && document.activeElement === tagInput) openTagMenu();
  });
  tagMenuEl.addEventListener('mousedown', (e) => e.preventDefault());
  tagInput.addEventListener('blur', () => setTimeout(() => {
    const a = document.activeElement;
    // 焦点落到按钮/下拉框时不在这里收：等 click 再收。候选是随内容排布的，
    // 按下和松开之间就收起会让下方控件上移，这一下就点空了
    if (a && (a.tagName === 'BUTTON' || a.tagName === 'SELECT' || a.tagName === 'INPUT')) return;
    closeTagMenu();
  }, 120));
  document.addEventListener('click', (e) => {
    if (tagMenuEl.hidden) return;
    const t = e.target;
    if (t === tagInput || (t.closest && t.closest('#tagMenu'))) return;
    closeTagMenu();
  });
}

tagInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (tagMenuEl && !tagMenuEl.hidden) {
      e.preventDefault();
      moveMenu(e.key === 'ArrowDown' ? 1 : -1);
    }
    return;
  }
  if (e.key === 'Escape' && tagMenuEl && !tagMenuEl.hidden) {
    e.stopPropagation(); // 先收候选，不关弹窗
    closeTagMenu();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    const rows = menuRows();
    if (rows.length && menuIdx >= 0) {
      insertMenuTag(rows[menuIdx].querySelector('span').textContent);
      return;
    }
    addTags();
  }
});

$('#btnSpace').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('space/space.html') });
  window.close();
});

$('#btnPanel').addEventListener('click', async () => {
  // 原生侧边栏必须在当前这个用户手势里直接调 open()。转给后台 SW 会丢手势，
  // Chrome 会抛 "may only be called in response to a user gesture" 而退化成小窗。
  if (chrome.sidePanel && chrome.sidePanel.open) {
    try {
      const win = await chrome.windows.getCurrent();
      await chrome.sidePanel.open({ windowId: win.id });
      window.close();
      return;
    } catch (e) {
      console.warn('[TagMyBookmarks] 本页直接开侧栏失败，交给后台兜底', e);
    }
  }
  try {
    // Vivaldi 等没有 sidePanel 宿主的浏览器走这里，后台改开独立小窗
    await send({ type: 'panel:open' });
  } catch (e) {
    toast(e.message || '打开面板失败', true);
    return;
  }
  window.close();
});

boot().catch((e) => toast(e.message, true));
