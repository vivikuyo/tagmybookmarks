// 单元测试：node tests/run.mjs
// 只测纯逻辑（title / index / query / config），不碰 chrome API。

import {
  parseTitle,
  buildTitle,
  normalizeTag,
  normalizeTags,
  tagKey,
  serializeConfig,
  parseConfig,
  setCI,
  lookupCI,
  splitTagInput,
} from '../lib/title.js';
import { buildIndex, canonicalUrl, globalTagCounts, sortDirTagsByTree, dirRelatedKeys, resolveDirEntries, pruneNestedPaths, collectFolderPaths, folderPathOf, PATH_SEP } from '../lib/index.js';
import {
  parse as parseQuery,
  evaluate,
  relatedTags,
  collectQueryTags,
  insertTag,
  removeTag,
} from '../lib/query.js';
import {
  categoryOf,
  configFileTitle,
  DEFAULT_PREFS,
  sanitizeConfFor,
  canonicalOrder,
  pickCanonical,
  mergeConfs,
  joinList,
  splitList,
} from '../lib/config.js';
import { colorFor, resolveColorValue, hashIndex } from '../lib/palette.js';
import { planReplaceTags, summarizePlan, validateTagTarget } from '../lib/ops.js';
import { scan as diagScan, planFix, issueMeta } from '../lib/diagnose.js';
import { existsSync, readFileSync } from 'node:fs';

let pass = 0;
const failures = [];

function eq(actual, expected, label) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) {
    pass++;
  } else {
    failures.push(`${label}\n  期望 ${b}\n  实际 ${a}`);
  }
}

function ok(cond, label) {
  if (cond) pass++;
  else failures.push(label);
}

function setEq(set, expected, label) {
  eq([...set].sort(), [...expected].sort(), label);
}

// ------------------------------------------------------------ 1. 标签校验

eq(normalizeTag('前端'), { ok: true, tag: '前端' }, 'T1 普通标签');
eq(normalizeTag('  设计   规范  '), { ok: true, tag: '设计 规范' }, 'T2 空白折叠');
eq(normalizeTag('C++').ok, true, 'T3 允许 +');
eq(normalizeTag('C#').ok, true, 'T4 允许 #');
eq(normalizeTag('').ok, false, 'T5 空名拒绝');
eq(normalizeTag('a[b').ok, false, 'T6 拒绝 [');
eq(normalizeTag('a]b').ok, false, 'T7 拒绝 ]');
eq(normalizeTag('a;b').ok, false, 'T8 拒绝 ;');
eq(normalizeTag('a=b').ok, false, 'T9 拒绝 =');
eq(normalizeTag('a,b').ok, false, 'T10 拒绝 ,');
eq(tagKey('JS'), 'js', 'T11 小写折叠');
eq(normalizeTags(['b', 'B', 'a']), ['a', 'b'], 'T12 大小写去重保留首次写法');
eq(normalizeTags(['Z', 'a', '中']), ['Z', 'a', '中'], 'T13 码点序（大写在小写前）');

// ------------------------------------------------------------ 2. 标题往返

eq(parseTitle('普通标题'), { text: '普通标题', tags: [], conf: null }, 'P1 无标签');
eq(
  parseTitle('普通标题 [#a][#b]'),
  { text: '普通标题', tags: ['a', 'b'], conf: null },
  'P2 标签组'
);
eq(
  parseTitle('标题 [#a] [**c:a=3]'),
  { text: '标题', tags: ['a'], conf: { v: 1, colors: { a: '3' }, aliases: {}, flags: {}, extras: {}, errors: [] } },
  'P3 标签 + 配置'
);
eq(parseTitle('[#a]').text, '', 'P4 空干净标题');
eq(parseTitle('a [#x] 中间还有字').tags, [], 'P5 标签不在末尾就不算标签');
eq(parseTitle('a [**c:x=1] 尾巴').conf, null, 'P6 配置不在末尾就不算配置');

eq(buildTitle('标题', ['b', 'a'], null), '标题 [#a][#b]', 'B1 排序');
eq(buildTitle('', ['a'], null), '[#a]', 'B2 空标题');
eq(buildTitle('标题', [], null), '标题', 'B3 无标签返回干净标题');
eq(buildTitle('标题', ['a'], { v: 1, colors: { a: '3' }, aliases: {}, flags: {}, extras: {} }), '标题 [#a] [**v:1;c:a=3]', 'B4 带配置');

// 往返不变量
const cases = [
  ['标题', ['a'], null],
  ['带空格的 标题', ['设计 规范', 'C++'], null],
  ['', [], null],
  ['只有标签', ['x'], { v: 1, colors: {}, aliases: {}, flags: {}, extras: { bmSort: 'title' } }],
  ['条目', ['p'], { v: 1, colors: {}, aliases: {}, flags: { p: 1 }, extras: {} }],
  ['多标签', ['a', 'b', 'c'], { v: 1, colors: { a: '3', b: '#4285f4' }, aliases: { x: 'a' }, flags: {}, extras: {} }],
];
for (const [text, tags, conf] of cases) {
  const built = buildTitle(text, tags, conf);
  const back = parseTitle(built);
  eq(
    { text: back.text, tags: back.tags },
    { text: text.trim(), tags: normalizeTags(tags) },
    `往返 ${JSON.stringify(text)}`
  );
  // 二次拼接必须完全一致（幂等）
  eq(buildTitle(back.text, back.tags, back.conf), built, `幂等 ${JSON.stringify(text)}`);
}

// 配置序列化顺序稳定
const c1 = { v: 1, colors: { b: '2', a: '1' }, aliases: {}, flags: {}, extras: {} };
const c2 = { v: 1, colors: { a: '1', b: '2' }, aliases: {}, flags: {}, extras: {} };
eq(serializeConfig(c1), serializeConfig(c2), 'S1 颜色按键排序，与插入顺序无关');
eq(serializeConfig({ v: 1, colors: {}, aliases: {}, flags: {}, extras: {} }), '', 'S2 只有版本号返回空');
eq(serializeConfig({ v: 1, colors: {}, aliases: {}, flags: {}, extras: { bmSort: 'title' } }), 'v:1;bmSort:title', 'S3 偏好');

eq(parseConfig('v:1;c:a=3,b=#fff').colors, { a: '3', b: '#fff' }, 'S4 解析多色');
eq(parseConfig('a:x=y').aliases, { x: 'y' }, 'S5 解析别名');
eq(parseConfig('p:1').flags.p, 1, 'S6 条目级标记');
eq(parseConfig('坏数据').errors.length, 1, 'S7 无冒号报错');

const dict = {};
setCI(dict, 'JS', '1');
setCI(dict, 'js', '2');
eq(dict, { JS: '2' }, 'S8 大小写不敏感覆盖');
eq(lookupCI(dict, 'js'), '2', 'S9 大小写不敏感读');
setCI(dict, 'js', null);
eq(dict, {}, 'S10 删键');

// ------------------------------------------------------------ 3. URL 归一化

eq(canonicalUrl('https://Example.com/A/'), 'example.com/A', 'U1 去尾斜杠 + host 小写');
eq(canonicalUrl('https://example.com'), 'example.com', 'U2 根路径');
eq(canonicalUrl('http://example.com/'), 'example.com', 'U3 http 与 https 同键');
eq(canonicalUrl('https://example.com:443/x'), 'example.com/x', 'U4 去默认端口');
eq(canonicalUrl('https://example.com:8443/x'), 'example.com:8443/x', 'U5 保留非默认端口');
eq(canonicalUrl('https://example.com/x#frag'), 'example.com/x', 'U6 去 fragment');
eq(canonicalUrl('https://example.com/x?a=1'), 'example.com/x?a=1', 'U7 保留 query');

// ------------------------------------------------------------ 4. 索引

const tree = [
  {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        title: '书签栏',
        children: [
          { id: '10', parentId: '1', title: 'Vue 官方文档 [#前端][#Vue]', url: 'https://vuejs.org/' },
          { id: '11', parentId: '1', title: 'React 文档 [#前端][#React]', url: 'https://react.dev/' },
          { id: '12', parentId: '1', title: '设计系统 [#设计][#前端]', url: 'https://design.example.com/' },
          { id: '13', parentId: '1', title: '没标签的页面', url: 'https://plain.example.com/' },
          {
            id: '14',
            parentId: '1',
            title: '重复收藏 [#Vue]',
            url: 'http://vuejs.org',
          },
        ],
      },
      {
        id: '2',
        title: '其他书签',
        children: [
          { id: '20', parentId: '2', title: 'TagSpace 配置·颜色 [**c:Vue=3]', url: 'chrome-extension://abc/space/space.html#cfg=colors' },
        ],
      },
    ],
  },
];

const idx = buildIndex(tree, { excludeIds: new Set(['20']) });

eq(idx.counts.nodes, 5, 'I1 计入的节点数');
eq(idx.counts.excluded, 1, 'I2 配置文件被排除');
eq(idx.allKeys.size, 4, 'I3 去重后的 URL 数（vuejs.org 两个位置）');
eq(idx.keyToNodes.get('vuejs.org').length, 2, 'I4 同一 URL 两个位置');
eq(idx.keyToTags.get('vuejs.org'), ['Vue', '前端'], 'I5 标签并集');
eq(idx.untaggedKeys.size, 1, 'I6 未打标签集合');
eq([...idx.untaggedKeys][0], 'plain.example.com', 'I7 未打标签的键');
eq(idx.tagToKeys.get('vue').size, 1, 'I8 标签到键（去重后仍 1）');
eq(idx.nodeById.get('10').text, 'Vue 官方文档', 'I9 干净标题');
eq(idx.nodeById.get('10').path, '书签栏', 'I10 目录路径');
eq(
  globalTagCounts(idx).map((t) => t.tag),
  ['前端', '设计', 'React', 'Vue'],
  'I11 标签按字母序（中文拼音在前、英文 A–Z 在后），次数只做平手裁决'
);

// ------------------------------------------------------------ 5. 查询

function run(expr) {
  const { ast, errors } = parseQuery(expr);
  const keys = evaluate(ast, idx, {});
  return { keys, ast, errors };
}

setEq(run('前端').keys, ['vuejs.org', 'react.dev', 'design.example.com'], 'Q1 单标签');
setEq(run('前端, Vue').keys, ['vuejs.org'], 'Q2 交集');
setEq(run('Vue + React').keys, ['vuejs.org', 'react.dev'], 'Q3 并集');
setEq(run('前端 - Vue').keys, ['react.dev', 'design.example.com'], 'Q4 差集');
setEq(run('前端 Vue').keys, ['vuejs.org'], 'Q5 隐式 AND');
setEq(run('(Vue + React), 前端').keys, ['vuejs.org', 'react.dev'], 'Q6 分组');
setEq(run('?vue').keys, ['vuejs.org'], 'Q7 全文检索（干净标题 + URL）');
setEq(run('!Vue').keys, ['react.dev', 'design.example.com', 'plain.example.com'], 'Q8 补集包含未打标签');
setEq(run('必不存在').keys, [], 'Q9 无结果');
setEq(
  run('').keys,
  ['vuejs.org', 'react.dev', 'design.example.com', 'plain.example.com'],
  'Q10 空表达式求值为全部（由背景层决定是否只显示已标签）'
);
ok(run('前端, , Vue').errors.length >= 1, 'Q11 错位逗号有提示');
setEq(run('前端, , Vue').keys, ['vuejs.org'], 'Q12 容错后仍求值（多余逗号当隐式 AND）');
setEq(run('未打标签').keys, ['plain.example.com'], 'Q13 虚拟标签');
setEq(run('(?vue)').keys, ['vuejs.org'], 'Q14 括号里的检索');
ok(run('(前端').errors.some((e) => e.reason === 'missing-paren'), 'Q15 未闭合括号提示');

// 相关标签：排除查询内标签
const rel = relatedTags(idx, run('前端').keys, { exclude: collectQueryTags(run('前端').ast) });
eq(rel.map((r) => r.tag).sort(), ['React', 'Vue', '设计'], 'Q16 相关标签排除查询标签');
eq(
  relatedTags(idx, run('前端, Vue').keys).map((r) => r.tag),
  ['前端', 'Vue'],
  'Q17 相关标签按结果集统计（不排除时包含查询标签本身；字母序：中文拼音块在前）'
);
eq(relatedTags(idx, new Set()).length, 0, 'Q18 空结果无相关标签');

// 表达式拼装
eq(insertTag('', 'a', 'and'), 'a', 'E1 空表达式加标签');
eq(insertTag('a', 'b', 'and'), 'a, b', 'E2 AND');
eq(insertTag('a', 'b', 'or'), 'a + b', 'E3 OR');
eq(insertTag('a', 'b', 'not'), 'a - b', 'E4 NOT');
eq(insertTag('', 'C++', 'and'), 'C\\+\\+', 'E5 转义');
eq(insertTag('a, b', 'a', 'and'), 'b', 'E6 已存在则移除');
eq(removeTag('a, b, c', 'b'), 'a, c', 'E7 中间移除');
eq(removeTag('b', 'b'), '', 'E8 唯一项移除');

// ------------------------------------------------------------ 6. 配置识别

eq(
  categoryOf({ url: 'chrome-extension://abc/space/space.html#cfg=colors', title: '随便改的名字' }),
  'colors',
  'C1 靠 URL 识别，改标题不影响'
);
eq(categoryOf({ url: 'chrome-extension://abc/space/space.html#cfg=prefs' }), 'prefs', 'C2 偏好');
eq(
  categoryOf({ url: 'https://x.test/y', title: 'TagSpace 配置·别名' }),
  'aliases',
  'C3 标题兜底'
);
eq(categoryOf({ url: 'https://x.test/y', title: '普通书签' }), null, 'C4 普通书签不算配置');
eq(categoryOf({ url: undefined, title: 'TagSpace 配置·颜色' }), null, 'C5 文件夹不算配置');
eq(configFileTitle('colors', 'v:1;c:a=3'), 'TagSpace 配置·颜色 [**v:1;c:a=3]', 'C6 拼配置标题');
eq(configFileTitle('colors', ''), 'TagSpace 配置·颜色', 'C7 空配置无后缀');
eq(sanitizeConfFor('aliases', { colors: { a: '1' }, aliases: { x: 'a' }, extras: {} }).colors, {}, 'C8 别名文件不透传颜色');
eq(sanitizeConfFor('prefs', { extras: { bmSort: 'url' } }).extras, { bmSort: 'url' }, 'C9 偏好只留 extras');
ok(DEFAULT_PREFS.bmSort === 'title', 'C10 默认偏好存在');

// ------------------------------------------------------------ 7. 颜色

eq(resolveColorValue('3'), '#c9a227', 'K1 调色板序号');
eq(resolveColorValue('#4285f4'), '#4285f4', 'K2 hex');
eq(resolveColorValue('#abc'), '#aabbcc', 'K3 三位 hex 展开');
eq(resolveColorValue('99'), null, 'K4 越界序号');
eq(colorFor('前端', { 前端: '3' }), '#c9a227', 'K5 配置优先');
ok(/^#[0-9a-f]{6}$/.test(colorFor('随便什么', {})), 'K6 未设色走哈希');
ok(hashIndex('前端') >= 0 && hashIndex('前端') < 12, 'K7 哈希范围');

// ------------------------------------------------------------ 8. 重复配置文件

const dupA = { id: '300', title: 'TagSpace 配置·颜色 [**v:1;c:前端=3]', url: 'chrome-extension://x/space/space.html#cfg=colors', dateAdded: 1000 };
const dupB = { id: '301', title: 'TagSpace 配置·颜色 [**v:1;c:前端=5,Chrome=#ff0000]', url: 'chrome-extension://x/space/space.html#cfg=colors', dateAdded: 2000 };
const dupC = { id: '302', title: 'TagSpace 配置·颜色 [**v:1;c:设计=7]', url: 'chrome-extension://x/space/space.html#cfg=colors', dateAdded: 1000 };

eq(canonicalOrder([dupB, dupA])[0].id, '300', 'R1 老文件优先');
eq(canonicalOrder([dupA, dupC]).map((n) => n.id), ['300', '302'], 'R2 同 dateAdded 按 id 排');
eq(pickCanonical([dupB, dupA]).id, '300', 'R3 挑出规范文件');
eq(pickCanonical([]), null, 'R4 空集合');
eq(canonicalOrder([dupA, dupB]).map((n) => n.id), canonicalOrder([dupB, dupA]).map((n) => n.id), 'R5 顺序与入参无关（跨设备一致）');

const m1 = mergeConfs('colors', [parseConfig('v:1;c:前端=3'), parseConfig('v:1;c:前端=5,Chrome=#ff0000')]);
eq(m1.conf.colors, { 前端: '3', Chrome: '#ff0000' }, 'R6 冲突以规范文件为准，其余并集填充');
eq(m1.conflicts, [{ key: '前端', kept: '3', dropped: '5' }], 'R7 冲突被记录');
eq(m1.filled, 1, 'R8 填充计数');

const m2 = mergeConfs('colors', [parseConfig('v:1;c:设计=7'), parseConfig('v:1;c:设计=7')]);
eq(m2.conflicts.length, 0, 'R9 同值不算冲突');

const m3 = mergeConfs('aliases', [parseConfig('v:1'), parseConfig('v:1;a:前端开发=前端;c:前端=3')]);
eq(m3.conf.aliases, { 前端开发: '前端' }, 'R10 别名文件不混入 c:');
eq(m3.conf.colors, {}, 'R11 别名合并后颜色为空');

const m4 = mergeConfs('prefs', [parseConfig('v:1;bmSort:title;view:cloud'), parseConfig('v:1;bmSort:url;click:new')]);
eq(m4.conf.extras, { bmSort: 'title', view: 'cloud', click: 'new' }, 'R12 偏好冲突保留规范值，其余补齐');
eq(m4.conf.v, 1, 'R13 版本号');

const m5 = mergeConfs('prefs', [parseConfig('v:1;p:1'), parseConfig('v:2;r:1')]);
eq(m5.conf.v, 2, 'R14 版本取最大');
eq(m5.conf.flags, { p: 1, r: 1 }, 'R15 布尔标记取或');

eq(mergeConfs('colors', []).sources, 0, 'R16 空输入不炸');

// ------------------------------------------------------------ 9. 批量计划

const p1 = planReplaceTags(idx, ['前端'], '前端开发');
eq(p1.keys, 3, 'T1 三个标签集合用到「前端」');
eq(p1.writes.length, 4, 'T2 四个位置要改写（vuejs 两处）');
eq(p1.writes[0].before, 'Vue 官方文档 [#前端][#Vue]', 'T3 旧标题');
eq(p1.writes[0].after, 'Vue 官方文档 [#Vue][#前端开发]', 'T4 新标题按码点序重排');
eq(p1.to, '前端开发', 'T5 目标标签');
eq(p1.mergedIntoExisting, 0, 'T6 目标原本不存在');

const p2 = planReplaceTags(idx, ['设计'], '');
eq(p2.writes.length, 1, 'T7 删除标签只改受影响的集合');
eq(p2.writes[0].after, '设计系统 [#前端]', 'T8 剩下别的标签');

const p3 = planReplaceTags(idx, ['Vue'], '前端');
eq(p3.mergedIntoExisting, 1, 'T9 目标已存在时算合并');
eq(p3.writes.length, 2, 'T10 两个位置都写');
eq(p3.writes[0].after, 'Vue 官方文档 [#前端]', 'T11 去重后只剩一个');

const p4 = planReplaceTags(idx, ['vue'], 'Vue2');
eq(p4.writes.length, 2, 'T12 源标签大小写不敏感');

const p5 = planReplaceTags(idx, ['前端'], '前端');
eq(p5.writes.length, 0, 'T13 改成同名不产生写');
eq(p5.unchangedKeys, 3, 'T14 三个集合被跳过');

const p5b = planReplaceTags(idx, ['vue'], 'VUE');
eq(p5b.writes.length, 2, 'T14b 只改大小写仍要改写标题');
eq(p5b.unchangedKeys, 0, 'T14c 大小写变化不算无变化');
ok(p5b.writes[0].after.includes('[#VUE]'), 'T14d 新写法写进标题');

const p6 = planReplaceTags(idx, ['不存在的标签'], 'X');
eq(p6.writes.length, 0, 'T15 没有匹配的标签');
eq(p6.keys, 0, 'T16 影响集合为 0');

const s1 = summarizePlan(p1);
eq(s1.nodes, 4, 'T17 预演节点数');
eq(s1.ms, 32, 'T18 预估耗时（8ms/条）');
eq(s1.samples.length, 4, 'T19 样例条数');

ok(validateTagTarget('').ok === false, 'T20 空名字不合法');
ok(validateTagTarget('a;b').ok === false, 'T21 含分号不合法');
ok(validateTagTarget('a[b').ok === false, 'T22 含方括号不合法');
eq(validateTagTarget('  前端开发  ').tag, '前端开发', 'T23 去空格后合法');
ok(validateTagTarget('C++').ok, 'T24 允许加号');

// ------------------------------------------------------------ 9.7 名单编码
// 文件夹名里的 , ; % 不能把配置串拆坏
eq(splitList(joinList(['回收站', 'A,B;C', '100%'])).join('|'), '回收站|A,B;C|100%', 'T65 名单往返保留 , ; %');
eq(joinList(['A,B;C']), 'A%2CB%3BC', 'T66 编码把分隔符换成 %2C / %3B');

// ------------------------------------------------------------ 9.8 目录闭包
// 单选：同枝全部；先选一级再选下级：只留跟每个已选项都同枝的目录
const sibTree = [{ id: '0', title: '', children: [
  { id: '1', title: '书签栏', children: [
    { id: '11', title: 'A', children: [
      { id: '111', title: 'B', children: [{ id: '1111', title: 'b', url: 'https://b.test/' }] },
      { id: '112', title: 'C', children: [{ id: '1121', title: 'c', url: 'https://c.test/' }] },
    ] },
    { id: '12', title: 'D', children: [{ id: '121', title: 'd', url: 'https://d.test/' }] },
  ] },
  { id: '2', title: '其他书签', children: [] },
] }];
const sibIdx = buildIndex(sibTree);
const relA = dirRelatedKeys(sibIdx, [tagKey('A')]);
ok(relA.has(tagKey('B')) && relA.has(tagKey('C')), 'T73 单选 A：B 与 C 都算同枝');
ok(!relA.has(tagKey('D')), 'T74 单选 A：另一枝的 D 不在闭包内');

const relAB = dirRelatedKeys(sibIdx, [tagKey('A'), tagKey('B')]);
ok(relAB.has(tagKey('A')) && relAB.has(tagKey('B')), 'T75 A+B：两级本身都留着');
ok(!relAB.has(tagKey('C')), 'T76 A+B：与 B 无关的兄弟分支 C 消失');
ok(!relAB.has(tagKey('D')), 'T77 A+B：跨枝的 D 也不在');

// 同名子目录不能把两条枝"缝"成同枝：目录关系必须在路径图上算
const twinTree = [{ id: '0', title: '', children: [
  { id: '1', title: '书签栏', children: [
    { id: '11', title: '设计', children: [
      { id: '111', title: 'blog', children: [{ id: '1111', title: 'b1', url: 'https://b1.test/' }] },
      { id: '112', title: 'Animate', children: [{ id: '1121', title: 'a1', url: 'https://a1.test/' }] },
    ] },
    { id: '12', title: '技巧', children: [
      { id: '121', title: '网络技巧', children: [
        { id: '1211', title: 'blog', children: [{ id: '12111', title: 'b2', url: 'https://b2.test/' }] },
        { id: '1212', title: 'Animate', children: [{ id: '12121', title: 'a2', url: 'https://a2.test/' }] },
      ] },
    ] },
  ] },
  { id: '2', title: '其他书签', children: [] },
] }];
const twinIdx = buildIndex(twinTree);
const twinRel = dirRelatedKeys(twinIdx, [tagKey('设计'), tagKey('网络技巧')]);
eq([...twinRel].sort().join('|'), [tagKey('设计'), tagKey('网络技巧')].sort().join('|'),
   'T81 两条枝各有同名 blog/Animate，也不会被算成同枝');
ok(!dirRelatedKeys(twinIdx, [tagKey('设计')]).has(tagKey('网络技巧')),
   'T82 单选 设计 时 网络技巧 不在相关集里');

// ------------------------------------------------------------ 10. 健康检查

const dirty = [
  {
    id: '0',
    children: [
      {
        id: '1',
        title: '书签栏',
        children: [
          { id: '30', title: '顺序错 [#前端][#Vue]', url: 'https://a.example/' },
          { id: '31', title: '重复标签 [#JS][#js]', url: 'https://b.example/' },
          { id: '32', title: '括号漏了 [#前后端', url: 'https://c.example/' },
          { id: '33', title: '中间夹标签 [#游离] 后面还有字', url: 'https://d.example/' },
          { id: '34', title: '配置不在末尾 [#末][**v:1] 尾巴', url: 'https://e.example/' },
          { id: '35', title: '同网址位置一 [#甲]', url: 'https://same.example/' },
          { id: '36', title: '同网址位置二 [#乙]', url: 'https://same.example/' },
          { id: '37', title: '干净 [#Alpha][#Beta]', url: 'https://clean.example/' },
        ],
      },
      {
        id: '2',
        title: '其他书签',
        children: [
          { id: '40', title: 'TagSpace 配置·颜色 [**c:JS=0;c:不存在=5;c:坏=zzz]', url: 'chrome-extension://abc/space/space.html#cfg=colors' },
        ],
      },
    ],
  },
];

const didx = buildIndex(dirty, { excludeIds: new Set(['40']) });
const issues = diagScan(didx, {
  config: { colors: { JS: '0', 不存在: '5', 坏: 'zzz' }, aliases: {} },
  configFiles: {},
  duplicates: [],
  configErrors: [],
});
const kindsOf = new Set(issues.map((i) => i.kind));

ok(kindsOf.has('tag-order'), 'T25 查出标签顺序不合规');
ok(kindsOf.has('tag-duplicate'), 'T26 查出同标签重复');
ok(kindsOf.has('tag-unclosed'), 'T27 查出括号不闭合');
ok(kindsOf.has('tag-stray'), 'T28 查出标签混在正文里');
ok(kindsOf.has('conf-not-last'), 'T29 查出配置组不在末尾');
ok(kindsOf.has('multi'), 'T30 查出同网址多位置不一致');
ok(kindsOf.has('color-invalid'), 'T31 查出非法颜色值');
ok(kindsOf.has('color-orphan'), 'T32 查出颜色指向不存在的标签');
ok(kindsOf.has('cfg-missing'), 'T33 查出配置文件缺失');

const cleanHit = issues.find((i) => i.kind === 'tag-order');
eq(cleanHit.count, 1, 'T34 只有 #30 顺序不合规（单标签无从谈顺序）');
ok(cleanHit.samples.length <= 5, 'T35 样例最多 5 条');
eq(issueMeta('tag-order').fixable, true, 'T36 顺序可自动修');
eq(issueMeta('tag-unclosed').fixable, false, 'T37 括号不闭合只报告');

const fixOrder = planFix(didx, ['tag-order']);
eq(fixOrder.writes.length, 1, 'T38 顺序问题只改那一条');
eq(fixOrder.writes[0].after, '顺序错 [#Vue][#前端]', 'T39 改成码点序');

const fixDup = planFix(didx, ['tag-duplicate']);
eq(fixDup.writes[0].after, '重复标签 [#JS]', 'T40 重复的只留一个');

const fixMulti = planFix(didx, ['multi']);
eq(fixMulti.writes.length, 2, 'T41 两个位置都写');
ok(fixMulti.writes.every((w) => w.after.includes('[#甲]') && w.after.includes('[#乙]')), 'T42 按并集统一');

const fixColor = planFix(didx, ['color-invalid', 'color-orphan'], { config: { colors: { JS: '0', 不存在: '5', 坏: 'zzz' } } });
eq(Object.keys(fixColor.colors).join(','), 'JS', 'T43 只留下合法且有用的颜色');

// 干净数据不该报问题
const clean = [
  { id: '0', children: [{ id: '1', title: '书签栏', children: [{ id: '50', title: '正常 [#Alpha][#Beta]', url: 'https://ok.example/' }] }] },
];
const cidx = buildIndex(clean);
const cissues = diagScan(cidx, { config: { colors: {}, aliases: {} }, configFiles: {
    colors: { id: '9', title: 'x [**v:1]' },
    prefs: { id: '8', title: 'x [**v:1]' },
    aliases: { id: '7', title: 'x [**v:1]' },
  }, duplicates: [], configErrors: [] });
eq(cissues.length, 0, 'T44 干净数据零误报');

// ------------------------------------------------------------ 10.4 @ 前缀拼查询

eq(insertTag('', '前端', 'and', '@'), '@前端', 'T50 空表达式直接得到 @标签');
eq(insertTag('react', '前端', 'and', '@'), 'react, @前端', 'T51 追加保持 AND');
eq(insertTag('react, @前端', '前端', 'and', '@'), 'react', 'T52 再次点击同目录标签即取消');
eq(insertTag('', '前端', 'not', '@'), '!@前端', 'T53 非模式带前缀');

// 目录闭包：同一枝（祖先/后代/自身），跨枝不相关
const hierTree = [{ id: '0', title: '', children: [{ id: '1', title: '书签栏', children: [
  { id: '20', title: '工具', children: [
    { id: '21', title: '前端', children: [
      { id: '22', title: 'Vue', children: [
        { id: '23', title: '文档', children: [
          { id: '24', title: 'Vue 文档', url: 'https://x.test/', parentId: '23' },
        ] },
      ] },
    ] },
  ] },
  { id: '30', title: '设计', children: [
    { id: '31', title: '配色', children: [
      { id: '32', title: '色板', url: 'https://y.test/', parentId: '31' },
    ] },
  ] },
] }] }];
const hierIdx = buildIndex(hierTree);
ok(hierIdx.dirEdges.get(tagKey('前端')).has(tagKey('工具')), 'T54 父子边：前端 的父是 工具');
const relFront = dirRelatedKeys(hierIdx, [tagKey('前端')]);
eq([...relFront].sort().join('|'),
   [tagKey('工具'), tagKey('前端'), tagKey('Vue'), tagKey('文档')].sort().join('|'),
   'T55 选中前端：上下级全在闭合内');
ok(!relFront.has(tagKey('设计')) && !relFront.has(tagKey('配色')), 'T56 跨枝的 设计/配色 被排除');

// 硬排除：整棵子树不入索引
const skipIdx = buildIndex(hierTree, { skipDirs: ['书签栏/工具'] });
eq(skipIdx.counts.dirTags, 2, 'T57 排除 工具 后只剩另一枝的两个目录名');
ok(![...skipIdx.dirTagToKeys.keys()].includes(tagKey('前端')), 'T58 被排除枝的目录名不在索引里');
eq(skipIdx.allKeys.size, 1, 'T59 被排除枝里的书签也不进索引');

// 同名文件夹：按路径排除「回收站/前端」不能误伤「书签栏/前端」
const dupTree = [{ id: '0', title: '', children: [
  { id: '1', title: '书签栏', children: [
    { id: '11', title: '前端', children: [
      { id: '111', title: 'keep', url: 'https://keep.test/' },
    ] },
  ] },
  { id: '9', title: '回收站', children: [
    { id: '91', title: '前端', children: [
      { id: '911', title: 'drop', url: 'https://drop.test/' },
    ] },
  ] },
] }];
const dupIdx = buildIndex(dupTree, { skipDirs: ['回收站/前端'] });
eq(dupIdx.allKeys.size, 1, 'T67 只排除同名的那一个：书签栏/前端 仍在索引');
// 老数据只有名字时，按名字解析成路径（行为与旧版等价）
const nameIdx = buildIndex(dupTree, { skipDirs: ['前端'] });
eq(nameIdx.allKeys.size, 0, 'T68 只有名字时按名字解析（两处同名一起排除）');
eq(resolveDirEntries(['前端'], [['书签栏', '前端'].join(PATH_SEP), ['回收站', '前端'].join(PATH_SEP)]).length, 2, 'T69 名字解析出全部同名路径');

// 老数据的级联后代条目：祖先已排除，后代条目应被清掉
eq(pruneNestedPaths([['回收站'].join(PATH_SEP), ['回收站', 't'].join(PATH_SEP), ['回收站', '已保存', '子'].join(PATH_SEP), ['书签栏', '工具'].join(PATH_SEP)]).join('|'),
  [['回收站'].join(PATH_SEP), ['书签栏', '工具'].join(PATH_SEP)].join('|'), 'T70 冗余后代条目被剪掉，只剩顶级目录');

// 老数据：级联后代同名条目只落在已排除目录内部，不能波及外面同名目录
const P = (...segs) => segs.join(PATH_SEP);
const legacyPaths = [P('回收站'), P('回收站', 't'), P('回收站', '前端'), P('书签栏', '前端'), P('书签栏', '工具')];
const legacyResolved = resolveDirEntries(['回收站', 't', '前端', '工具'], legacyPaths);
eq(legacyResolved.join('|'), [P('回收站'), P('回收站', 't'), P('回收站', '前端'), P('书签栏', '工具')].join('|'), 'T71 同名后代条目只解析到已排除目录内部');
eq(pruneNestedPaths(legacyResolved).join('|'), [P('回收站'), P('书签栏', '工具')].join('|'), 'T72 剪枝后书签栏/前端 不受牵连');

// 树根上的内容文件夹（如书签管理扩展建的「回收站」）不能当成根丢掉
const trashTree = [{ id: '0', title: '', children: [
  { id: '1', title: '书签栏', children: [] },
  { id: '2', title: '其他书签', children: [] },
  { id: '9', title: '回收站', children: [
    { id: '91', title: '已保存的标签页 (2026-10-03, 11:34:53)', children: [
      { id: '92', title: '页面A', url: 'https://trash.test/', parentId: '91' },
    ] },
  ] },
] }];
const trashIdx = buildIndex(trashTree);
ok(trashIdx.dirTagToKeys.has(tagKey('回收站')), 'T60 直接挂在树根的回收站也是目录标签');
ok(trashIdx.dirTagToKeys.has(tagKey('已保存的标签页 (2026-10-03, 11:34:53)')), 'T61 它的子文件夹同样成为目录标签');
ok(trashIdx.dirEdges.get(tagKey('已保存的标签页 (2026-10-03, 11:34:53)')).has(tagKey('回收站')), 'T62 父子边正确');
ok(!trashIdx.dirTagToKeys.has(tagKey('书签栏')) && !trashIdx.dirTagToKeys.has(tagKey('其他书签')), 'T63 真正的根仍然不成为目录标签');
eq(trashIdx.counts.deepFolders, 2, 'T64 内容文件夹计数不含三个结构层');

// ------------------------------------------------------------ 10.5 目录标签诊断计数

const diagTree = [{
  id: '0', title: '', children: [
    { id: '1', title: '书签栏', children: [
      { id: '10', title: '前端', children: [
        { id: '11', title: 'Vue 文档', url: 'https://vuejs.org/', parentId: '10' },
      ] },
      { id: '12', title: '空文件夹', children: [] },
      { id: '13', title: '不在目录的资料', url: 'https://a.test/', parentId: '1' },
    ] },
    { id: '2', title: '其他书签', children: [] },
  ],
}];
const diagIdx = buildIndex(diagTree);
eq(diagIdx.counts.dirTags, 1, 'T47 只有含书签的文件夹成为目录标签');
eq(diagIdx.counts.deepFolders, 2, 'T48 深层文件夹计数含空文件夹、不含两个根');
ok(diagIdx.keyToDirTags.size === 1, 'T49 根上直挂的书签不带目录标签');

// ------------------------------------------------------------ 11. 样式兜底

// 组件自带 display:flex 会盖掉 [hidden]，没有这条兜底，抽屉/弹窗会常显且关不掉
for (const f of ['space/space.css', 'sidepanel/panel.css', 'popup/popup.css']) {
  const css = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css), `T45 ${f} 有 [hidden] 兜底`);
}

// T46：拼接损伤守卫——脚本批量改文件时若把标识符和 $( 粘在一起（如 `x$('#btnSpace')`），
// 语法仍合法但会在运行时把整段逻辑吞掉，node --check 抓不出来，只能靠源码扫描
for (const f of ['space/space.js', 'space/tags.js', 'space/overview.js', 'sidepanel/panel.js', 'popup/popup.js']) {
  const js = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const bad = js.match(/[A-Za-z0-9_]\$\(\s*['"]#/g) || [];
  eq(bad.length, 0, `T46 ${f} 无标识符粘连 $( 的拼接损伤`);
}

// T46a：侧边栏不能依赖原生 confirm——内嵌视图里它不弹窗、直接返回 false
{
  const js = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(!/\bconfirm\s*\(/.test(js), 'T46a 侧边栏不使用原生 confirm');
  ok(/armOrConfirm/.test(js), 'T46b 删除/清空改成就地二次确认');
}

// T46h：弹窗回车必须绑在整个弹窗上——纯确认框（输入框隐藏）也要能回车执行
{
  const js = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  ok(/\$\('#modal'\)\.addEventListener\('keydown'/.test(js), 'T46h 弹窗回车绑在弹窗容器上');
  ok(/else setTimeout\(\(\) => \$\('#modalOk'\)\.focus\(\)/.test(js), 'T46i 纯确认框聚焦确定按钮');
}

// T46j：伪装按钮的着色辅助函数必须在模块作用域
// 曾把它们插进 bindPrivacy() 里，renderPrivacy 调用时直接 ReferenceError，
// 整块「入口：三个伪装按钮」只剩标题、三个输入行全消失
{
  const js = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  for (const fn of ['paintFakeSwatch', 'fakeRowValues', 'buildFakes', 'openFakePalette']) {
    ok(new RegExp('\nfunction ' + fn + '\\(').test(js),
      `T46k ${fn} 在模块作用域（缩进进函数里会让渲染整块报错）`);
  }
  ok(/row\.append\(idx, name, count, sw\);/.test(js), 'T46l 入口行渲染时带上色块，且渲染路径能拿到 paintFakeSwatch');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(/dirsChanged \|\| Array\.isArray\(msg\.fakes\) \|\| msg\.idleMinutes != null/.test(bg),
    'T46m 改入口三槽（名字/计数/颜色/退出时长）后通知侧栏重载，否则要重开侧栏才生效');

  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const spaceHtml = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const adm = js;

  // 空闲退出不能只排一个长 setTimeout：Chrome 会把不可见页面的定时器合并到分钟级，
  // 长定时器会被推迟到远超设定值（用户实测「到点没退出」）
  ok(!/setTimeout\(\(\) => exitPrivateView/.test(pn),
    'T46n 空闲退出不是一个长 setTimeout');
  ok(/setInterval\(/.test(pn) && /privIdleExpired\(/.test(pn),
    'T46o 空闲退出用短周期轮询比墙上时间，节流下最多晚一个 tick');
  ok(/function touchPrivIdle\(/.test(pn) && /date\.addEventListener|document\.addEventListener\('pointermove'/.test(pn),
    'T46p 有操作只更新时间戳（移动鼠标也算），不重建定时器');
  ok(/visibilitychange/.test(pn),
    'T46q 页面切回可见时补一次判断（隐藏期间定时器可能被挂起）');

  // 管理台：退出时长单独一个区块，单独保存
  ok(/id="privIdleSave"/.test(spaceHtml) && /priv-idle-block/.test(spaceHtml),
    'T46r 退出时长在管理台单独成块，有自己的保存按钮');
  ok(/\$\('#privIdleSave'\)/.test(adm) && /savePrivacy\(\{ idleMinutes: min \}\)/.test(adm),
    'T46s 保存时长只提交 idleMinutes，不连带重写三个入口名');

  // 后台标题后的版本号必须从 manifest 读：写死在页面里，发版就会忘
  ok(/<h1>TagMyBookmarks<span id="appVer"/.test(spaceHtml),
    'T46t 后台标题后留了版本号槽');
  const spaceJs = readFileSync(new URL('../space/space.js', import.meta.url), 'utf8');
  ok(/chrome\.runtime\.getManifest\(\)/.test(spaceJs) && /paintVersion\(\);/.test(spaceJs),
    'T46u 版本号取自 manifest，发版只改 manifest.json');
  ok(!/\d+\.\d+\.\d+/.test(spaceHtml.replace(/<[^>]+>/g, ' ')),
    'T46v 后台页面里不写死版本号');
}

// T46w：弹窗里手动输入标签后，焦点仍在框上，再点一下也要能弹出候选
// 只绑 focus 的写法会漏：focus 不会二次触发，表现为「点了没反应」
{
  const pu = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  ok(/tagInput\.addEventListener\('click',\s*\(\)\s*=>\s*\{\s*if \(tagMenuEl\.hidden\) openTagMenu\(\);/.test(pu),
    'T46w 弹窗标签框点击可重开候选（焦点还在框上时 focus 不触发）');
  ok(/tagInput\.addEventListener\('mouseenter',\s*\(\)\s*=>\s*\{\s*if \(tagMenuEl\.hidden && document\.activeElement === tagInput\)/.test(pu),
    'T46x 弹窗标签框鼠标移回也能重开候选');
}

// T46y：收藏到的目录面板要能纯鼠标新建目录（不许只留快捷键入口）
{
  const html = readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  const pu = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  ok(/id="destNew"[^>]*>＋ 新建</.test(html), 'T46y 目录面板有常驻的「＋ 新建」按钮');
  ok(/id="destNewRow"/.test(html) && /id="destNewOk"[^>]*>创建</.test(html) && /id="destNewCancel"[^>]*>取消</.test(html),
    'T46z 新建时有输入框和「创建 / 取消」两个按钮，不靠回车');
  ok(/class(?:Name)? = 'dest-plus'|className = 'dest-plus'/.test(pu) && /openNewDest\(f\.id, destRowLabel\(f\)/.test(pu),
    'T46aa 每行右侧的「＋」能直接建这一级的子目录');
  ok(/dest-quicknew/.test(pu) && /在「\$\{p\.label\}」下新建/.test(pu),
    'T46ab 搜不到目录时列表里给一行「新建」，点了把关键词带进输入框');
  ok(/destNewOk\) destNewOk\.addEventListener\('click', \(\) => submitNewDest\(\)\)/.test(pu),
    'T46ac 点「创建」提交，不需要记快捷键');
}

// T46c：行密度三档（侧边栏），标签不做截断
{
  const html = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(/id="densityBtn"/.test(html), 'T46c 侧边栏有密度按钮');
  ok(/\['normal', 'compact', 'ultra'\]/.test(js), 'T46d 密度三档');
  ok(/'panel\.density'/.test(js), 'T46e 密度只存本机');
  ok(/data-density="ultra"/.test(css), 'T46f 极简档有样式');
  ok(!/LEARN|\+N|maxTags/.test(js), 'T46g 标签不截断');
  ok(/li\.addEventListener\('click'/.test(js), 'T46h 整行可点勾选');
  ok(/closest\('input, button, \.chip, \.badge'\)/.test(js), 'T46i 交互区不抢点击');
  ok(/width: fit-content; max-width: 100%/.test(css), 'T46j 标题按钮只包文字（右侧留白可勾选）');
}

// T83：回收站机制（后台）——删除进回收站、二次删除彻底删、索引排除、move 型撤销
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(bg.includes("type === 'trash:setup'"), 'T83a trash:setup 消息');
  ok(bg.includes("type === 'trash:list'"), 'T83b trash:list 消息');
  ok(bg.includes("type === 'trash:restore'"), 'T83c trash:restore 消息');
  ok(bg.includes("type === 'trash:purge'"), 'T83d trash:purge 消息');
  ok(bg.includes('needTrash'), 'T83e 未设回收站时删除返回 needTrash');
  ok(bg.includes('removeTree'), 'T83f 彻底删除用 removeTree');
  ok(/trashPath.*skipDirs|skipDirs.*trashPath/s.test(bg) || bg.includes("skip = trashPath && !exPaths.includes(trashPath)"), 'T83g rebuild 把回收站路径注入排除');
  ok(bg.includes('pushUndo(label, entries, op)'), 'T83h pushUndo 带 op');
  ok(/entry\.op === 'move'/.test(bg), 'T83i applyUndo 按 move 分发');
  ok(/`删除 \${undoEntries\.length} 条 → 回收站`/.test(bg), 'T83j 删除标签文案');
  // 管理页
  ok(sp.includes('id="bmTrash"') && sp.includes('id="trashPanel"'), 'T84a 管理页有回收站入口与面板');
  ok(sp.includes('id="bmUndoBox"') && sp.includes('id="bmUndoList"'), 'T84b 管理页有最近操作面板');
  ok(bm.includes("query: st.query"), 'T84c 书签页请求带查询');
  ok(bm.includes('纯查询框'), 'T84d 搜索框=纯查询（输入即查询，全文走 ?词）');
  ok(/UNDO_SHOW = 5/.test(bm) && /UNDO_MAX = 10/.test(bm), 'T84e 最近操作 5 条 + 更多 10 条');
  ok(bm.includes("closest('input, button, a, .chip, .x, .bm-badge, .bm-sug')"), 'T84f 管理页整行空白可勾选');
  // 侧边栏
  ok(pn.includes('askTrashSetup'), 'T85a 侧边栏首次删除询问回收站');
  ok(pn.includes('needTrash'), 'T85b 侧边栏处理 needTrash');
  ok(pn.includes('已移入回收站'), 'T85c 侧边栏删除提示改为回收站');
  // bookmarks:page 查询
  ok(bg.includes('queryKeySet'), 'T86 bookmarks:page/ids 查询交集');
}

// T87：书签页标签云 / 按目录显示 / 回收站显式设置
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  ok(bg.includes("type === 'trash:status'"), 'T87a trash:status 消息');
  ok(bg.includes('TRASH_CANDIDATE_NAMES'), 'T87b 候选回收站名列表');
  ok(bg.includes('detectTrashCandidates'), 'T87c 候选目录探测');
  ok(/resolveTrash\(false\).*skipIds|skipIds.add\(trashNow.id\)/s.test(bg), 'T87d 目录下拉排除回收站');
  ok(bg.includes("msg.sort === 'tree'"), 'T87e bookmarks:page 树序');
  ok(sp.includes('id="bmCloud"') && sp.includes('id="bmCloudBtn"'), 'T87f 书签页标签云');
  ok(sp.includes('id="bmSort"') && sp.includes('data-s="tree"'), 'T87g 按标题/按目录切换');
  ok(sp.includes('id="trashCandidates"') && sp.includes('id="trashNoDetect"'), 'T87h 候选与"识别不到"提示');
  ok(sp.includes('id="trashRelocate"'), 'T87i 更换位置入口');
  ok(bm.includes('toggleCloudToken'), 'T87j 云 chip 点击切换查询词');
  ok(bm.includes('renderFolderRow'), 'T87k 目录树文件夹行渲染');
  ok(bm.includes('renderTrashSetup'), 'T87l 设置界面渲染');
  ok(/bookmarks:page'\)[^}]*rebuildPending/s.test(bg) || /if \(rebuildPending\) await rebuild\(\); \/\/ 刚增删的书签/s.test(bg), 'T87m bookmarks:page 索引过期先重建');
}

// T88：目录树折叠 / 标签云收窄与着色
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(!sp.includes('bmFolderBtn') && !sp.includes('bmFolderPop'), 'T88a 「所有目录」筛选下拉已移除（用目录 chip + 组头下钻）');
  ok(!sp.includes('bmMoveToBtn') && !sp.includes('bmMoveToPop'), 'T88b 移到目录按钮+浮层已移除（剪贴板粘贴替代）');
  ok(!sp.includes('<select id="bmFolder"') && !sp.includes('<select id="bmMoveTo"'), 'T88c 原生下拉已移除（不可折叠）');
  ok(bm.includes('const paneState = { L: newPane(), R: newPane() }'), 'T88d 每栏独立折叠/选中状态（双窗）');
  ok(bm.includes("'bm.dirOpen'"), 'T88e 折叠状态存本机');
  ok(!bm.includes('function openTreePop') && !bm.includes('function renderTreeInto'), 'T88f 浮层树渲染已随移到目录移除');
  ok(bm.includes('function renderTreeMode'), 'T88g 树模式整棵树渲染');
  ok(bm.includes('function loadDirRows'), 'T88g1 展开目录懒加载直属书签');
  ok(bm.includes('hiddenRows'), 'T88h 折叠数进摘要');
  ok(!bm.includes('moveTarget'), 'T88i 移动目标状态已删（粘贴承担移动）');
  ok(bm.includes('st.related') && bm.includes('st.relatedDirs'), 'T88j 云收窄数据接入');
  ok(bm.includes('colorFor(name, colors)'), 'T88k 云 chip 用 colorFor 着色');
  ok(css.includes('.bm-cloud-chip.on') && css.includes('background: currentColor'), 'T88l 选中态反白与侧边栏同款');
  ok(!css.includes('.bm-pop') && css.includes('.bm-group-arrow'), 'T88m 浮层样式已删、组头箭头样式保留');
  ok(/bookmarks:page[\s\S]{0,6000}relatedTags\(index, matchedKeys\)/.test(bg), 'T88n bookmarks:page 返回 related');
  ok(bg.includes('翻页时云不能跟着变'), 'T88o related 按全部命中集算');
}

// T89：管理页搜索框纯查询化 + 组头下钻
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(sp.includes('?全文'), 'T89a placeholder 明示全文搜走 ?');
  ok(bm.includes('currentNeedle'), 'T89b 打字即时过滤云');
  ok(bm.includes('activeQueryNames'), 'T89c 裸名/#/@ 归一化高亮与摘除');
  ok(bm.includes("e.key !== 'Escape'"), 'T89d Esc 逐词回退');
  ok(bm.includes('160'), 'T89e 输入防抖');
  ok(bm.includes('function renderCrumb'), 'T89f 下钻面包屑');
  ok(sp.includes('id="bmCrumb"'), 'T89g 面包屑容器');
  ok(bm.includes("点击只看这个目录"), 'T89h 组头名字=下钻');
  ok(css.includes('.bm-crumb-seg'), 'T89i 面包屑样式');
}

// T90：按目录=真目录树（方案 B）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bm.includes('DIR_FETCH_LIMIT'), 'T90a 直属书签一次出全（500 截断有提示）');
  ok(bm.includes('curPane().visible'), 'T90b 全选可见=活动窗格当前渲染的书签');
  ok(bm.includes("tree ? '全选可见' : '全选本页'"), 'T90c 按钮文案按模式切换');
  ok(bm.includes('subtree: st.sort'), 'T90d 全选全部在树模式按子树');
  ok(bm.includes('invalidateTree'), 'T90e 条件变化作废懒加载缓存');
  ok(bm.includes('findFolderNode'), 'T90f 下钻定位子树');
  ok(bm.includes("p.textContent = '载入中…'"), 'T90g 懒加载占位提示');
  ok(bm.includes('仅显示前'), 'T90h 超限截断明示');
  ok(bg.includes('msg.subtree'), 'T90i bookmarks:ids 支持子树范围');
  ok(bg.includes('folderScope.has(String(n.parentId))'), 'T90j 子树按父目录集合过滤');
}

// T91：树行序与叶子文件夹可展开
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes('walk(n.children, true, depth + 1); // 文件夹靠前'), 'T91a 子文件夹先于直属书签');
  ok(bm.includes('node.count > 0'), 'T91b 叶子文件夹（无子但有书签）也可展开');
}

// T92：树模式查询自动展开
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bg.includes('matchPaths'), 'T92a bookmarks:page 返回全部命中目录路径');
  ok(bm.includes('function updateAutoOpen'), 'T92b 自动展开集合计算');
  ok(bm.includes('autoCollapsed'), 'T92c 手动收起优先于自动展开');
  ok(/return pane\.dirOpen\.has\(id\) \|\| pane\.autoOpen\.has\(id\)/.test(bm), 'T92d dirIsOpen 融合自动展开（按窗格）');
}

// T93：操作带书签搜索框 + 返回上级 + 切换按钮搬家
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  ok(sp.includes('id="bmTextSearch"'), 'T93a 操作带书签搜索框');
  ok(sp.indexOf('bmAllPage') < sp.indexOf('bmTextSearch'), 'T93b 全选组在搜索框左侧');
  ok(sp.includes('平铺书签'), 'T93c 按标题已改名平铺书签');
  ok(!sp.includes('按标题'), 'T93d 旧「按标题」文案已移除');
  ok(sp.indexOf('id="bmSort"') > sp.indexOf('id="bmBulk"'), 'T93e 排序切换已搬进操作带');
  ok(!sp.includes('bmUpBtn'), 'T93f 返回上级按钮已删（面包屑是唯一回退入口）');
  ok(!bm.includes('bmUpBtn'), 'T93g 返回上级逻辑已删');
  ok(bm.includes('function renderCrumb') && bm.includes("pane.folderId = targetPath ? pathToId.get(targetPath)"), 'T93h 面包屑承担回退（双窗按栏跳转）');
  ok(bm.includes("st.text = e.target.value.trim()"), 'T93i 书签搜索写 st.text');
  ok(!/st\.query = e\.target\.value\.trim\(\);\s*\n\s*st\.text = ''/.test(bm), 'T93j 标签查询框不清书签搜索词');
  ok(bm.includes('text: st.text'), 'T93k 懒加载带书签搜索词');
}

// T94：剪贴板管理（新建文件夹/复制/剪切/粘贴）+ 文件夹复选框 + 紧凑 + 箭头
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bg.includes("type === 'folder:create'"), 'T94a 后台支持新建文件夹');
  ok(bg.includes("type === 'bookmarks:paste'"), 'T94b 后台支持剪贴板粘贴');
  ok(bg.includes('pushUndo(`剪切粘贴'), 'T94c 剪切粘贴进撤销栈');
  ok(bg.includes('copyTree'), 'T94d 文件夹整棵复制（标题带走=标签保留）');
  ok(sp.includes('bmNewFolder') && sp.includes('bmCopy') && sp.includes('bmCut') && sp.includes('bmPaste'), 'T94e 四个剪贴板按钮');
  ok(!sp.includes('bmMoveTo') && !sp.includes('id="bmMove"'), 'T94f 移到目录/移动按钮已删');
  ok(bm.includes('function splitSelection'), 'T94g 选中拆书签/文件夹');
  ok(bm.includes('clip = { mode'), 'T94h 剪贴板状态');
  ok(bm.includes("sel.has(node.id) ? ' on' : ''"), 'T94i 文件夹行复选框选中态（按窗格选中集）');
  ok(bm.includes("cb.addEventListener('change', () => setSelected(node.id"), 'T94j 文件夹复选框可点');
  ok(css.includes('.bm-folder-row.on'), 'T94k 文件夹行选中高亮');
  ok(/\.bm-group-arrow\s*{[^}]*font-size:\s*14px/.test(css), 'T94l 箭头加大到 14px');
  ok(/\.bm-head, \.bm-row {[^}]*padding: 4px/.test(css), 'T94m 行距紧凑 4px');
  ok(/\.bm-url {[^}]*line-height:\s*1\.3/.test(css), 'T94n 行高收紧');
}

// T95：面包屑进表头 / 剪贴板组分隔符 / 当前层级橙色
{
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  const head = sp.slice(sp.indexOf('class="bm-head"'), sp.indexOf('id="bmRows"'));
  ok(head.includes('id="bmCrumb"') && !head.includes('bmUpBtn'), 'T95a 面包屑内嵌表头（返回上级已删）');
  ok(!/<div id="bmCrumb"/.test(sp), 'T95b 顶部独立面包屑行已移除');
  const seps = [...sp.matchAll(/bulk-sep/g)].map((m) => m.index);
  // 操作带新分区：视图切换 | 打标签与目录操作 | 选择与剪贴板，两处分隔符夹住中间组
  const iClear = sp.indexOf('id="bmClearSel"');
  const iText = sp.indexOf('id="bmTextSearch"');
  const iNewFolder = sp.indexOf('id="bmNewFolder"');
  const iCopy = sp.indexOf('id="bmCopy"');
  const sepBetween = (a, b) => seps.some((i) => i > a && i < b);
  ok(sepBetween(iClear, iText), 'T95c 全选组与搜索框之间的分隔符');
  ok(sepBetween(iNewFolder, iCopy), 'T95c2 剪贴板组左侧分隔符（新建文件夹之后）');
  ok(bm.includes('const isCur = dirIsOpen(pane, node.id)'), 'T95d 橙色=展开状态（手动+自动都算，按窗格）');
  ok(css.includes('.bm-folder-row.cur') && css.includes('#f59e0b'), 'T95e 展开行橙色样式');
  ok(css.includes('.bm-crumb-head'), 'T95f 表头内嵌面包屑样式');
}

// T96：操作带设计语言统一 + 删除按钮支持文件夹
{
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(/\.bulk \.btn, \.bulk \.input, \.bulk select, \.bulk \.seg { height: 28px; border-radius: 8px; }/.test(css), 'T96a 操作带控件同高同圆角');
  ok(/\.bulk \.input, \.bulk select\.input { font-size: 12\.5px/.test(css), 'T96b 输入框同字号');
  ok(!sp.includes('>删除书签<'), 'T96c 删除书签已改名「删除」');
  ok(sp.includes('title="删除选中的书签/文件夹（移入回收站，可还原）"'), 'T96d 删除按钮提示含文件夹');
  ok(bm.includes('个文件夹`'), 'T96e 确认文案按书签/文件夹分别计数');
}

// T97：树模式 refresh 重拉目录树（删除/剪切/新建后立即生效）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(/async function refresh\(\) \{[\s\S]*?await loadFolders\(\)/.test(bm), 'T97a refresh 时重拉 folders:list');
  ok(bm.includes('!idToPath.get(p.folderId)'), 'T97b 下钻目录被删后自动退回全部目录（逐栏守卫）');
  ok(/invalidateTree\(\);[\s\S]{0,120}dirtyTree\(\);/.test(bm), 'T97c refresh 时打脏树行缓存（删除书签立即消失）');
}

// T98：侧边栏云高自适应（=内容高度，刚好展示到最底下一行）
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pj.includes('function applyCloudMode'), 'T98a 云高自适应函数');
  ok(pj.includes("el.style.height = 'auto'") && pj.includes('60vh'), 'T98b 高度=内容、上限 60vh');
  ok(pj.includes('applyCloudMode();'), 'T98c render 同步');
  ok(!ph.includes('splitter') && !pc.includes('.splitter') && !pj.includes('LAYOUT_KEY'), 'T98d 拖动分隔线机制已退役');
  ok(!pj.includes('applyCloudHeights'), 'T98e 旧的固定高度函数已移除');
}

// T99：目录云按树结构序（DFS 位次，同名取最早）
{
  // twinTree：设计(book, Animate) —— DFS 位次 设计=0, blog=1, Animate=2
  const twinIdx = buildIndex(twinTree, {});
  eq(
    [twinIdx.dirOrder.get(tagKey('设计')), twinIdx.dirOrder.get(tagKey('blog')), twinIdx.dirOrder.get(tagKey('animate'))].join(','),
    '0,1,2',
    'T99a dirOrder 记录 DFS 位次'
  );
  const list = [
    { key: 'animate', tag: 'Animate', count: 1 },
    { key: 'blog', tag: 'blog', count: 1 },
    { key: '设计', tag: '设计', count: 1 },
  ];
  eq(
    sortDirTagsByTree(twinIdx, list).map((t) => t.tag),
    ['设计', 'blog', 'Animate'],
    'T99b 目录云按树结构序（父目录在前，子目录紧随其后）'
  );
  // 同名跨枝：取最早出现的位次，位置稳定
  const sameTree = [{ id: '0', title: '', children: [
    { id: '1', title: '书签栏', children: [
      { id: 'x1', title: '工具', children: [{ id: 'x11', title: 'a', url: 'https://a.test/' }] },
      { id: 'x2', title: '杂', children: [{ id: 'x21', title: 'b', url: 'https://b.test/' }] },
    ] },
    { id: '2', title: '其他书签', children: [
      { id: 'y1', title: '工具', children: [{ id: 'y11', title: 'c', url: 'https://c.test/' }] },
    ] },
  ] }];
  const sameIdx = buildIndex(sameTree, {});
  eq(sameIdx.dirOrder.get(tagKey('工具')), 0, 'T99c 同名目录取最早 DFS 位次');
  ok(/sortDirTagsByTree\(idx, out\)/.test(readFileSync(new URL('../background.js', import.meta.url), 'utf8')), 'T99d 后台三处目录云排序统一走 lib');
}

// T100：侧边栏清除体验与图标统一
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  ok(/\.clear {[^}]*width: 26px/.test(pc), 'T100a 清除 × 点击区加大到 26px');
  ok(pj.includes("el.addEventListener('dblclick'"), 'T100b 双击云区空白清空输入');
  ok(pj.includes("e.target.closest('.tag, button, input, a, label, .mini')"), 'T100c chip/按钮上双击不误触');
  ok(ph.includes('id="btnRebuild" class="icon" title="重建索引"><svg'), 'T100d 重建按钮换 SVG 图标（与齿轮同规格）');
  ok(pc.includes('.icon svg { display: block; }'), 'T100e 图标 flex 居中');
}

// T101：侧边栏操作带重构 + 目录栏收起
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  ok(!ph.includes('id="selAll"'), 'T101a 列表头全选按钮已删');
  ok(ph.includes('id="bulkAll"'), 'T101b 全选=操作带勾选框');
  ok(pj.includes('all.indeterminate'), 'T101c 半选三态');
  ok(!ph.includes('<div class="pane-head">\n      <span class="pane-title" id="count"'), 'T101d 列表头两行并一行');
  ok(ph.includes('id="densityBtn"') && ph.indexOf('id="densityBtn"') < ph.indexOf('id="tagInput"'), 'T101e 紧凑按钮在标签输入框左侧');
  ok(/\.bulk {[^}]*border-bottom: 1px solid/.test(pc), 'T101g 操作带上下分割线');
  ok(!/\.bulk {[^}]*border-radius/.test(pc) && !/\.bulk {[^}]*background: var\(--bg-soft\)/.test(pc), 'T101h 操作带无外框无底色');
  ok(pj.includes("document.querySelectorAll('.bulk [data-act], .bulk-float [data-act]')"), 'T101i 动作按钮（含浮条）无选中时置灰');
  ok(/\.dir-pane\.off \.[\s\S]{0,80}display: none/.test(pc), 'T101j 目录关闭时整栏收起');
  ok(!pj.includes('目录标签已关闭'), 'T101k 已关闭提示文案删除');
  ok(pj.includes('splitTagInput(input)') && pj.includes('normalizeTagOrNull'), 'T101l 打标签切分规则与书签管理页一致');
  ok(ph.includes("placeholder='标签：空格 or , 分隔'"), 'T101m 占位文案写明空格/逗号分隔（一行放不下长句，双引号用法在输入框旁边的提示里）');
  ok(ph.includes('id="tagClear"'), 'T101n 打标签输入带 × 清除');
}

// T102：全选框原生尺寸 + 勾选框/已选计数在总条数左侧
{
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  ok(pc.includes('.bulk input[type="text"] {'), 'T102a 文本框样式不再命中勾选框');
  ok(ph.indexOf('id="count"') < ph.indexOf('id="bulkAll"'), 'T102b 条数移到顶栏：顶栏在操作带之前，操作带里只剩全选');
  ok(!/\.bulk input {/.test(pc.replace('.bulk input[type="text"] {', '.bulk-x {')), 'T102c 旧的 .bulk input 通配样式已收窄');
}

// T103：书签页补全 + 云默认开 + 目录子串补齐
{
  const pj = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const ps = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(ps.includes('id="bmSuggest"'), 'T103a 补全下拉容器存在');
  ok(pc.includes('.suggest {') && pc.includes('top: calc(100% + 4px)'), 'T103b 补全下拉贴输入框下沿');
  ok(pj.includes('updateSug()') && pj.includes('ArrowDown') && pj.includes('acceptSug'), 'T103c 补全键盘与采纳');
  ok(pj.includes("input.dispatchEvent(new Event('input'"), 'T103d 采纳后走统一 input 通路');
  ok(pj.includes("$('#bmCloud').hidden = false"), 'T103e 云默认开启：解除容器 hidden');
  ok(pj.includes('let fullDirs = []'), 'T103f 全量目录缓存');
  ok(pj.includes('terms.some((t) => n.includes(t))'), 'T103g 目录名含查询词即补齐（blog→blogbus）');
  ok(pj.includes('function queryTerms'), 'T103h 查询纯词提取');
}

// T104：双窗管理模式（双树实例 + 拖拽移动）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm.includes("const paneState = { L: newPane(), R: newPane() }") && bm.includes('let activePane'), 'T104a 双窗状态：两栏独立 cwd/展开/选中');
  ok(bm.includes('function activatePane') && bm.includes('selected = paneState[paneKey].selected'), 'T104b 活动窗格切换（操作带跟随）');
  ok(bm.includes("wrap.className = 'bm-dual-wrap' + (dual ? ' dual' : ' single')"), 'T104c 双窗/单窗布局切换');
  ok(bm.includes('function buildPane') && bm.includes('renderCrumbInto(crumbEl, pane)'), 'T104d 每栏独立面包屑');
  ok(sp.includes('id="bmDual"'), 'T104e 双窗开关按钮');
  ok(bm.includes("chrome.storage.local.set({ 'bm.dual': dual })"), 'T104f 双窗开关存本机');
  ok(bm.includes('bm.dirOpen.L') && bm.includes("bm.dirOpen.R'") && bm.includes('bm.paneFolder'), 'T104g 每栏展开/下钻位置持久化（含旧版迁移）');
  ok(bm.includes('function bindRowDrag') && bm.includes("e.dataTransfer.effectAllowed = 'move'"), 'T104h 行可拖拽');
  ok(bm.includes('function bindFolderDnD') && bm.includes('toggleDir(pane, node.id), 600'), 'T104i 文件夹行投放+悬停自动展开');
  ok(bm.includes('function bindDropTarget') && bm.includes('async function dropMove'), 'T104j 栏级投放=移到本栏下钻目录');
  ok(bm.includes("type: 'bookmarks:move', ids, parentId: targetId"), 'T104k 拖拽复用 bookmarks:move（后台撤销栈）');
  ok(bm.includes('for (const k of PANE_LIST) paneState[k].selected.clear()'), 'T104l 拖拽后清空两栏选择');
  ok(css.includes('.bm-dual-wrap.dual') && css.includes('.bm-folder-row.drop'), 'T104n 双窗布局与投放高亮样式');
  ok(bm.includes("for (const k of PANE_LIST) paneState[k].selected.clear();\n  selected = curPane().selected;"), 'T104o 筛选变化清空两栏选择');
}

// T105：双窗打磨（栏内列头/中缝按钮/插入拖拽/右键菜单/双窗按钮搬家）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bm.includes("outerHead.hidden = dual"), 'T105a 双窗隐藏外层表头（每栏自己的列头）');
  ok(bm.includes("cols.className = 'bm-head bm-pane-cols'"), 'T105b 栏内列头与行同栅格');
  ok(sp.indexOf('id="bmDual"') > sp.indexOf('id="bmSort"'), 'T105c 双窗按钮在视图切换（按目录）右侧');
  ok(bm.includes("dualBtn.disabled = !tree"), 'T105d 双窗按钮随模式置灰');
  ok(bm.includes('function buildRail') && bm.includes("'复制 ⇨'") && bm.includes("'⇦ 移动'"), 'T105e 中缝固定方向复制/移动按钮（⇦/⇨ 统一箭头）');
  ok(bm.includes('function railRun') && bm.includes("type: 'bookmarks:paste', targetId, clip: { mode: 'copy'"), 'T105f 跨栏复制走剪贴板通路');
  ok(bm.includes('function bindBookmarkDrop') && bm.includes("above ? n.index : n.index + 1"), 'T105g 书签行投放=插入前/后（上下半行判定）');
  ok(bg.includes('idx != null ? { index: idx } : {}') && bg.includes('if (idx != null) idx++'), 'T105h 后台 move 支持插入位次（多条按序）');
  ok(css.includes('.bm-row.drop-above') && css.includes('.bm-row.drop-below'), 'T105i 插入指示线样式');
  ok(bm.includes('function openCtx') && bm.includes("addEventListener('contextmenu'"), 'T105j 右键菜单（文件夹+书签行）');
  ok(bm.includes('function renameFolder') && bm.includes('function renameRow'), 'T105k 行内重命名');
  ok(bg.includes("type === 'node:rename'") && bg.includes('buildTitle(title, p.tags, p.conf)'), 'T105l node:rename：书签改名保留标签后缀与指令串');
  ok(bm.includes('async function deleteNodes') && bm.includes('function createSubFolder'), 'T105m 右键删除/新建子文件夹复用现有流程');
  ok(bm.includes("for (const b of rail.querySelectorAll('[data-rail]')"), 'T105n 中缝按钮随来源栏选中置灰');
}

// T106：双窗二轮打磨（列头对齐/拖宽/收起目录/按钮简化）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm.includes("cols.append(c0, c1, c2)") && bm.includes("cols.classList.add('no-path')"), 'T106a 栏内列头含复选框占位（与行对齐），树模式无目录列');
  ok(css.includes('.bm-pane-cols span { white-space: nowrap; }'), 'T106b 列头文字不换行');
  ok(bm.includes('railFrac') && bm.includes("'bm.railFrac'") && bm.includes('gridTemplateColumns'), 'T106c 中缝拖拽调两栏宽度（存本机）');
  ok(css.includes('cursor: col-resize'), 'T106d 中缝拖拽光标');
  ok(sp.includes('id="bmCollapse"') && bm.includes("pane.dirOpen.clear()"), 'T106e 收起目录按钮：清活动窗格展开集');
  ok(bm.includes("collapseBtn.disabled = !tree"), 'T106f 收起目录随模式置灰');
  ok(!bm.includes('全选全部（'), 'T106g 全选全部不带数量');
  ok(bm.includes("'复制 ⇨'") && bm.includes("'⇦ 复制'"), 'T106h 中缝按钮简化');
}

// T107：表头列分隔线 + 拖拽调列宽
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(css.includes('minmax(180px, var(--bm-colW-t, 1.5fr))') && css.includes('minmax(120px, var(--bm-colW-g, 1.4fr))'), 'T107a 列宽走 CSS 变量（表头与行同一套栅格）');
  ok(css.includes('.bm-colsplit') && css.includes('cursor: col-resize'), 'T107b 表头分隔线样式与拖拽光标');
  ok(bm.includes('function attachColSplit') && bm.includes("mk(2, 't', 180)") && bm.includes("mk(3, 'g', 120)"), 'T107c 两条分隔线：标题|标签、标签|目录');
  ok(bm.includes("'bm.colW'") && bm.includes('applyColW'), 'T107d 列宽存本机 bm.colW');
  ok(bm.includes("addEventListener('dblclick'") && bm.includes("colW[view][key] = null"), 'T107e 双击分隔线恢复默认');
  ok(bm.includes('attachColSplit(cols') && bm.includes("attachColSplit(outerHead"), 'T107f 双窗栏内列头与平铺外层表头都有分隔线');
  ok(css.includes('minmax(60px, 1fr)'), 'T107g 目录列吃剩余空间（保底 60px）');
  ok(!css.includes('grid-template-columns: 30px minmax(220px, 1.5fr)'), 'T107h 覆盖规则不得回退为固定栅格（曾导致拖拽失效）');
}

// T108：列对齐修复 + 分隔线可见性 + 拖拽上限
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm.includes('box.className = \'bm-dirrows\'; // 不再整盒缩进') || bm.includes('不再整盒缩进'), 'T108a 树书签行不再整盒缩进（缩进放标题格内）');
  ok(bm.includes('function renderRow(row, pane, depth = 0)') && bm.includes('main.style.paddingLeft = `${10 + depth * 12}px`'), 'T108b 深度缩进在「标题+网址」整格内（两行左缘对齐），行栅格与表头同轨');
  ok(css.includes('background: var(--line);') && css.includes('.bm-colsplit:hover::after, .bm-colsplit.drag::after { background: var(--accent); width: 3px; }'), 'T108c 分隔线默认常显，悬停/拖动橙色加粗');
  ok(bm.includes('const maxW = Math.max(minW, avail - 30 - otherNow - (noPath ? 120 : 60) - 24);'), 'T108d 列宽拖拽有上限（按另一列实际冻结宽算），目录列不被挤出可视区');
}

// T109：分隔线稳定性（冻结弹性列 / 双线重定位 / 窗口缩放）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes("if (key === 'g' && !colW[view].t) colW[view].t = Math.round(kids[1].getBoundingClientRect().width);"), 'T109a 拖拽时冻结未拖的弹性列成像素宽（防 fr 重分配挤动）');
  ok(bm.includes('head._placeSplits(); // 两条分隔线都跟着栅格走'), 'T109b 拖动中两条分隔线实时重定位');
  ok(bm.includes("window.addEventListener('resize'") && bm.includes('for (const head of splitHeads)'), 'T109c 窗口缩放后分隔线重定位');
  ok(bm.includes('requestAnimationFrame(() => head._placeSplits())'), 'T109d 双击恢复默认后双线重定位');
}

// T110：列宽按视图独立（根治双窗共享列宽互相挤垮）+ 表头滚动条补偿（根治错位）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes("colW = { flat: { t: null, g: null }, tree: { t: null, g: null }, L: { t: null, g: null }, R: { t: null, g: null } }"), 'T110a 列宽 flat/tree/L/R 四视图独立');
  ok(bm.includes("function applyColW(host, view)"), 'T110b 列宽变量落到宿主（pane 或 bm-table）');
  ok(bm.includes('applyColW(el, paneKey); // pane 每次渲染重建，列宽变量重打'), 'T110c 双窗 pane 渲染时重打本栏列宽');
  ok(bm.includes('attachColSplit(cols, paneKey)') && bm.includes("attachColSplit(outerHead, 'flat')"), 'T110d 分隔线带视图键');
  ok(bm.includes('function compensateScrollbar') && bm.includes('flatRows.offsetWidth - flatRows.clientWidth'), 'T110e 表头补偿滚动条宽度');
  ok(bm.includes('requestAnimationFrame(compensateScrollbar)'), 'T110f render 后补滚动条（含懒加载重渲染）');
  ok(bm.includes('saved.t != null') && bm.includes('!saved.flat'), 'T110g 旧全局列宽迁移给平铺视图');
}

// T111：拖拽上限按另一列实际宽算 + 目录列保底降到 60px
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes("(key === 'g' ? colW[view].t : colW[view].g) || Math.round(kids[otherIdx].getBoundingClientRect().width)"), 'T111a 上限用另一列实际冻结宽（无值时回退实测宽，防上限虚高致行区横向溢出）');
  ok(bm.includes('getComputedStyle(head)'), 'T111b 上限扣真实内边距（含滚动条补偿）');
  ok(!bm.includes('otherMin'), 'T111c 旧的最小宽口径已移除');
}

// T112：中缝两组按钮之间留足间隔（防误点）+ 箭头统一
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(css.includes('gap: min(300px, 22vh)'), 'T112a 两组方向按钮间隔 300px（窗口矮时按 22vh 收）');
  ok(bm.includes("'复制 ⇨'") && bm.includes("'移动 ⇨'") && bm.includes("'⇦ 复制'") && bm.includes("'⇦ 移动'"), 'T112b 箭头统一 ⇦/⇨');
  ok(!bm.includes('➤') && !bm.includes('⇤ 复'), 'T112c 旧箭头已清理');
}

// T113：按目录模式不显示目录列（3 列）+ 缩进整格上提（标题/网址左缘对齐）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm.includes('function setHeadPath(head, mode)'), 'T113a 表头列数随模式切换（同时切列宽视图）');
  ok(bm.includes("setHeadPath(outerHead, 'tree')") && bm.includes("setHeadPath(outerHead, 'flat')"), 'T113b 树模式去目录列、平铺模式恢复');
  ok(bm.includes("line.classList.add('no-path')") && bm.includes('line.append(cb, main, tags);'), 'T113c 树模式行不渲染目录格');
  ok(css.includes('.bm-head.no-path, .bm-row.no-path') && css.includes('minmax(120px, 1fr);'), 'T113d 无目录列 3 栏栅格（标签列恒吃剩余）');
  ok(bm.includes('if (kids.length >= 4) mk(3'), 'T113e 无目录列时只挂「标题|标签」一条分隔线');
  ok(bm.includes("Math.min(node.depth, 6) * 12"), 'T113f 文件夹行缩进级距与书签行统一 12px');
}

// T114：平铺/按目录列宽彻底分开（栅格结构不同，共用会互相污染）+ 树模式标签列恒吃剩余
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(!/no-path[^}]*var\(--bm-colW-g/.test(css), 'T114a 树模式标签列不接像素列宽（右侧不留空）');
  ok(bm.includes("head.dataset.colview = mode"), 'T114b 模式切换时改列宽视图键');
  ok(bm.includes("const view = head.dataset.colview || 'flat'"), 'T114c 分隔线运行时读视图键（切换后写对的那份）');
  ok(bm.includes('if (!noPathMode) {'), 'T114d 树模式不冻结标签列为像素宽');
  ok(bm.includes("tree: { t: Number(saved.tree && saved.tree.t) || null"), 'T114e tree 视图独立持久化');
}

// T115：分隔线加粗 + 与右侧列名留空隙（表头与行同步左内距，不破坏逐列对齐）
{
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(css.includes('left: 5px; width: 2px;'), 'T115a 分隔线默认 2px 加粗');
  ok(css.includes('width: 3px; }') && css.includes('var(--accent); width: 3px'), 'T115b 悬停/拖动 3px 橙色');
  ok(css.includes('.bm-head > span + span, .bm-row > :nth-child(n + 2) { padding-left: 10px; }'), 'T115c 表头与第 2 列起统一 10px 左内距（分隔线不贴列名）');
}

// T116：书签右键菜单三处补齐（目录模式 + 平铺模式 + 侧边栏）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(bm.includes('function bookmarkCtxItems(line, row, withClip)') && bm.includes("label: '复制网址'"), 'T116a 书签菜单含「复制网址」');
  ok(bm.includes("label: '重命名（标签保留）'") && bm.includes("label: '删除（进回收站）'"), 'T116b 菜单含重命名与删除');
  ok(bm.includes("ctxClip('cut', row.id)"), 'T116c 目录模式菜单含剪切（勾选集优先）');
  ok(bm.includes("ctxClip('copy', row.id)"), 'T116d 目录模式菜单含复制（勾选集优先）');
  ok(bm.includes('bookmarkCtxItems(line, row, !!pane)'), 'T116e 平铺模式也挂右键菜单（无剪切/复制）');
  ok(bm.includes('async function copyUrl') && bm.includes("document.execCommand('copy')"), 'T116f 复制网址带 textarea 回退');
  ok(pn.includes('function openCtx(x, y, items)') && pn.includes("label: '复制网址'"), 'T116g 侧边栏右键含复制网址');
  ok(pn.includes("type: 'node:rename'") && pn.includes('await run();'), 'T116h 侧边栏重命名走 node:rename 并重查');
  ok(pc.includes('.ctx-menu') && pc.includes('.row-rename'), 'T116i 侧边栏菜单/行内输入框样式');
}

// T117：目录模式右键「粘贴到此处目录」——目标由右键位置推出，不是当前下钻目录
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes('async function pasteInto(targetId, targetName)'), 'T117a 右键专用 pasteInto（显式目标目录）');
  ok(bm.includes('const parentId = row.parentId ? String(row.parentId) : curPane().folderId || BOOKMARKS_BAR_ID;'), 'T117b 书签右键 → 粘贴到它所在的父目录');
  ok(bm.includes('run: () => pasteInto(node.id, name)'), 'T117c 文件夹右键 → 粘贴进该文件夹本身');
  ok(bm.includes('targetPath.startsWith(`${p}${PATH_SEP}`)'), 'T117d 防呆：剪切的文件夹不能粘进自己/子树');
  ok(bm.includes('已粘贴到「${targetName}」'), 'T117e 粘贴结果 toast 标出目标目录');
  ok(bm.includes("if (clip.mode === 'cut') clip = null; // 剪切是一次性的"), 'T117f 剪切粘贴后清空剪贴板');
}

// T118：右键复制/剪切的作用域（无勾选=右键这一项，有勾选=勾选集）
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes('function ctxClip(mode, fallbackId)'), 'T118a ctxClip 统一入口');
  ok(bm.includes('const ids = selected.size ? [...selected] : [fallbackId];'), 'T118b 有勾选走勾选集，否则只右键的这一项');
  ok(bm.includes("ctxClip('cut', node.id)") && bm.includes("ctxClip('copy', node.id)"), 'T118c 文件夹右键同样走 ctxClip');
  ok(bm.includes('const { bmIds, dirIds } = splitSel(new Set(ids));'), 'T118d 书签/文件夹分开归类进剪贴板');
}

// T119：操作带三段分区（视图切换 | 打标签与目录操作 | 选择与剪贴板），中间组两侧有分隔符
{
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const ids = ['bmAllPage', 'bmAllMatch', 'bmClearSel', 'bmTextSearch', 'bmSort', 'bmCollapse', 'bmDual',
    'bmTags', 'bmAdd', 'bmRemove', 'bmNewFolder', 'bmCopy', 'bmCut', 'bmPaste', 'bmDelete'];
  const pos = ids.map((id) => sp.indexOf(`id="${id}"`));
  ok(pos.every((v, i) => v > 0 && (i === 0 || v > pos[i - 1])), 'T119a 操作带顺序：全选组|搜索|切换|收起目录|双窗 → 打标签 → 剪贴板');
  const seps = [...sp.matchAll(/bulk-sep/g)].map((m) => m.index);
  const sepBetween = (a, b) => seps.some((i) => i > a && i < b);
  ok(sepBetween(sp.indexOf('id="bmClearSel"'), sp.indexOf('id="bmTextSearch"')) && sepBetween(sp.indexOf('id="bmNewFolder"'), sp.indexOf('id="bmCopy"')),
    'T119b 两处分隔符：全选组之后、新建文件夹之后');
}

// T120：品牌名 TagMyBookmarks / 作者 vivikuyo，且磁盘数据标识（TagSpace 配置目录）保持不变
{
  const mf = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const cfg = readFileSync(new URL('../lib/config.js', import.meta.url), 'utf8');
  ok(mf.name === '__MSG_appName__' && mf.action.default_title === 'TagMyBookmarks', 'T120a 扩展显示名走 i18n，按钮标题仍为品牌名');
  const locs = ['en', 'zh_CN'].map((l) => JSON.parse(readFileSync(new URL(`../_locales/${l}/messages.json`, import.meta.url), 'utf8')));
  ok(mf.default_locale === 'en' && locs.every((m) => m.appName.message === 'TagMyBookmarks'), 'T120e 默认语言 en，两套 _locales 的 appName 都是品牌名');
  ok(locs.every((m) => m.appDesc.message.length <= 132), 'T120f 各语言短说明都不超过 132 字符（商店卡片上限）');
  ok(locs[0].appDesc.message !== locs[1].appDesc.message && /^[\x20-\x7E]+$/.test(locs[0].appDesc.message), 'T120g 英文短说明为英文，且与中文不同');
  ok(pkg.author === 'vivikuyo', 'T120b package.json 作者 vivikuyo');
  ok(cfg.includes("CONFIG_DIR_NAME = 'TagSpace'") && cfg.includes("CONFIG_FILE_PREFIX = 'TagSpace 配置·'"), 'T120c 磁盘标识仍为 TagSpace（旧配置/同步数据不受影响）');
  const panel = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  ok(panel.includes('Tag<span>MyBookmarks</span>') && !panel.includes('Tag<span>Space</span>'), 'T120d 侧边栏顶栏品牌名 TagMyBookmarks');
}

// T121：标签页「最近操作」与书签页同口径折叠（默认 5 条，更多→10 条，再点收起）
{
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const tg = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  ok(sp.includes('id="undoMore"'), 'T121a 标签页最近操作有「更多/收起」按钮');
  ok(tg.includes('const UNDO_SHOW = 5;') && tg.includes('const UNDO_MAX = 10;'), 'T121b 折叠阈值与书签页一致（5 → 10）');
  ok(tg.includes('const show = undoExpanded ? UNDO_MAX : UNDO_SHOW;'), 'T121c 列表按折叠状态截断');
  ok(tg.includes("more.textContent = undoExpanded ? '收起' : `更多（${Math.min(r.items.length, UNDO_MAX)}）`;"), 'T121d 按钮文案：更多（N）/收起');
  ok(tg.includes("undoMore.addEventListener('click'"), 'T121e 点击切换展开状态并重渲染');
}

// T122：标签墙每个 chip 常驻「重命名 / 删除」，且不触发外层点击
{
  const tg = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  ok(tg.includes('function chipActions(t)'), 'T122a chip 操作组构造器');
  ok(tg.includes("renameBtn.textContent = '重命名'") && tg.includes("purgeBtn.textContent = '删除'"), 'T122b 两个动作常驻（不靠 hover）');
  const usesStop = (tg.match(/e\.stopPropagation\(\);/g) || []).length >= 2
    && tg.includes('doReplace([t.tag])') && tg.includes('doPurge([t.tag])');
  ok(usesStop, 'T122c 点击动作不透传到 chip，避免同时触发查询');
  ok(tg.includes("chip.append(ck, dot, name, n, chipActions(t));"), 'T122d chip 结构：勾选 + 颜色点 + 名字 + 计数 + 就地操作');
  ok(!tg.includes("'big'") && !tg.includes("'mid'") && tg.includes("chip.className = 'tagchip';"), 'T122e chip 统一尺寸（不再按书签数分档）');
}

// T123：chip 与「目录标签」云 chip 同一套视觉规格
{
  const cc = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(cc.includes('font-size: 14px; line-height: 1.4;') && cc.includes('padding: 2px 8px;'),
     'T123a chip 字号与内边距与云 chip 一致');
  ok(cc.includes('.tagchip:hover { border-color: var(--accent); color: var(--accent); }'),
     'T123b 悬停同为描边+文字变 accent');
  ok(cc.includes('.tagchip.on { border-color: var(--accent); background: var(--accent); color: #fff; }'),
     'T123c 选中同为反白实底');
  ok(cc.includes('.tagchip.on .chip-acts button') && cc.includes('.tagchip.on .chip-n'),
     'T123d 反白态下计数与就地按钮一起转白（可读性）');
}

// T124：chip 圆弧外框尺寸统一 —— 高度写死、盒模型按 border-box，内部件不再把 pill 撑高
{
  const cc2 = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(cc2.includes('height: 26px; box-sizing: border-box; padding: 0 10px;'), 'T124a chip 高度统一 24px（含描边）');
  ok(cc2.includes('display: inline-flex; align-items: center; gap: 6px;'), 'T124b 勾选框/色点/文字之间 4px 缝');
  ok(cc2.includes('line-height: 20px;'), 'T124c chip 内按钮行高受限，不撑出 pill');
}

// T125：标签墙根类必须独立命名（书签页 .chip 定义在本文件更后面，同名会被整块覆盖）
{
  const cc3 = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  const wall = cc3.slice(cc3.indexOf('/* ---------------- 标签墙'), cc3.indexOf('.chipwall-empty'));
  ok(/^\.tagchip {/m.test(wall), 'T125a 标签墙根类为 .tagchip');
  ok(!/^\.chip[ .,{]/m.test(wall), 'T125b 标签墙内不出现裸 .chip 选择器（防被书签页同名规则覆盖）');
  const tj = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  ok(tj.includes("chip.className = 'tagchip'"), 'T125c DOM 根类与 CSS 一致');
}

// T126：目录标签（@chip）与标签墙同一规格，按钮去边框，名字点开抽屉
{
  const cc4 = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(cc4.includes('.dir-chip {') && cc4.includes('height: 26px; box-sizing: border-box;\n  padding: 0 10px;'),
     'T126a dir-chip 与 tagchip 同高同内边距');
  ok(cc4.includes('.dir-chip .btn {\n  border: 0; background: transparent; box-shadow: none;'),
     'T126b dir-chip 内按钮无边框（纯文字）');
  const tj2 = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  ok(tj2.includes('openDrawer(t.tag, true, t.key)') && tj2.includes("isDir && dirKey") && tj2.includes("type: 'dir:rows'"),
     'T126c 点目录名打开 @ 抽屉（按 tagKey 直接取行）');
}


// 配置缺版本号：空文件不算，有配置组却没 v 才算
const emptyCfg = [
  { id: '0', children: [{ id: '1', title: '书签栏', children: [] }] },
];
const emptyFiles = {
  colors: { id: '9', title: 'TagSpace 配置·颜色' },
  prefs: { id: '8', title: 'TagSpace 配置·偏好' },
  aliases: { id: '7', title: 'TagSpace 配置·别名' },
};
const scanEmpty = diagScan(buildIndex(emptyCfg), {
  config: { colors: {}, aliases: {} },
  configFiles: emptyFiles,
  duplicates: [],
  configErrors: [],
});
ok(!scanEmpty.some((i) => i.kind === 'cfg-version'), 'T45a 空配置文件不报缺版本号');

const handFiles = { ...emptyFiles, colors: { id: '9', title: 'TagSpace 配置·颜色 [**c:X=1]' } };
const scanHand = diagScan(buildIndex(emptyCfg), {
  config: { colors: { X: '1' }, aliases: {} },
  configFiles: handFiles,
  duplicates: [],
  configErrors: [],
});
ok(scanHand.some((i) => i.kind === 'cfg-version'), 'T45b 有配置组但缺 v 才算真异常');

// ------------------------------------------------------------ 12. 目录标签

const dirTree = [
  {
    id: '0',
    children: [
      {
        id: '1',
        title: '书签栏',
        children: [
          {
            id: '10',
            title: '前端',
            children: [
              { id: '11', title: 'Vue 文档 [#Vue]', url: 'https://vuejs.org/' },
              { id: '12', title: '通用页', url: 'https://generic.example/' },
              { id: '13', title: 'Vue', children: [{ id: '14', title: '深层页 [#深]', url: 'https://deep.example/' }] },
            ],
          },
          { id: '20', title: '设计', children: [{ id: '21', title: '设计系统', url: 'https://generic.example/' }] },
          { id: '30', title: '根下直接放', url: 'https://root.example/' },
        ],
      },
      { id: '2', title: '其他书签', children: [] },
    ],
  },
];
const di = buildIndex(dirTree);

eq(di.counts.dirTags, 3, 'T46 根文件夹不算目录标签，只有 前端/设计/Vue');
ok(!di.dirTagToKeys.has('书签栏'), 'T47 书签栏本身不出现');
ok(di.keyToDirTags.get('deep.example') !== undefined, 'T48 深层书签有目录标签（URL 规范化后的键）');
eq(di.keyToDirTags.get('root.example'), undefined, 'T49 根下直接放的书签没有目录标签');
const seqs = [...di.nodeById.values()].map((r) => r.seq);
eq(new Set(seqs).size, seqs.length, 'T49a 每个书签节点有唯一树序 seq');

// 硬排除：按名字解析成路径，整枝不进索引（侧边栏目录云也必须消失）
const exTree = [{ id: '0', title: '', children: [{ id: '1', title: '书签栏', children: [
  { id: '10', title: '工具', children: [{ id: '11', title: '古董', children: [{ id: '12', title: '旧站', url: 'https://old.example/' }] }] },
  { id: '20', title: '保留', children: [{ id: '21', title: '新站', url: 'https://keep.example/' }] },
] }] }];
const exPaths = pruneNestedPaths(resolveDirEntries(['古董'], collectFolderPaths(exTree)));
eq(exPaths.join(','), ['书签栏', '工具', '古董'].join(PATH_SEP), 'T49b 排除条目按名字解析成精确路径（内部用 PATH_SEP）');
const exIdx = buildIndex(exTree, { skipDirs: exPaths });
ok(!exIdx.dirTagToKeys.has(tagKey('古董')), 'T49c 排除后目录标签不再出现');
ok(!exIdx.allKeys.has('old.example'), 'T49d 排除后整枝书签不进索引');
ok(exIdx.allKeys.has('keep.example'), 'T49e 其他目录不受影响');

const { parse: dp, evaluate: de, insertTag: dit, escapeTag: det, hasTag } = await import('../lib/query.js');
eq([...de(dp('@前端').ast, di, {})].sort().join(','), ['deep.example', 'generic.example', 'vuejs.org'].join(','), 'T50 @前端 含子级全部');
eq([...de(dp('@前端 & #Vue').ast, di, {})].join(','), 'vuejs.org', 'T51 目录标签与普通标签可混算（# 精确到标签）');
eq([...de(dp('@前端 & Vue').ast, di, {})].sort().join(','), ['vuejs.org', 'deep.example'].sort().join(','), 'T51a 裸名混算时同名目录也参与');
eq([...de(dp('@Vue').ast, di, {})].join(','), 'deep.example', 'T52 深层文件夹名也是目录标签');
eq([...de(dp('@设计 | Vue').ast, di, {})].sort().join(','), ['deep.example', 'generic.example', 'vuejs.org'].join(','), 'T53 OR 混用（裸名 Vue 含同名目录）');
eq([...de(dp('Vue').ast, di, {})].sort().join(','), ['deep.example', 'vuejs.org'].join(','), 'T53a 裸名 = 标签 ∪ 同名目录');
const relVue = relatedTags(di, de(dp('Vue').ast, di, {}));
ok(relVue.some((t) => tagKey(t.tag) === tagKey('Vue')), 'T53a1 命中标签本身也留在相关标签里（不再被排除）');
eq([...de(dp('#Vue').ast, di, {})].join(','), 'vuejs.org', 'T53b # 前缀只要标签，不掺目录');
eq([...de(dp('@Vue').ast, di, {})].join(','), 'deep.example', 'T53c @ 前缀只要目录');
eq([...de(dp('Vue').ast, di, { dirEnabled: false })].join(','), 'vuejs.org', 'T53d 目录开关关掉时裸名退回纯标签');
eq(de(dp('@前端').ast, di, { dirEnabled: false }).size, 0, 'T54 关掉后 @ 求值为空');
eq(det('a@b'), 'a\\@b', 'T55 标签名含 @ 要转义');
eq(det('a#b'), 'a\\#b', 'T55a 标签名含 # 也要转义');
eq(dp('#前端 & @Vue').ast.type, 'and', 'T55b # 与 @ 可与运算符组合');
eq(dp('#前端 & @Vue').ast.left.type, 'tagOnly', 'T55c # 前缀解析为 tagOnly 节点');
eq(dit('', '前端', 'and', '@'), '@前端', 'T56 插入带 @ 前缀');
eq(dit('', '前端', 'and', '#'), '#前端', 'T56a 标签 chip 插入带 # 前缀');
eq(dit('#前端', '前端', 'and', '#'), '', 'T56b #前缀再点一次即摘掉');
ok(hasTag('前端', '前端', '#') === false, 'T56c 裸名不会被当成 #标签 toggle');
eq(dit('mac', 'mac', 'and', '#'), '#mac', 'T56d 裸名已存在时升级为 #，不叠加');
eq(dit('@mac, foo', 'mac', 'and', '#'), '@mac, foo, #mac', 'T56e @与#语义不同允许共存');
eq(dit('mac', 'mac', 'and', '@'), '@mac', 'T56f 裸名已存在时升级为 @，不叠加');
eq(dit('@前端, Vue', '前端', 'and', '@'), 'Vue', 'T57 再点一次摘掉的是 @前端');

// 目录标签设色不算孤儿颜色
const dscan = diagScan(di, {
  config: { colors: { 前端: '3' }, aliases: {} },
  configFiles: { colors: { id: '9', title: 'x [**v:1]' }, prefs: { id: '8', title: 'x [**v:1]' }, aliases: { id: '7', title: 'x [**v:1]' } },
  duplicates: [],
  configErrors: [],
});
ok(!dscan.some((i) => i.kind === 'color-orphan'), 'T58 给目录标签设色不算孤儿');

// ---------------------------------------------------------------- 输入切分（弹窗/书签页共用）
eq(splitTagInput('前端 学习 "Chrome 扩展" 设计'), ['前端', '学习', 'Chrome 扩展', '设计'], 'T59 空格分隔 + 引号包住含空格标签');
eq(splitTagInput('前端,后端；设计、工具'), ['前端', '后端', '设计', '工具'], 'T60 逗号/分号/顿号都算分隔');
eq(splitTagInput('   '), [], 'T61 全空白不产出标签');
eq(splitTagInput('“标签 一” 二'), ['标签 一', '二'], 'T62 中文引号同样生效');
eq(splitTagInput('a\nb\tc'), ['a', 'b', 'c'], 'T63 换行/制表符也算分隔');

// ---------------------------------------------------------------- 静态守卫：脚本引用的 DOM id 必须在页面里
const bmSrc = readFileSync('space/bookmarks.js', 'utf8');
const spHtml = readFileSync('space/space.html', 'utf8');
const bmIds = [...new Set([...bmSrc.matchAll(/\$\('#([A-Za-z0-9_-]+)'/g)].map((m) => m[1]))];
// bmRail 是双窗模式下动态创建的中缝操作条，不在静态 HTML 里
const bmMissing = bmIds.filter((id) => id !== 'bmRail' && !spHtml.includes(`id="${id}"`));
ok(bmMissing.length === 0, `T64 书签视图引用的 id 都存在（缺 ${bmMissing.join(',')}）`);

const popSrc = readFileSync('popup/popup.js', 'utf8');
const popHtml = readFileSync('popup/popup.html', 'utf8');
const popIds = [...new Set([...popSrc.matchAll(/\$\('#([A-Za-z0-9_-]+)'/g)].map((m) => m[1]))];
const popMissing = popIds.filter((id) => !popHtml.includes(`id="${id}"`));
ok(popMissing.length === 0, `T65 弹窗引用的 id 都存在（缺 ${popMissing.join(',')}）`);
ok(!popHtml.includes('btnAdd') && !popSrc.includes('btnAdd'), 'T65b 弹窗标签输入行不再有「加」按钮（Enter 提交）');
ok(popSrc.includes('目录加载失败，点此重试'), 'T65c 收藏位置下拉加载失败有重试占位');

// T127：索引重建完成后必须广播 app:changed（否则侧边栏目录标签计数停在旧快照）
{
  const bg = readFileSync('background.js', 'utf8');
  ok(bg.includes("chrome.runtime.sendMessage({ type: 'app:changed', reason: 'index' })"),
     'T127a rebuild 后广播 app:changed');
  ok(bg.includes('if (countsBefore !== JSON.stringify(index.counts))'),
     'T127b 只在计数真的变化时广播（防事件风暴，广播位于 rebuild 内覆盖全部写路径）');
  ok(!bg.includes("const before = index ? JSON.stringify(index.counts) : '';\n      await rebuild();"),
     'T127c scheduleRebuild 不再重复广播');
}

// T128：带空格的目录/标签（如 web skill）整词查询，清除输入必须重置云
{
  const qq = readFileSync(new URL('../lib/query.js', import.meta.url), 'utf8');
  ok(qq.includes("export function quoteTag(name)"), 'T128a quoteTag 存在');
  ok(qq.includes(String.raw`if (ch === '"')`), 'T128b 词法器支持引号包裹的词（@/# 后亦生效）');
  ok(qq.includes('const t = prefix + quoteTag(tag);'), 'T128c insertTag 走 quoteTag');
  const pp = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pp.includes("app.filterText = '';\n    app.pageLimit = 1000;\n    app.jumpOnce = true;\n    run();"), 'T128d 清除输入时同步重置云区过滤词');
  ok(pp.includes("prefix + quoteTag(tag)"), 'T128e 建议插入带空格标签也包引号');
}

// T129：删除/移动后列表不跳动、不失焦
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes('const prevScroll = rows.scrollTop;') && bm.includes('rows.scrollTop = Math.min(prevScroll'),
     'T129a 平铺/按目录重画前后保存并恢复滚动位置');
  ok(bm.includes('prevFocusId') && bm.includes('line.tabIndex = -1;'),
     'T129b 焦点行记忆 + 行可编程聚焦');
  ok(bm.includes('st.offset = Math.max(0, st.offset - (r.trashed || 0)'),
     'T129c 删除后 offset 回正（不落空页）');
  ok(bm.includes('st.offset = Math.max(0, st.offset - r.moved)'),
     'T129d 剪切粘贴移走后 offset 回正');
}

// T130：按目录模式重画后按锚点行恢复视觉位置（scrollTop 会因行数变化漂移）
{
  const bm2 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm2.includes('function capturePaneAnchors()'), 'T130a 视口首行锚点抓取');
  ok(bm2.includes('function restoreAllPaneAnchors()') && bm2.includes('restoreAllPaneAnchors(); // 面板已挂载'),
     'T130b 挂载完成后按真容器恢复（单窗=#bmRows，双窗=各栏 rowsEl）；buildPane 内不做恢复');
  ok(bm2.includes('div.dataset.id = node.id;'), 'T130c 文件夹行有 data-id 可锚定');
  ok(bm2.includes("capturePaneAnchors(); // 只在改动前的稳定 DOM 抓一次"), 'T130d refresh 清缓存前抓锚点（render 不重抓，防中间态漂移）');
  ok(bm2.includes('if (dirLoading.size) return; // 锚点行还没渲染出来'), 'T130f 锚点行未现且懒加载中：等待下一轮');
  ok(bm2.includes('if (!dirLoading.size) pane.anchor = null;'), 'T130g 锚点活到全部懒加载结束才消费（防上方目录膨胀推走视口）');
  ok(bm2.includes('paneState[k].anchor = null;'), 'T130e 查询条件变化时锚点作废');
}

// T131：标签云区域标识 + 双击空白清空查询
{
  const bm2 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(css.includes(".bm-cloud-row::before") && css.includes("'# 标签'"), 'T131a 普通标签区有 # 标签徽标（::before 不受 renderCloud 清 DOM 影响）');
  ok(css.includes(".bm-cloud-row.bm-cloud-dirs::before") && css.includes("'@ 目录'"), 'T131b 目录标签区有 @ 目录徽标');
  ok(bm2.includes("$('#bmCloud').addEventListener('dblclick'"), 'T131c 双击 chips 区空白清空查询');
  ok(bm2.includes("if (e.target.closest('.bm-cloud-chip')) return;"), 'T131d 点 chip 的双击不触发清空（chip 双击=两次 toggle）');
  ok(bm2.includes("input.dispatchEvent(new Event('input', { bubbles: true }));"), 'T131e 复用 × 按钮同一条 input 链路（文字/has 态/云高亮/列表一起复位）');
}

// T132：标签管理页去分隔线 + 云字号 +2 + 最近操作分隔线
{
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(css.includes('#view-tags .alias-sec { border-top: 1px solid var(--line); }') && css.includes('#view-tags .health-head { border-bottom: 0;'), 'T132a 标签管理页：区块顶线保留、标题下线移除（概览页不受影响）');
  ok((css.match(/font-size: 14px; line-height: 1;/g) || []).length >= 2, 'T132b tagchip/dir-chip 字号 12→14');
  ok(/\.bm-cloud-chip \{[\s\S]*?font-size: 14px;/.test(css), 'T132c 书签页云 chip 字号 12→14');
  ok(css.includes('#undoBox { border-top: 1px solid var(--line); padding-top: 12px; }'), 'T132d 最近操作（可撤销）上方分隔线');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  const panelHtml = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  ok(/\.tag \{[\s\S]*?font-size: 12px;/.test(pc) && pc.includes('.tag .c { align-self: center; font-size: 9.5px;'), 'T132e 侧边栏两朵云 chip 字号整体 -1px（正文 12、计数 9.5）');
  ok(/\.tag \{[\s\S]*?padding: 1px 8px;[\s\S]*?min-height: 20px;/.test(pc), 'T132g chip 上下内边距 3→1px（外框与文字的上下空隙各缩 2px）');
  ok(!panelHtml.includes('dir-hint') && !pc.includes('.dir-hint'), 'T132h 侧边栏目录说明文字已移除（结构+样式都不留）');
  const spaceHtml = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  ok(spaceHtml.includes('文件夹层级的投影：改文件夹名、挪书签即改即生效，不写入标题；查询语法 <code>@文件夹</code>。'), 'T132i 提示语并入标签管理页「目录标签」说明');
  ok(css.includes('#dirExcluded .hint { flex-basis: 100%; }'), 'T132f 已排除目录提示占满整行，chips 另起一行');
}

// T133：抽屉点击外部关闭 + 抽屉内书签右键菜单
{
  const tg = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  ok(tg.includes("document.addEventListener('mousedown'") && tg.includes('!drawer.contains(e.target)'), 'T133a mousedown 抽屉外自动关闭（不会刚开就被 chip 的 click 误关）');
  ok(tg.includes("li.addEventListener('contextmenu'"), 'T133b 抽屉书签可右键');
  ok(tg.includes('function openDrawerCtx') && tg.includes("el.className = 'bm-ctx'"), 'T133c 右键菜单复用书签页 .bm-ctx 样式');
  ok(tg.includes("type: 'node:rename', id: item.nodeIds[0]") && tg.includes("type: 'delete', ids: [item.nodeIds[0]]"), 'T133d 重命名/删除走 node:rename 与 delete（nodeIds[0]，多位置书签取最前位置）');
  ok(tg.includes('if (drawerTag) openDrawer(drawerTag, drawerIsDir, drawerDirKey);'), 'T133e 操作后重开抽屉刷新内容');
}

// T142：退出下钻后面包屑必须真的消失（列表回到所有目录，表头不许残留旧分段）
{
  const bm11 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(!bm11.includes("$('#bmCrumb').hidden = dual;"), 'T142a 不再有"按 dual 强制 set hidden"把面包屑亮回来');
  ok(bm11.includes("if (dual) $('#bmCrumb').hidden = true;"), 'T142b 单窗可见性交给 renderCrumb() 判断');
  ok(/function renderCrumb\(\)[\s\S]{0,400}el\.hidden = true;\s*el\.textContent = '';/.test(bm11), 'T142c 隐藏时顺带清空旧分段');
  ok(/function renderCrumbInto\(el, pane\)[\s\S]{0,300}el\.hidden = true;\s*el\.textContent = '';/.test(bm11), 'T142d 双窗每栏同样隐藏即清空');
}

// T141：目录标签 = 写 @目录 词（云收窄）+ 定位（非面包屑展开、面包屑下钻）
{
  const bm10 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css10 = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm10.includes('function dirIdForName(') && bm10.includes('dirNameIndex.get(key)'), 'T141a 文件夹名 → 目录 id（查表）');
  ok(bm10.indexOf("isDir && st.sort === 'tree'") > 0
     && bm10.indexOf('dirChipClick(name)', bm10.indexOf("isDir && st.sort === 'tree'")) >= 0, 'T141b 按目录模式下目录标签走 dirChipClick');
  ok(bm10.includes('if (adding) parts.push(`@${name}`);'), 'T141c 点击即把 @目录 词写进查询框（云随之收窄）');
  ok(bm10.includes('if (pane.folderId) {') && bm10.includes('pane.folderId = id;'), 'T141d 面包屑模式：同时下钻到该目录');
  ok(bm10.includes("row.scrollIntoView({ block: 'center' })") && bm10.includes("row.classList.add('flash')"), 'T141e 非面包屑模式：滚到该目录那一行并闪一下');
  ok(bm10.includes('function openChainOnly(') && bm10.includes('pane.dirOpen = new Set(chain.filter((x) => !rootIds.has(x)))'), 'T141e2 非面包屑模式：只展开目标祖先链、收起其它目录');
  ok(bm10.includes('if (openChainOnly(pane, id)) scrollId = id;'), 'T141e3 收起发生在写词后的定位分支里');
  ok(bm10.includes('const adding = at < 0;') && bm10.includes('else parts.splice(at, 1);'), 'T141f 再点一次 = 去掉这条 @词（切换语义）');
  ok(bm10.includes('if (!targetPath) resetQueryBox();'), 'T141g 退出面包屑清空查询框');
  ok(bm10.includes('function resetQueryBox('), 'T141h 只清查询框，不动书名搜索与批量标签输入');
  ok(css10.includes('.bm-folder-row.flash'), 'T141i 定位到的那一行有高亮提示');
  ok(bm10.includes("if (active.has(name.toLowerCase())) b.classList.add('on');")
     && bm10.indexOf("if (active.has(name.toLowerCase())) b.classList.add('on');", bm10.indexOf("isDir && st.sort === 'tree'")) > 0, 'T141j @词 在查询里时目录 chip 高亮');
}

// T144：云收窄仍走查询（不残留上一版"作用域云"那套），面包屑挂模式徽标
{
  const bm13 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const bg13 = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const css13 = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  const html13 = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  ok(!bm13.includes('cloud:scope') && !bg13.includes('cloud:scope'), 'T144a 不残留作用域云通道（收窄只由查询驱动）');
  ok(!html13.includes('bmCloudScope') && !css13.includes('.bm-cloud-scope'), 'T144b 不残留云顶作用域条');
  ok(!bm13.includes('scopeInfo'), 'T144c 不残留作用域状态变量');
  ok(bm13.includes("textContent = '只看此目录'") && css13.includes('.bm-crumb-scope'), 'T144d 面包屑挂「只看此目录」，下钻可见');
  ok(!bm13.includes('gotoDirChip') && !bm13.includes('focusDirInTree'), 'T144e 只保留一条目录标签路径，不并存两套导航实现');
}

// T140：功能带按模式分工——按目录专属控件在平铺里隐藏而不是置灰
{
  const bm9 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp9 = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  ok(bm9.includes("for (const id of ['#bmCollapse', '#bmDual', '#bmNewFolder', '#bmCopy', '#bmCut', '#bmPaste', '#bmClipSep'])"), 'T140a 六个按目录专属控件 + 分隔线整块隐藏');
  ok(bm9.includes('if (el) el.hidden = !tree;'), 'T140b 平铺隐藏、按目录显示');
  ok(sp9.includes('id="bmClipSep"'), 'T140c 剪贴板分隔线有 id 才能跟着一起隐');
  ok(bm9.includes("pageBtn.textContent = tree ? '全选可见' : '全选本页'"), 'T140d 全选按钮按模式换语义与文案');
}

// T139：平铺模式的排序（目录 / 标题）
{
  const bm8 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sp8 = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const bg8 = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bm8.includes("order: 'dir', // 平铺模式的排序"), 'T139a 平铺默认按目录排序');
  ok(bm8.includes("sort: st.sort === 'tree' ? 'tree' : st.order,"), 'T139b 平铺把 order 当排序参数传下去');
  ok(/msg\.sort === 'tree' \|\| msg\.sort === 'dir'/.test(bg8), 'T139c 后台 dir 走树序');
  ok(sp8.includes('id="bmOrder"'), 'T139d 顶部有「目录/标题」排序开关');
  ok(bm8.includes("if (orderEl) orderEl.hidden = tree;"), 'T139e 按目录模式下隐藏排序开关');
}

// T138：下钻只属于"按目录"视图，平铺是全部书签的清单
{
  const bm7 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(/bookmarks:page[\s\S]{0,400}folderId: '',/.test(bm7), 'T138a 主查询不按下钻收窄（平铺=全库）');
  ok(bm7.includes("folderId: st.sort === 'tree' ? st.folderId : ''"), 'T138b 平铺的「全选全部」也不被下钻目录偷偷限制');
  ok(/type: 'bookmarks:page',[\s\S]{0,300}folderId: st\.folderId/.test(bm7) === false, 'T138c 主查询不再把下钻目录当筛选条件');
}

// T137：删除按钮就地二次确认（不再弹 window.confirm）
{
  const bm6 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css6 = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm6.includes('function armDelete()'), 'T137a 删除上膛函数存在');
  ok(bm6.includes('function disarmDelete()'), 'T137b 复位函数存在');
  ok(bm6.includes('b.textContent = `确认 ${selected.size}？`'), 'T137c 上膛文字带数量');
  ok(bm6.includes('delArmTimer = setTimeout(disarmDelete, 3000)'), 'T137d 3 秒自动复位（与侧边栏一致）');
  ok(bm6.includes('再点一次确认：删除${parts.join'), 'T137e 上膛时给出提示（带类型拆分）');
  ok(/\$\('#bmDelete'\)\.addEventListener\('click'[\s\S]{0,200}armDelete\(\)\) return/.test(bm6), 'T137f 底部删除第一次点击只上膛');
  ok(!/\$\('#bmDelete'\)[\s\S]{0,400}window\.confirm/.test(bm6), 'T137g 底部删除不再用 window.confirm');
  ok(bm6.includes('disarmDelete(); // 选中项变了'), 'T137h 选中项变化就复位');
  ok(/st\.sort = btn\.dataset\.s;[\s\S]{0,200}clearSelectionOnFilterChange\(\)/.test(bm6), 'T137l 切视图（平铺↔按目录）清空选择，避免旧勾选跟着新视图走');
  ok(bm6.includes('function folderBranchIds('), 'T137m 勾文件夹时剔掉同枝重复项');
  ok(bm6.includes('const drop = folderBranchIds(id, sel);'), 'T137n 勾选文件夹立刻剪掉后代/祖先');
  ok(css6.includes('.btn.danger.armed'), 'T137i 上膛态有视觉标记');
  ok(bm6.includes("window.confirm('清空回收站"), 'T137j 回收站的不可逆操作仍保留系统确认');
  ok(bm6.includes('run: () => deleteNodes([row.id])'), 'T137k 右键删除保持直接删除');
}

// T136：排除只作用于标签/查询层，书签页按目录照常显示
{
  const bg5 = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const bm5 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bg5.includes('let rawTree = null;'), 'T136a rebuuild 时缓存原始树');
  ok(bg5.includes('rawTree = tree;'), 'T136b 重建时刷新原始树快照');
  ok(bg5.includes('function treeScopeRows('), 'T136c 按目录从真实树组行');
    ok(/bookmarks:page[\s\S]{0,2200}if \(folderId\) \{[\s\S]{0,900}treeScopeRows/.test(bg5), 'T136d bookmarks:page 带到目录就走真实树');
  const idsIdx = bg5.indexOf("type === 'bookmarks:ids'");
  ok(idsIdx > 0 && bg5.indexOf('treeScopeRows(folderId, { subtree', idsIdx) > 0, 'T136e bookmarks:ids 同样按真实树');
  ok(bg5.includes('folderExcluded,'), 'T136f 回包带 folderExcluded');
  ok(bm5.includes('folderExcluded: !!r.folderExcluded'), 'T136g 前端记住目录被排除');
  ok(bm5.includes('此目录已在标签管理页被排除：这里照常显示，但它不进标签云、也搜不到'), 'T136h 明确提示，不再让人以为目录坏了');
  ok(bm5.includes("b.textContent = '恢复收录'"), 'T136i 一键恢复收录');
}

// T135：「当前生效」条件条——空页不再是哑的，失效目录词可一键移除
{
  const bm4 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const html4 = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const css4 = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(html4.includes('id="bmFilterNote"'), 'T135a 工具条下有「当前生效」条容器');
  ok(css4.includes('.bm-filter-note{'), 'T135b 条件条有样式');
  ok(bm4.includes('async function syncFilterNote()'), 'T135c 条件条渲染函数存在');
  ok(bm4.includes("dirTerms = qTerms.filter((p) => /^!?@/.test(p))"), 'T135d 从查询里挑出目录词');
  ok(bm4.includes('!names.has(n)'), 'T135e 目录词与现有目录名比对，判失效');
  ok(bm4.includes('已不存在（目录被改名或移动了）'), 'T135f 失效词有明确说明');
  ok(bm4.includes("b.textContent = '移除失效词'"), 'T135g 一键移除失效词');
  ok(bm4.includes("input.dispatchEvent(new Event('input', { bubbles: true }))"), 'T135h 清除走与 × 同一条 input 链路');
  ok(bm4.includes('直属书签都被当前查询/搜索/筛选筛掉了'), 'T135i 空目录提示说清是被筛选掉的');
  ok(bm4.includes('fullDirs = []; // 目录名可能变了'), 'T135j 条件变化后清全量目录缓存');
}

// T134：文件夹名里含 "/" 不再被误拆成两级
{
  ok(folderPathOf('书签栏', 'program/ff') === ['书签栏', 'program/ff'].join(PATH_SEP),
     'T134a folderPathOf 单段折叠：名字里的 / 不当分隔符');
  const slashTree = [{ id: '0', title: '', children: [{ id: '1', title: '书签栏', children: [
    { id: '40', title: 'program/ff', children: [{ id: '41', title: 'ff 页', url: 'https://ff.test/' }] },
  ] }] }];
  const slashIdx = buildIndex(slashTree);
  ok(slashIdx.dirTagToKeys.has(tagKey('program/ff')), 'T134b 目录标签按整个名字投影（一个 chip，不是两级）');
  eq(slashIdx.counts.dirTags, 1, 'T134c 目录计数为 1（没被拆成 program 和 ff 两级）');
  const bm3 = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(!bm3.includes("path.split('/')") && bm3.includes('path.split(PATH_SEP)'), 'T134d 树渲染/面包屑/目录格全部按 PATH_SEP 拆分');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bg.includes('PATH_SEP') && bg.includes('folders:list') === true, 'T134e folders:list 树路径同用 PATH_SEP');
  // 名字本身含 / 的目录：按名字排除能解析到（整条路径以它为结尾）
  eq(resolveDirEntries(['program/ff'], collectFolderPaths(slashTree)).join('|'),
     ['书签栏', 'program/ff'].join(PATH_SEP), 'T134f 含 / 的目录名按名字也能排除');
  // 落盘不存控制字符：配置串写回 '/' 显示形
  ok(bg.includes(".split(PATH_SEP).join('/')"), 'T134g 排除名单落盘转回 / 显示形（防 Chrome 规整控制字符）');
}

// 选择控件两页统一：表头复选框 + 「全选全部」+「取消选择」，不再有工具栏文字按钮
ok(spHtml.includes('id="tagAllPage"'), 'T66 标签页的全选在常驻操作带里');
ok(spHtml.includes('id="bmAllPage"'), 'T67 书签页的全选在常驻操作带里');
ok(!spHtml.includes('btnSelectAll'), 'T68 旧的「全选显示的」工具栏按钮已移除');
ok(spHtml.includes('全选全部'), 'T69 两个页面都提供「全选全部」入口');

// 样式统一守卫：危险色只有一个来源；操作带里不留会伸缩的计数文本
const cssSrc = readFileSync('space/space.css', 'utf8');
ok(!spHtml.includes('id="bulkCount"') && !spHtml.includes('id="bmBulkCount"'), 'T70 操作带里不再放会伸缩的计数文本');
ok(!cssSrc.includes('#c0392b'), 'T71 危险色只用 var(--danger)，不再有第二个红');
ok(spHtml.includes('全选本页</button>\n      <button class="btn ghost" data-bulk="clear"') && !cssSrc.includes('.bulk-clear'),
   'T72 「取消选择」紧挨着全选，不再单独推到右边');
ok(cssSrc.includes('.bm-row.on'), 'T73 书签行选中也有整行高亮');

// 标签页主列表已改成「标签墙」：表格整体退场
ok(spHtml.includes('id="tagWall"') && spHtml.includes('class="tagwall-panel"') && !spHtml.includes('id="tagRows"'),
   'T74 标签页主列表是标签墙（旧表格已移除）');
ok(!cssSrc.includes('.tagtable'), 'T75 旧的表格样式已清干净');

// chip 内部件与兜底样式
ok(readFileSync('space/tags.js', 'utf8').includes("ck.className = 'bm-cb chip-ck'"), 'T76 chip 内复选框与表头同款');
ok(readFileSync('space/bookmarks.js', 'utf8').includes("cb.className = 'bm-cb'"), 'T77 书签行内复选框与表头同款');
ok(cssSrc.includes('.tagchip .chip-acts button.danger-text'), 'T78 chip 内危险操作有独立配色');
ok(cssSrc.includes('.tagchip input[type="checkbox"]'), 'T79 标签 chip 复选框有兜底样式');
ok(cssSrc.includes('.tagchip .chip-name') && cssSrc.includes('max-width: 220px'), 'T80 长标签名省略号截断，不撑破 chip');

// ---------------------------------------------------------------- 汇总








// T145：打开面板的入口在无 sidePanel 宿主时退化为独立小窗（Vivaldi / 部分 Chromium 分支）
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const pop = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  ok(bg.includes('function openPanelWindow()') && bg.includes("type: 'popup'") && bg.includes('width: 420'), 'T145a 独立小窗入口（popup 窗口 + 固定宽高）');
  ok(bg.indexOf('async function openPanelBestEffort()') > 0
     && bg.indexOf('chrome.sidePanel.open({ windowId: win.id })') > bg.indexOf('async function openPanelBestEffort()'), 'T145b 先试原生侧边栏');
  ok(bg.includes("console.warn('[TagMyBookmarks] 原生侧边栏不可用，改用独立窗口'") && bg.includes('await openPanelWindow();') && bg.includes("return 'window';"), 'T145c 侧边栏不可用不报错，退化小窗并回报 mode');
  ok(bg.includes("if (cmd === 'open-panel') {\n      await openPanelBestEffort();"), 'T145d 快捷键 ⌘⇧Y 也走统一入口（Vivaldi 里不再是死路）');
  ok(bg.includes("if (type === 'panel:open')") && bg.includes('mode: await openPanelBestEffort()'), 'T145e 前端统一入口 panel:open');
  ok(pop.includes("send({ type: 'panel:open' })") && !pop.includes('无法打开侧边栏，试试浏览器工具栏的侧边栏按钮'), 'T145f 弹窗按钮改走统一入口，去掉旧的失败提示');
}


// T146：侧边栏「目录模式」——全库按文件夹树铺开（文件夹在前、书签在后）
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(ph.includes('id="groupSeg"') && ph.includes('data-view="flat"') && ph.includes('data-view="dir"') && pn.includes("group: 'flat'"), 'T146a 操作带是「清单/目录」两段开关，默认平铺');
  ok(pn.includes("chrome.storage.local.set({ 'panel.group': app.group })") && pn.includes("chrome.storage.local.get('panel.group')"), 'T146b 显示方式只存本机、重开沿用');
  ok(pn.includes("const rows = app.allRows;") && pn.includes('if (app.foldersTree) renderTreeRows();'), 'T146c 目录模式渲染全库 + 文件夹树');
  ok(pn.includes('const PATH_SEP = String.fromCharCode(31);'), 'T146d 路径按后台 PATH_SEP 切（文件夹名里的 / 不算层级）');
  ok(pn.includes('function renderFolderNode(node)') && pn.includes('const rows = (app.rowsByParent && app.rowsByParent.get(id)) || [];'), 'T146e 按文件夹节点递归，书签按 parentId 归堆');
  ok(pn.indexOf('for (const child of node.children || []) renderFolderNode(child);')
     < pn.indexOf('const rows = (app.rowsByParent && app.rowsByParent.get(id)) || [];', pn.indexOf('function renderFolderNode(node)')), 'T146f 每个文件夹先列下级文件夹、再列自己的书签');
  ok(pn.includes("n.textContent = `${node.total ?? 0} 条`") && pn.includes('function toggleFolder(id)'), 'T146h 组头显示条数，点击折叠/展开');
  ok(pn.includes("+ (collapsed ? ' collapsed' : '')") && pn.includes('if (isGroupCollapsed(id)) return;'), 'T146i 折叠后不再渲染子文件夹与书签（含查询时的临时收起）');
  ok(pc.includes('.grp {') && pc.includes('.grp .grp-n {') && pc.includes('body[data-density="ultra"] .grp {'), 'T146j 组头样式含三档密度');
  ok(!pn.includes('renderGrouped(') && !pn.includes('renderGroupHead('), 'T146k 旧的平铺分组实现已完全移除（不并存两套渲染）');
}

// T147：目录模式 = 全量清单 + 查询只跳转（不过滤）
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(bg.includes("if (type === 'bookmarks:page' || type === 'bookmarks:all')") && bg.includes("const allMode = type === 'bookmarks:all';"), 'T147a 后台新增 bookmarks:all 通道');
  ok(bg.includes('const queryKeys = allMode ? null : await queryKeySet(msg.query);') && bg.includes("const limit = allMode ? 20000 :"), 'T147b 全量通道不套查询、上限放宽到 2 万');
  ok(bg.includes("const filter = allMode ? 'all'") && bg.includes("const q = allMode ? '' :") && bg.includes('const folderId = allMode ? null :'), 'T147c 全量通道不做筛选/不限定目录');
  ok(bg.includes("if (allMode || msg.sort === 'tree' || msg.sort === 'dir') {"), 'T147d 全量按书签树序（同目录书签相邻）');
  ok(pn.includes("send({ type: 'bookmarks:all', includePrivate: !!app.privView, onlyPrivate: !!app.privView })") && pn.includes('app.allRows = r.items || [];') && pn.includes("send({ type: 'folders:list', sidebar: true, includePrivate: !!app.privView, onlyPrivate: !!app.privView })"), 'T147e 一次取全库清单 + 文件夹树并缓存');
  ok(pn.includes("if (app.group === 'dir') await loadAllRows();") && pn.includes('jumpToFirstHit();'), 'T147f 每次查询后：先保全量、再跳转');
  ok(pn.includes('const hit = new Set(app.data.items.map((i) => i.key));')
     && pn.includes('if (!target || (r.seq ?? Infinity) < (target.seq ?? Infinity)) target = r;'), 'T147g 跳转目标 = 命中里树序最靠前的那一行');
  ok(pn.includes('function addWithAncestors(id, out)') && pn.includes('app.autoOpen = new Set();'), 'T147h 命中目录的祖先链由 autoOpen 临时展开（不写回手动折叠）');
  ok(pn.includes("row.scrollIntoView({ block: 'center' })") && !pn.includes("classList.add('flash')"), 'T147i 只滚到位置，着色由渲染层的命中集合负责');
  ok(pc.includes('.row.hit {') && pc.includes('.row.hit-in {'), 'T147j 命中与整枝命中两档着色样式');
  ok(pn.includes('`${app.allTotal} 条`') && !pn.includes('查询只跳转'), 'T147k 目录模式的条数是全部书签的物理条数');
}


// T148：目录模式的行必须能打开/改名/摘标签（全库行只有 id，没有 nodeIds）
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pn.includes('function nodeIdsOf(item)') && pn.includes('return item && item.id ? [item.id] : [];'), 'T148a 统一取节点 id：nodeIds 优先，退回单 id');
  ok(pn.includes('const id = nodeIdsOf(item)[0];') && pn.includes("else if (item.url) chrome.tabs.create({ url: item.url });"), 'T148b 单条打开走 nodeIdsOf，取不到就用网址兜底');
  ok(pn.includes('id: nodeIdsOf(item)[0], title: v'), 'T148c 右键重命名也走 nodeIdsOf');
  ok(pn.includes('ids: nodeIdsOf(item), tags: [tag]'), 'T148d chip 上的 × 摘标签也走 nodeIdsOf');
  ok(!pn.includes('item.nodeIds[0]') && !pn.includes('ids: item.nodeIds'), 'T148e 不再直接下标 nodeIds（目录模式下会是 undefined）');
  ok(pn.includes('function viewRows()') && pn.includes("if (app.group === 'dir') return app.allRows || [];"), 'T148f 当前视图行 = 目录模式全库 / 清单模式命中');
  ok(pn.includes('return viewRows().filter((i) => app.selected.has(rowKey(i)));'), 'T148g 选中项按当前视图算（否则批量动作对全库行无效）');
  ok(pn.includes('const items = viewRows();') && pn.includes('const total = viewRows().length;'), 'T148h 全选与计数按当前视图');
  ok(pn.includes("const aliveRows = app.group === 'dir' ? (app.allRows || []) : data.items;"), 'T148i 查询后清理选中不再误删全库里的勾选');
  ok(pn.includes('app.selected.clear(); // 换视图清空选择'), 'T148j 切换显示方式清空选择');
}


// T149：目录模式的四项增强（折叠全部 / 路径标签 / 文件夹在前+拖放 / 右键重命名）
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(ph.includes('id="foldBtn"'), 'T149a 操作带加「折叠全部 / 展开全部」按钮');
  ok(pn.includes("const anyOpen = ids.some((id) => !isGroupCollapsed(id));")
     && pn.includes('app.grpCollapsed = anyOpen ? new Set(ids) : new Set();'), 'T149b 一键：有展开就全折叠，全折叠就全展开');
  ok(pn.includes('app.autoOpen = anyOpen ? new Set() : new Set(ids);'), 'T149b2 查询期间只改临时展开集合，不动手动记忆');
  ok(pn.includes('function applyFoldBtn()') && pn.includes("const label = anyOpen ? '折叠全部' : '展开全部';") && pn.includes('btn.title = label;'), 'T149c 折叠按钮改成图标后，状态写在 tooltip/aria 里');
  ok(pn.includes('function folderLabel(node)') && pn.includes('String(node.path).split(PATH_SEP).join('), 'T149d 组头带完整路径（上级\\上级\\自己）');
  ok(pn.includes("name.textContent = node.title || '（未命名）';") && pn.includes('head.title = `${folderLabel(node)}'), 'T149e 组头行上只显示本级名，全路径放 tooltip');
  ok(pn.includes('for (const child of node.children || []) renderFolderNode(child);') && pn.includes('for (const row of rows) {') && pn.includes('listEl.append(li);'), 'T149f 文件夹在前、书签在后');
  ok(pn.includes('li.draggable = true;') && pn.includes("li.addEventListener('dragstart'") && pn.includes('app.dragKey = item.key;'), 'T149g 书签行可拖');
  ok(pn.includes("head.addEventListener('drop', async (e) => {") && pn.includes('await moveDragged({ parentId: id });'), 'T149h 拖到文件夹组头 = 移进该文件夹');
  ok(pn.includes('index: childFolderCount(pid) + Math.max(pos, 0)'), 'T149i 拖到某条书签上 = 插到它前面（index 扣掉子文件夹数）');
  ok(pn.includes("type: 'bookmarks:move'") && pn.includes('await refreshAll();'), 'T149j 移动走后台 bookmarks:move，成功后重取整份数据');
  ok(pn.includes("{ label: '重命名文件夹'") && pn.includes("await send({ type: 'node:rename', id: String(node.id), title: v });"), 'T149k 文件夹右键可重命名（走 node:rename）');
  ok(pn.includes("input.className = 'grp-rename'") && pc.includes('.grp-rename {') && pc.includes('.row.dragging {'), 'T149l 重命名输入框与拖动态样式');
  ok(!pn.includes("if (opened) {") && pn.includes('app.autoOpen = new Set();'), 'T149m 临时展开由渲染层统一处理，不再就地改折叠状态');
}


// T150：显示层从「书签栏」的内容起算（去掉未命名根与容器层），且不做层级缩进
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pn.includes('function buildDisplayTree()'), 'T150a 有独立的显示层构建，不改后台原始树');
  ok(pn.includes('app.transparentIds.add(cid);'), 'T150b 书签栏 / 其他书签这两层容器透明化');
  ok(pn.includes('for (const child of cont.children || []) {') && pn.includes('const node = cloneNode(child, 0, \'\');'), 'T150c 直接从容器孩子开始铺，depth 归零');
  ok(pn.includes("const path = n.title ? (parentPath ? `${parentPath}${PATH_SEP}${n.title}` : n.title) : parentPath;"), 'T150d 路径也从容器孩子起算（不再带书签栏前缀）');
  ok(pn.includes('app.looseRows = loose;') && pn.includes('if (app.transparentIds.has(pid) || !app.folderById.has(pid) || !seen.has(pid)) loose.push(row);'), 'T150e 容器直属书签收进 looseRows，不会凭空消失');
  ok(pn.includes('for (const node of app.displayNodes || []) renderFolderNode(node);') && pn.includes('for (const row of app.looseRows || []) listEl.append(renderRow(row));'), 'T150f 渲染顺序：显示层文件夹 → 容器直属书签');
  ok(pn.includes('head.style.paddingLeft = indentPx(node.depth);') && pn.includes('li.style.paddingLeft = indentPx(node.depth + 1);') && pn.includes('function indentPx(depth)'), 'T150g 组头与书签行都按 depth 缩进，书签再多一层');
  ok(pn.includes('app.foldIds = [];') && pn.includes('const ids = app.foldIds || [];') && pn.includes('const ids = app.foldIds;'), 'T150h 折叠全部的 id 只取显示层里的文件夹');
  ok(pn.includes('const containers = [];') && pn.includes('if (n.title) containers.push(n);')
    && pn.includes('else containers.push(...(n.children || []));'),
  'T150i 只透明化「书签栏 / 其他书签」这一层容器（无名根兼容下沉）');
  ok(!pn.includes('for (const root of app.foldersTree || []) {'),
  'T150j 不再连剥两层：曾把顶层目录当容器吃掉，导致下级目录平铺、顶层目录消失');
  ok(/node:rename[\s\S]{0,160}?await reloadRows\(\);/.test(pn),
  'T150k 改名后重取全库快照（目录模式的列表读 app.allRows，只调 run() 会被缓存挡住）');
  ok(/node:url[\s\S]{0,160}?await reloadRows\(\);/.test(pn),
  'T150l 改网址后重取全库快照');
  ok(/tags:remove', ids: nodeIdsOf\(item\)[\s\S]{0,220}?await reloadRows\(\);/.test(pn),
  'T150m 摘掉单个标签后重取全库快照（否则 chip 留在原地）');
  ok(/tags:add', ids: selectedIds\(\)[\s\S]{0,240}?await reloadRows\(\);/.test(pn),
  'T150n 输入框回车加标签后重取全库快照（曾提示成功但目录列表不动）');
  ok(/fake: true, slot \}\)/.test(pn) || /color: f\.color/.test(pn),
  'T150p 伪装按钮把配置里的颜色带进标签云');
  ok(pn.includes('(t.fake && resolveColorValue(t.color)) || colorFor(t.tag, app.colors)'),
  'T150q 伪装按钮优先用自己设的颜色，没设才按名字取色');
}


// T151：目录模式顶层目录组头变色（与下级区分）
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pn.includes("(node.depth === 0 ? ' grp-top' : '')"), 'T151a depth 0 的组头仍标 grp-top（仅加粗）');
  ok(pn.includes("const open = !collapsed && ((node.children || []).length > 0 || hasRows);"), 'T151b 只有展开且有内容的目录才亮');
  ok(pc.includes('.grp.grp-open {') && pc.includes('border-left: 2px solid color-mix(in srgb, var(--text-dim) 45%, transparent);'), 'T151c 展开态只给中性竖条（强调色不再表示"展开"）');
  ok(!pc.includes('.grp.grp-top {') || !pc.includes('.grp.grp-top .grp-n'), 'T151d 不再按层级无条件上色');
  ok(pc.includes('color-mix(in srgb'), 'T151d 底色用 accent 与 bg-soft 混色，深浅主题自适应');
  ok(pn.includes("+ (isHit ? ' grp-hit' : '')") && pn.includes('app.hitFolders.add(String(r.parentId'), 'T151e 命中所在目录才挂 grp-hit');
  ok(pc.includes('.grp.grp-hit {') && pc.includes('border-left: 2px solid var(--accent);'), 'T151f 命中目录用强调色竖条');
  ok(pn.includes("if (String(app.expr || '').trim() && data && data.items && data.items.length)"), 'T151g 空查询不算命中（否则满屏都是命中色）');
  ok(!pn.includes('if (app.hitFolders.size > 8) app.hitFolders.clear();'), 'T151h 取消 8 个目录的封顶（命中多少就亮多少）');
  ok(pn.includes('const isHit = !!((app.hitFolders && app.hitFolders.has(id))') && pn.includes('|| (app.hitDirs && app.hitDirs.has(id)));'), 'T151i 命中目录与被 @点名的目录都亮（不再要求必须展开）');
}


// T152：目录模式的全库行必须走真实树（排除目录里的书签也要出现）
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(bg.includes('function allTreeRows(skipIds)') && bg.includes('})(rawTree);'), 'T152a 新增 allTreeRows：递归真实树组行');
  ok(bg.includes('const parsed = parseTitle(n.title || \'\');') && bg.includes('tags: tagsOf(key, parsed),'), 'T152b 行内的标题/标签从书签题解出，不依赖索引');
  ok(bg.includes('allTreeRows(skip)') && bg.includes('rows.push(...all.filter((r) => (hidden ? !hidden.has(r.key) : true) && (onlyPrivate ? onlyPrivate.has(r.key) : true)));') && bg.includes('cAll = rows.length;'), 'T152c allMode 直接吃真实树的行与计数');
  ok(bg.includes("} else if (folderId) {") && bg.includes('} else for (const [key, nodes] of index.keyToNodes) {'), 'T152d 索引循环只在非 allMode 分支里跑');
  ok(bg.includes('if (trashNow) skip.add(String(trashNow.id));'), 'T152e 回收站与配置目录不进目录模式');
  ok(pn.includes("send({ type: 'bookmarks:all', includePrivate: !!app.privView, onlyPrivate: !!app.privView })"), 'T152f 侧边栏仍走同一个 bookmarks:all 通道');
}


// T153：目录模式的"跳转"只在用户改查询时发生，删除/移动后的重查不再乱跳
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pn.includes('jumpOnce: true,'), 'T153a app 里加一次性跳转标记');
  ok(pn.includes('const doJump = app.jumpOnce;\n    app.jumpOnce = false;\n    if (doJump) jumpToFirstHit();'), 'T153b run() 只在标记为真时跳，用完立刻清');
  ok(pn.includes("app.filterText = cur ? cur.token.replace(/^[@#]/, '') : '';") && pn.includes("app.jumpOnce = true;\n    clearTimeout(typing);"), 'T153c 打字改查询时置位');
  ok(pn.includes("qEl.value = insertTag(qEl.value, tag, mode, prefix);\n  app.pageLimit = 1000;\n  app.jumpOnce = true;"), 'T153d 点标签 chip 写查询时置位');
  ok(pn.includes("app.jumpOnce = true; // 切进目录模式时按当前查询跳一次"), 'T153e 切进目录模式时跳一次');
  ok(!/async function refreshAll\(\)[\s\S]{0,200}jumpOnce = true/.test(pn), 'T153f 拖放/删除后的 refreshAll 不置位');
}

// T154：目录模式的勾选按「书签节点」而不是「网址」，勾一条只删那一条
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pn.includes('function rowKey(item) {'), 'T154a 新增 rowKey：行的选择身份');
  ok(pn.includes("return app.group === 'dir' ? `d:${item.id}` : `k:${item.key}`;"), 'T154b 目录模式按节点 id、清单模式按 URL key');
  ok(pn.includes("(app.selected.has(rowKey(item)) ? ' selected' : '')") && pn.includes('pick.checked = app.selected.has(rowKey(item));'), 'T154c 选中态与复选框都用 rowKey 判定');
  ok(pn.includes('if (on) app.selected.add(rowKey(item));') && pn.includes('else app.selected.delete(rowKey(item));'), 'T154d 勾选写入/移除也走 rowKey');
  ok(pn.includes('items.forEach((i) => app.selected.add(rowKey(i)));'), 'T154e 全选按行身份，不是按网址');
  ok(pn.includes('const alive = new Set(aliveRows.map((i) => rowKey(i)));'), 'T154f 查询后清理失效选择也按 rowKey 对齐');
  ok(pn.includes('return viewRows().filter((i) => app.selected.has(rowKey(i)));'), 'T154g selectedItems 按 rowKey 取行，重复网址不再连带');
  ok(!pn.includes('app.selected.has(item.key)') && !pn.includes('app.selected.add(item.key)'), 'T154h 旧的按 key 勾选彻底移除');
}

// T155：普通标签云加「全部书签」虚线标签
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(pn.includes("allBtn.textContent = allTotal ? `全部书签 ${allTotal}` : '全部书签';"), 'T155a 标签文字为「全部书签 N」');
  ok(pn.includes("allBtn.className = 'tag virtual' + (hasTag(qEl.value, '全部书签', '') ? ' active' : '');") && pn.includes("allBtn.style.color = '#8a8f98';"), 'T155b 复用「未打标签」的虚线外观');
  ok(pn.includes(".tag.virtual.active { background: transparent;") || readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8').includes('.tag.virtual.active { background: transparent;'), 'T155h 选中态用实线边框，不再是实心填充（字不再消失）');
  ok(pn.indexOf("`未打标签 ${untaggedTotal}`") < pn.indexOf('allBtn.textContent ='), 'T155f 与「未打标签」相邻（排在它后面一段）');
  ok(pn.indexOf('cloudEl.append(allBtn);') > pn.indexOf("btn.addEventListener('click', () => applyTag('未打标签', 'only'));"), 'T155g 渲染位置紧挨未打标签，不再排在云首');
  ok(pn.includes('const allTotal = (data.counts && data.counts.all) || 0;'), 'T155c 计数取 counts.all');
  ok(pn.includes("applyTag('全部书签', 'only'); // 写纯文本「全部书签」，不带 #") && pn.includes("qEl.value.trim() === '全部书签'"), 'T155d 点它写纯文本「全部书签」，再点一次取消');
  ok(bg.includes('counts: { all: visibleAll, untagged: visibleUntagged },'), 'T155e query 回包补 counts.all');
}

// T156：空查询 = 全部书签（含未打标签）
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bg.includes('const taggedKeys = new Set(index.allKeys);') && bg.includes('for (const k of index.untaggedKeys) taggedKeys.delete(k);'), 'T156a 默认空查询仍只算已打标签');
  ok(bg.includes(': (onlyPrivate ? new Set(onlyPrivate) : new Set(opts.includeUntagged ? index.allKeys : taggedKeys));'), 'T156b includeUntagged 时才把未打标签算进来');
  ok(bg.includes("includeUntagged: !!msg.includeUntagged"), 'T156d query 通道透传 includeUntagged');
  ok(bg.includes('counts: { all: visibleAll, untagged: visibleUntagged },'), 'T156c counts 同时给全部与未打标签');
}

// T157：列表不再固定 1000 条（可「显示更多」），标签框没勾选时不吞输入
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(bg.includes('const LIMIT = Math.min(Math.max(Number(opts.limit) || 1000, 1), 20000);'), 'T157a doQuery 的 limit 可传、上限 2 万');
  ok(bg.includes('limit: msg.limit,'), 'T157b query 通道透传 limit');
  ok(pn.includes('pageLimit: 1000,') && pn.includes("limit: app.group === 'dir' ? 20000 : app.pageLimit,"), 'T157c 侧边栏按页取数（目录模式直接 2 万）');
  ok(pn.includes('if (data.truncated) {') && pn.includes('app.pendingLoad = true;'), 'T157d 截断时标记 pendingLoad');
  ok(pn.includes("listEl.addEventListener('scroll'") && pn.includes('app.pageLimit += 1000;'), 'T157h 滚到底自动 +1000 并保持滚动位置');
  ok(pc.includes('.load-more {') && !pn.includes("显示更多"), 'T157e 滚到底自动加载（无按钮）');
  ok(pn.includes("toast('先勾选书签，再加标签', true);") && pn.includes('if (!app.selected.size) {'), 'T157f 没勾选时按 Enter 不吃掉输入');
  ok(pn.includes('app.pageLimit = 1000;'), 'T157g 改查询/清空后回到第一页');
}

// T158：#全部书签 虚拟标签 / 滚动加载 / 右键编辑网址
{
  const q = readFileSync(new URL('../lib/query.js', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok((q.match(/k === '全部书签'/g) || []).length >= 2, 'T158a tag 与 tagOnly 都认 #全部书签');
  ok(q.includes('if (k === \'全部书签\' || k === \'all\') {\n          return new Set(index.allKeys);'), 'T158b 求值 = 全部键（含未打标签）');
  ok(pn.includes("applyTag('全部书签', 'only');") && pn.includes("hasTag(qEl.value, '全部书签', '')"), 'T158c chip 往框里写纯文本「全部书签」并按它回显选中态');
  ok(!pn.includes("qEl.value.trim() === '#全部书签'"), 'T158h 再点取消时按纯文本比对');
  ok(bg.includes("if (type === 'node:url')") && bg.includes("if (!node.url) return { error: '文件夹不能改网址' };"), 'T158d node:url 通道 + 文件夹拦截');
  ok(bg.includes("['http:', 'https:', 'ftp:', 'file:', 'chrome:', 'chrome-extension:', 'edge:', 'about:']"), 'T158e 只放行常见协议');
  ok(pn.includes("function editRowUrl(li, item)") && pn.includes("{ label: '编辑网址', run: () => editRowUrl(li, item) }"), 'T158f 右键菜单 + 行内编辑');
  ok(pn.includes("await send({ type: 'node:url', id: nodeIdsOf(item)[0], url: v });"), 'T158g 行内编辑走 node:url');
  ok(!pn.includes('modal-mask') && !pc.includes('.modal-mask'), 'T158i 弹窗相关代码已移除');
}

// T159：管理页右键「打开/编辑网址」、管理页书签抽屉按 tagKey 取行
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const tg = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const sc = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm.includes('const ids = selected.size ? [...selected] : [row.id];'), 'T159a 有勾选时右键打开 = 整个选中集');
  ok(bm.includes("{ label: '打开', run: () => openRow(row) }"), 'T159b 打开走 openRow');
  ok(bm.includes("{ label: '编辑网址', run: () => editUrlRow(line, row) }") && bm.includes('function editUrlRow(line, row)'), 'T159c 管理页书签可改网址');
  ok(bm.includes("await send({ type: 'node:url', id: row.id, url: v });"), 'T159d 改网址走后端通道');
  ok(sc.includes('.bm-url-edit {'), 'T159e 行内编辑网址的样式');
  ok(bg.includes("if (type === 'dir:rows')") && bg.includes('index.dirTagToKeys.get(key)'), 'T159f 新增 dir:rows 通道（按 tagKey 取行）');
  ok(tg.includes("await send({ type: 'dir:rows', key: dirKey })") && tg.includes('openDrawer(t.tag, true, t.key)'), 'T159g 目录标签点击按 key 打开抽屉，不再靠 @名 查询');
  ok(tg.includes("{ label: '编辑网址', run: () => editDrawerUrl(li, item) }") && tg.includes('function editDrawerUrl(li, item)'), 'T159h 抽屉里右键也能编辑网址');
  ok(tg.includes('openDrawer(drawerTag, drawerIsDir, drawerDirKey)'), 'T159i 刷新抽屉时保留 dirKey');
}

// T160：名称搜索也自动展开；命中词着色
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const sc = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm.includes('if (!st.query && !st.text) return;'), 'T160a 文本搜索也会自动展开命中目录');
  ok(bm.includes('function matchTerms()') && bm.includes("String(st.text || '')"), 'T160b 匹配词同时取查询表达式与文本搜索');
  ok(bm.includes('function paintMatch(el, text)') && bm.includes('paintMatch(t, row.title || row.url);'), 'T160c 标题按命中词着色');
  ok(bm.includes('paintMatch(u, row.url);'), 'T160d 网址行也着色（只命中网址时看得出来）');
  ok(bm.includes('if (last && a <= last[1]) last[1] = Math.max(last[1], b);'), 'T160e 多个词的重叠区间会合并');
  ok(sc.includes('.bm-hit { color: var(--accent); font-weight: 600; }'), 'T160f 命中词样式');
}

// T161：云区定高（自适应 + 可拖）、矮屏 chip 小一档
{
  const html = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(html.includes('id="cloudArea"') && html.includes('id="cloudSplit"'), 'T161a 两朵云包进 cloud-area，后面跟分隔条');
  const areaAt = html.indexOf('<div id="cloudArea" class="cloud-area">');
  const dirAt = html.indexOf('id="dirCloud"');
  const splitAt = html.indexOf('<div id="cloudSplit"');
  ok(areaAt > -1 && dirAt > areaAt && splitAt > dirAt, 'T161b 云区把两朵云整体包住，分隔条在云区外');
  ok(pc.includes('.cloud-area {') && pc.includes('height: var(--cloud-space, 44vh);'), 'T161c 云区高度走 CSS 变量');
  ok(pc.includes('.cloud-area .pane { flex: 1 1 0; min-height: 0; overflow: hidden; }'), 'T161d 两朵云在云区里可滚动（具体高度由 JS 分，不再 CSS 对半）');
  ok(pn.includes('function listMetrics()') && pn.includes('m.H - m.chrome - m.reserve - 2'), 'T161e 列表保底行数这条底线还在用');
  ok(pn.includes("const LIST_ROWS_KEY = 'panel.listRows';") && pn.includes('chrome.storage.local.set({ [LIST_ROWS_KEY]: app.listRows })'), 'T161f 拖出来的保底行数存本机');
  ok(pn.includes("split.addEventListener('dblclick'") && pn.includes('app.listRows = LIST_ROWS_DEFAULT'), 'T161g 双击恢复保底 6 行');
  ok(pc.includes('@media (max-height: 1100px) {') && pc.includes('.cloud .tag { font-size: 11px;'), 'T161h 矮屏云里 chip 自动 11px');
  ok(pc.includes('.cloud-area .dir-pane.off { flex: 0 0 auto; }'), 'T161i 目录栏关掉时只留标题行');
}

// T162：云区空间分配——列表 6 行保底 / 云自适应 / 瀑布式收缩
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pn.includes('function paneContentHeight(pane)') && pn.includes('el.getBoundingClientRect().bottom - cTop + padB'), 'T162a 用 chip 底边量内容真实高度（容器偏高/偏矮都不影响）');
  ok(pn.includes('const rows = Math.max(1, count ? Math.min(want, count) : want);') && pn.includes('reserve += measured[i] || rowH;'), 'T162b 保底高度按真实行逐条累加，行数按数据条数收（不足 N 条就少留）');
  ok(pn.includes('let total = Math.max(Math.min(88, needSum), Math.min(needSum, capLive));') && !pn.includes('Math.max(88, Math.min(needSum, capLive))') && pn.includes('const capByList = Math.max(96, m.H - m.chrome - m.reserve - 2);'), 'T162c 云区随标签数量自适应，只受"列表保底行数"约束；88 下限不得超过内容高度（否则筛选后留白）');
  ok(/\.cloud-area \{[^}]*min-height: 0;/.test(readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8')) && !readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8').includes('min-height: 88px'), 'T162c3 CSS 云区最小高度不再写死 88px（否则 JS 算得再准也会被撑出空白）');
  ok(pn.includes('const over = cloud.scrollHeight - cloud.clientHeight;') && pn.includes('const give = Math.min(over + 1, surplus);'), 'T162c2 第二遍实测：谁在滚就补谁的，不靠测量精确');
  ok(pn.includes('`${Math.round(total + offH)}px`'), 'T162d 云区总高是唯一真值（含关掉那栏的标题行），先定总高再分两朵');
  ok(pn.includes('function allocateCloudHeights(needs, budget)') && pn.includes('const fair = Math.floor(Math.max(0, left) / Math.max(1, rem));'), 'T162e 瀑布式分配：短的先拿够自己需要的，余量留给下一朵（不同时缩）');
  ok(pn.includes('Math.max(Math.min(needs[i], fair), Math.min(needs[i], 60))'), 'T162f 每朵 60px 保底（标题行 + 两行 chip）');
  ok(pn.includes('let over = out.reduce((a, b) => a + b, 0) - budget;'), 'T162g 保底吃穿预算时从最高的那朵往回夺，加总不会超');
  ok(pn.includes("if (p.classList.contains('off')) {") && pn.includes("p.style.height = '';"), 'T162h 关掉的栏不参与竞争、不被拉高');
  ok(pn.includes('const LIST_ROWS_DEFAULT = 6;') && pn.includes('const LIST_ROWS_MIN = 2;'), 'T162m 默认/复位都是 6 行，拖动可临时压到 2 行');
  ok(pn.includes('function scheduleCloudLayout()') && pn.includes('requestAnimationFrame'), 'T162i 渲染后合并到下一帧重排，避免抖动');
  ok(pn.includes('scheduleCloudLayout();\n    toast('), 'T162j 双击恢复默认后也重排');
  ok(!pn.includes('defaultCloudSpace'), 'T162k 去掉旧的 44vh/52% 双口径默认值，只有一条算法');
  ok(pn.includes('const rows = Math.round(drag.rows - (e.clientY - drag.y) / Math.max(24, m.rowH));'), 'T162l 拖动按整行改保底行数，不写死像素高度');
}

// T163：矮屏密集化——标题栏收窄、云内 chip 间距收紧
{
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pc.includes('.bar {') && pc.includes('padding: 0 6px;'), 'T163a 顶部标题栏不留上下内边距（高度靠按钮撑）');
  ok(pc.includes('.icon {') && pc.includes('width: 27px; height: 27px;') && pc.includes('.icon svg { width: 17px; height: 17px; }'), 'T163b 顶栏按钮放大到 27px，顶条高度不变');
  ok(pc.includes('display: flex; flex-wrap: wrap; gap: 3px 5px;'), 'T163c 云里 chip 上下 3px / 左右 5px');
  ok(pc.includes('padding: 1px 10px 6px;'), 'T163d 云容器底部留白收窄');
  ok(pc.includes('padding: 3px 10px 2px;'), 'T163e 云标题行上下收窄');
  ok(pc.includes('@media (max-height: 860px)'), 'T163f 更矮的面板再降一档 chip 尺寸（780 高左右能看到更多行）');
}

// T164：操作带瘦身——动作收进"勾选才出现"的浮条
{
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(ph.includes('id="bulkFloat"') && !ph.includes('class="bulk-float" hidden'), 'T164a 动作行不再默认隐藏：固定并进同一行，免得高度一跳一跳');
  const bulkAt = ph.indexOf('id="bulk"');
  const floatAt = ph.indexOf('id="bulkFloat"');
  ok(bulkAt > -1 && floatAt > bulkAt, 'T164b 浮条在操作带之后');
  ok((ph.slice(bulkAt, floatAt).match(/data-act="untag"/g) || []).length === 0, 'T164c 摘/清空/打开/删除已从常驻操作带移出');
  ok(ph.slice(floatAt).includes('data-act="untag"') && ph.slice(floatAt).includes('data-act="delete"'), 'T164d 动作都在浮条里');
  ok(pj.includes('if (float && float.hidden) float.hidden = false;'), 'T164e 不按选中数隐藏动作行，只有历史遗留的 hidden 会被清掉');
  ok(pj.includes('bulkEl.addEventListener(\'click\', onBulkClick);')
     && pj.includes("floatEl.addEventListener('click', onBulkClick)") === false,
     'T164f 浮条按钮靠冒泡走同一套 bulkAction（只绑一次，避免一次点击执行两遍）');
  ok(pj.includes("if (act === 'unselect')"), 'T164g 浮条上的 × 清空选择');
  ok(pc.includes('.bulk-float {') && pc.includes('flex: 1 1 auto; min-width: 0;') && !pc.includes('position: absolute; left: 50%'), 'T164h 动作行与全选框同一行（不再占满一行、也不悬浮）');
  ok(pc.includes('display: flex; align-items: center; gap: 4px;'), 'T164i 动作行横排一行');
  ok(pc.includes('.bulk-float[hidden]') === false && !pc.includes('has-sel'), 'T164j 不再需要给列表补底部留白');
  const f = ph.indexOf('id="bulkFloat"');
  ok(f > 0 && ph.indexOf('id="tagInput"') > f && ph.indexOf('data-act="add"') > ph.indexOf('id="tagInput"') && ph.indexOf('data-act="untag"') > ph.indexOf('data-act="add"'), 'T164k 输入框和"加"放进勾选后才出现的动作行，排在"摘"之前');
  ok(pc.includes('.bulk-float .bulk-tagwrap { flex: 1 1 60px; min-width: 0; }') && pc.includes('.bulk input[type="text"] {\n  flex: 1 1 60px; min-width: 0;'), 'T164l 输入框最小宽度归零，占位文案允许被截断');
}

// T181：条数进顶栏 + 视图设置收进 ⋯ + 操作带并成一行
{
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');

  const barAt = ph.indexOf('class="bar"');
  const bulkAt = ph.indexOf('id="bulk"');
  ok(ph.indexOf('id="count"') > barAt && ph.indexOf('id="count"') < bulkAt, 'T181a 条数不再是操作带里的一项，搬进顶栏');
  ok(ph.indexOf('id="densityBtn"') > barAt && !ph.includes('id="viewMenu"'), 'T181b 行密度直接当图标放顶栏，不再收进 ⋯ 浮层');
  const menuAt = ph.indexOf('id="viewMenu"');
  ok(ph.indexOf('id="densityBtn"') > menuAt && ph.indexOf('id="groupSeg"') > bulkAt && ph.indexOf('id="foldBtn"') > bulkAt, 'T181c 只有行密度留在 ⋯ 里，显示方式与折叠回到列表上方的操作带');
  ok(ph.slice(bulkAt).includes('data-act="add"') && ph.slice(bulkAt).includes('data-act="delete"'), 'T181d 操作带只留全选与标签动作');
  ok(ph.indexOf('id="bulkFloat"') > bulkAt && !ph.slice(bulkAt, ph.indexOf('id="bulkFloat"')).includes('bulk-sep'), 'T181e 动作行紧接全选框，去掉了分隔线与中间那串数字');

  ok(pc.includes('display: flex; flex-wrap: nowrap;') || pc.includes('flex-wrap: nowrap'), 'T181f 操作带强制一行（nowrap），不再靠换行溢出');
  ok(pc.includes('.density-btn {') && pc.includes('.density-btn svg {'), 'T181g 密度按钮是图标按钮，尺寸跟其它顶栏图标一致');
  ok(pc.includes('.seg {') && pc.includes('.seg-btn.on {'), 'T181h 显示方式是两段开关，当前那段有底色');
  ok(pc.includes('.icon-btn {') && pc.includes('.icon-btn.armed {'), 'T181i 批量动作是图标按钮，上膛时能撑成"确认"两字');
  ok(pj.includes('const ACT_ICON = {') && pj.includes('function paintAct(btn, act, armed)') && pj.includes("btn.innerHTML = armed && arm ? '确认' : ACT_ICON[act];"), 'T181j 图标有唯一来源，上膛/收起都走 paintAct');
  ok(pj.includes('const ACT_LABEL = {') && pj.includes("add: '加标签'") && pj.includes("open: '打开书签'"), 'T181o 五个动作各有常驻名字：加/打开没有上膛文案，不能去 ARM_TEXT 里取（曾在 boot 里炸）');
  ok(pj.includes('const arm = ARM_TEXT[act];') && pj.includes('armed && arm ? arm[1] : (ACT_LABEL[act] || act)'), 'T181p paintAct 对没有 ARM_TEXT 的动作兜住，不再 undefined[1]');

  ok(!pj.includes('function bindViewMenu()') && !pj.includes('id="viewMenu"'), 'T181k ⋯ 浮层整套拆掉，没有残留的开关函数');
  ok(pj.includes('const DENSITY_ICON = {') && pj.includes('btn.innerHTML = DENSITY_ICON[app.density]'), 'T181l 三档密度各一张图标，按钮画的就是当前档位');
  ok(pj.includes('Number.isFinite(data.nodes) ? data.nodes : (data.total || 0)'), 'T181m 平铺模式的条数优先用物理节点数，不为 0 才退回去重行数');
  ok((() => {
    const tags = [];
    const lines = pc.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('[data-density') && lines[i].includes('.tag')) tags.push(lines[i].trim());
    }
    return tags.length === 0;
  })(), 'T181s 密度不碰标签 chip：云里标签大小只跟面板高度走，和目录标签同一套');
  ok(pc.includes('  font-size: 12px;\n  line-height: 1.45;') && pc.includes('  min-height: 20px;'), 'T181t 标签 chip 的度量是写死的 12px/20px，不随密度档位变');
  ok(bg.includes('nodes: nodeCount') && bg.includes('nodeCount += (index.keyToNodes.get(k) || []).length'), 'T181n 后台把命中网址展开成书签节点计数，回给前端 nodes');
}

// T166：概览页的求打赏区块（两张本地静态收款码，不联网、不换功能）
{
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const sc = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  const inView = sp.indexOf('id="view-overview"') < sp.indexOf('id="rewardSec"')
    && sp.indexOf('id="rewardSec"') < sp.indexOf('id="view-tags"');
  ok(inView, 'T166a 求打赏只在概览视图内（其他页不出现）');
  ok(sp.includes('src="assets/reward-wechat.png"') && sp.includes('src="assets/reward-alipay.png"'), 'T166b 微信 + 支付宝两张码都放上');
  ok(existsSync(new URL('../space/assets/reward-wechat.png', import.meta.url))
    && existsSync(new URL('../space/assets/reward-alipay.png', import.meta.url)), 'T166c 两张码是仓库里的本地图片，扩展不因此联网');
  ok(sc.includes('.reward-code img {') && sc.includes('width: 172px;') && sc.includes('background: #fff;'), 'T166d 码位固定 172px 白底，深浅主题都能扫');
}

// T167：GitHub 入口三处（manifest 官方字段 / 顶栏 / 打赏块尾部），都指同一个仓库
{
  const mf = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const REPO = 'https://github.com/vivikuyo/tagmybookmarks';
  ok(mf.homepage_url === REPO, 'T167a manifest 的 homepage_url 指向仓库（扩展详情页的"主页"）');
  const links = [...sp.matchAll(/href="(https:\/\/github\.com\/vivikuyo\/tagmybookmarks)"/g)].map((m) => m.index);
  ok(links.length >= 2, 'T167b 顶栏 + 打赏块尾部都有 GitHub 入口');
  ok(sp.includes('class="btn ghost" href="https://github.com/vivikuyo/tagmybookmarks"'), 'T167c 顶栏是按钮样式的常驻入口');
  ok(sp.includes('class="reward-src"') && sp.includes('rel="noopener"'), 'T167d 打赏块尾部一行小字，外链带 noopener');
}

// T182：三个界面的产品名统一为 TagMyBookmarks；TagSpace 只作为数据目录/文件名保留
{
  const pu = readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const sp2 = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  ok(pu.includes('<span class="brand">Tag<span>MyBookmarks</span></span>'), 'T182a 弹窗标题是 TagMyBookmarks');
  ok(ph.includes('<div class="brand">Tag<span>MyBookmarks</span></div>'), 'T182b 侧边栏标题是 TagMyBookmarks');
  ok(sp2.includes('<h1>TagMyBookmarks<span id="appVer"'), 'T182c 管理台标题是 TagMyBookmarks，后面跟版本号槽');
}

// T183：查询分成两格 + 打标签输入框弹出已有标签
{
  const pu = readFileSync(new URL('../sidepanel/panel.html', import.meta.url), 'utf8');
  const pjs = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc2 = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok((pu.match(/<div class="q-cell">/g) || []).length === 2 && pu.includes('id="qText"') && pu.includes('id="btnTextClear"'), 'T183a 查询分成两格：左边 #q 标签条件，右边 #qText 标题网址文字');
  ok(pu.includes('id="tagMenu"') && pc2.includes('.tag-menu {') && pc2.includes('.tag-menu .tm-tag'), 'T183b 打标签输入框带一个候选浮框');
  ok(pjs.includes('function buildExpr()') && pjs.includes('return tags ? `${tags} ${text}` : text;') && pjs.includes("'?\"'"), 'T183c 两格拼成一条查询：文字整句加引号，空格不当并列词');
  ok(pjs.includes('function renderTagMenu(list)') && pjs.includes('function insertMenuTag(tag)') && pjs.includes('function openTagMenu()'), 'T183d 候选框按输入过滤、点一下填进输入框');
}

// T168：页脚那句"这三个文件只存全局配置"只在配置页显示，其他页只留通用那句
{
  const sp = readFileSync(new URL('../space/space.html', import.meta.url), 'utf8');
  const sj = readFileSync(new URL('../space/space.js', import.meta.url), 'utf8');
  const foot = sp.slice(sp.indexOf('<footer class="foot">'), sp.indexOf('</footer>'));
  ok(foot.includes('id="footCfg"') && foot.includes('hidden'), 'T168a 配置专属那句默认收起');
  ok(foot.includes('标签写在每条书签标题里') && !foot.includes('这里只是给全局配置用的三个文件'), 'T168b 通用那句不再背配置页的解释');
  ok(sj.includes("if (footCfg) footCfg.hidden = name !== 'config';"), 'T168c 切视图时按 name 开关（只有 config 显示）');
}

// T169：侧边栏入口必须能在 Chrome 里真正打开（手势 + 右键菜单）
{
  const mf = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const pp = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(mf.side_panel && mf.side_panel.default_path === 'sidepanel/panel.html', 'T169a manifest 声明了 side_panel');
  ok(mf.permissions.includes('sidePanel') && mf.permissions.includes('contextMenus'), 'T169b sidePanel + contextMenus 权限都在');
  ok(pp.includes('chrome.sidePanel.open({ windowId: win.id })'), 'T169c 弹窗在用户手势里直接开侧栏（不经后台转发）');
  ok(bg.includes("contexts: ['action']") && bg.includes("'在侧边栏中打开'"), 'T169d 工具栏图标右键有侧栏入口');
}

// T170：目录模式的状态行去噪 + 命中行常亮 + 目录 chip 与同名标签可区分
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(!pj.includes('查询只跳转'), 'T170a 状态行不再带「查询只跳转」');
  ok(pj.includes('`${app.allTotal} 条`') && !pj.includes('查询只跳转'), 'T170b 目录模式只报总条数（物理书签条数，不按网址去重）');
  ok(pc.includes('.row.hit {') && !pc.includes('hitFlash'), 'T170c 命中改成静态着色，不再有闪烁动画');
  ok(!pj.includes("classList.add('flash')"), 'T170d 跳转不再自己挂闪烁类');
  ok(!pj.includes("at.className = 'at'"), 'T170e chip 不再带 @ 前缀（符号只写进查询框）');
  ok(pj.includes("btn.append(name, c)"), 'T170f chip 只渲染名字与计数');
}

// T171：同名标签与同名目录在两朵云里必须可区分（标签加 #，目录加 @）
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(!pj.includes('dirKeys'), 'T171a 标签云不再按同名做前缀区分');
  ok(!pj.includes("hash.className = 'hash'"), 'T171b 同名标签 chip 不再加 # ');
  ok(!pj.includes('dirKeys.has'), 'T171c 前缀分支已整段移除');
}

// T172：目录模式的命中着色与「只展开命中目录」
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pj.includes("if (!String(app.expr || '').trim()) return;"), 'T172a 空查询不跳转（不再莫名其妙着色）');
  ok(pj.includes('app.hitKeys = new Set();') && pj.includes('app.hitDirs = new Set();'), 'T172b 命中书签与命中目录两套集合');
  ok(pj.includes('function addSubtreeIds(id, out)'), 'T172c @目录 命中算整枝（含子目录）');
  ok(pj.includes('function isGroupCollapsed(id)') && pj.includes('if (app.autoOpen) return !app.autoOpen.has(key);'), 'T172d 查询非空时只展开命中目录，其余临时收起');
  ok(pj.includes('for (const id of app.hitFolders) addWithAncestors(id, app.autoOpen);'), 'T172e 命中行的目录与祖先链一起展开');
  ok(pj.includes("(hit ? ' hit' : inHitBranch ? ' hit-in' : '')"), 'T172f 行分两档着色：直接命中 / 整枝内');
  ok(pc.includes('.row.hit {') && pc.includes('.row.hit-in {') && pc.includes('.grp-hit'), 'T172g 行与目录组头都有着色');
  ok(pj.includes('|| (app.hitDirs && app.hitDirs.has(id)));'), 'T172h 被 @点名的目录组头也亮');
  ok(!pj.includes('所选不同枝，交集为空'), 'T172i 不再提示「所选不同枝，交集为空」');
  ok(!pj.includes('if (app.grpCollapsed.has(key)) return true;'), 'T173a 查询期间手动折叠记忆不再压过临时展开');
// T173：查询期间折叠状态只认临时展开集合（否则折叠过就再也打不开）
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pj.includes("if (app.grpCollapsed.has(key)) return true;") === false
     && pj.includes('if (app.autoOpen) return !app.autoOpen.has(key);'),
     'T173b 目录收起判断：有查询看 autoOpen，无查询看 grpCollapsed');
  ok(pj.includes('if (collapsedNow) app.autoOpen.add(key);')
     && pj.includes('else app.autoOpen.delete(key);'),
     'T173c 查询期间手动点组头只改临时集合，能正常展开/收起');
  ok(pj.includes('app.autoOpen = anyOpen ? new Set() : new Set(ids);'),
     'T173d 一键折叠/展开在查询期间作用于 foldIds 全集（含子目录）');
  ok(pj.includes("app.autoOpen = null;"), 'T173e 空查询把临时集合清掉，回到手动展开状态');
}

// T174：摘标签也要二次确认（批量「摘」+ 行内 chip 的 ×）
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pj.includes("untag: ['摘', '确认摘掉？']"), 'T174a 批量「摘」进了就地二次确认表');
  ok(pj.includes("if (act === 'untag' && !armOrConfirm(act, btn)) return;"), 'T174b 批量「摘」先校验标签名再上膛，取消不清空输入框');
  ok(pj.includes("x.textContent = '确认';") && pj.includes('armTimer = setTimeout(resetChip, 3000);'), 'T174c 行内 chip 的 × 点一次变「确认」，3 秒自动复位');
  ok(pj.includes("chip.classList.add('armed');") && pc.includes('.chip.armed'), 'T174d 上膛的 chip 有独立配色');
  ok(pj.includes('resetChip()') && pj.includes("await send({ type: 'tags:remove'"), 'T174e 只有第二次点击才真的摘');
}

// T175：一次点击不能被自己确认掉（否则二次确认形同虚设）
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pj.includes("if (Date.now() - (app.armedAt || 0) < 300)"), 'T175a 上膛后 300ms 内的重复事件当作同一次点击，仍要求再点');
  ok(pj.includes('app.armedAt = Date.now();'), 'T175b 上膛时记时间戳');
  ok(pj.includes("['清空', '确认清空？']"), 'T175c 清空本来就有二次确认（浮条上「清空」= 摘掉全部标签，不是取消选择）');
}

// T176：关掉的栏（取消勾选「启用目录标签」）不许被云区高度裁掉
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pj.includes('const offH = panes'), 'T176a 云区高度把「只剩标题行」的栏也算进去');
  ok(pj.includes('.filter((p) => p.classList.contains(\'off\'))'), 'T176b 只统计被关掉的那栏');
  ok(pj.includes('`${Math.round(total + offH)}px`'), 'T176c 区总高 = 开着的栏 + 关着的标题行');
  ok(pj.includes('const capLive = Math.max(60, capByList - offH);'), 'T176d 给列表的保底预算要把标题行扣掉');
}

// T177：目录组头的勾选框——勾上等于选中这一枝的书签
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pj.includes('app.subtreeKeys = new Map();') && pj.includes('arr.push(k);'), 'T177a 先按目录建一棵「这一枝有哪些书签行」的索引');
  ok(pj.includes("cb.className = 'grp-cb';") && pj.includes('勾选这个目录（含子目录与 ${branch.length - 1} 个下级对象）'), 'T177b 组头有复选框，带说明');
  ok(pj.includes('function branchKeys(id)') && pj.includes('setBranchSelected(id, cb.checked);'), 'T177c 勾一个目录 = 整枝（自己 + 子目录 + 书签）一起选/一起取消');
  ok(pj.includes('勾选这个空目录——删除会把它移到回收站'), 'T177d 空目录也能勾（删除 = 整枝移进回收站）');
  ok(pj.includes('function syncRowHighlights()') && pj.includes('li.dataset.rowKey = rowKey(item);'), 'T177e 勾选后只改行高亮，不重建列表（滚动不跳）');
  ok(pj.includes('head.append(cb, caret, name, n);'), 'T177f 勾选框排在箭头之前');
  ok(pc.includes('.grp-cb {'), 'T177g 勾选框有独立样式');
  ok(pj.includes('const folderKey = (id) => `f:${String(id ?? \'\')}`;'), 'T177h 目录用 f:<id> 单独记选中态，不和书签的行键混用');
  ok(pj.includes('function selectedFolderIds()') && pj.includes("startsWith('f:')"), 'T177i 取选中目录时把目录和书签分开');
  ok(pj.includes('function resolveTargets(opts = {})') && pj.includes('const { folders, bookmarks } = deletableTargets();'), 'T177j 删除发最小集：整枝勾中的目录 + 其余勾中的书签，避免同一枝被搬两次');
  ok(pc.includes('.grp.on {'), 'T177k 勾中的目录行整行着色');
  ok(pj.includes("'选中的都是空目录：没有可加标签的书签'") && pj.includes("'选中的都是空目录：没有可摘标签的书签'"), 'T177l 只勾空目录时点标签操作有明确提示，不是没反应');
  ok(pj.includes('async function reloadRows()') && pj.includes('await reloadRows();'), 'T177m 打标签/删除后丢掉全库快照重取，标签才会立刻出现在书签行上');
  ok(pj.includes('for (const fid of app.folderById.keys()) alive.add(folderKey(fid));'), 'T177n 跑查询时不会顺手把勾选的目录清掉');
  ok(pj.includes("bulkCountEl.textContent = dirs ? `已选 ${marks} 条 + ${dirs} 个目录` :"), 'T177o 已选计数把书签条数和目录个数拆开显示');
  ok(pj.includes("for (const head of listEl.querySelectorAll('.grp')) {") && pj.includes('if (head.dataset.folder) app.selected.add(folderKey(head.dataset.folder));'), 'T177p 全选也勾上当前列表里的目录（不越界到看不见的目录）');
  ok(pj.includes('toastSel(dirs ?') && !pj.includes('toastSel(dir ?'), 'T177q 报数用的是算出来的 dirs，不是没定义的 dir（曾把侧栏点崩）');
  ok(pj.includes("const pick = li.querySelector('input.pick');") && pj.includes('pick.checked = on;'), 'T177r 级联选中时行内复选框跟着勾，不只有底色');
}

// T178：目录展开箭头要看得见
{
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pc.includes('.grp .grp-caret::before'), 'T178a 三角改用 CSS 几何图形画，不依赖字体字形');
  ok(pc.includes('border-left: var(--caret-w) solid currentColor;') && pc.includes('border-top: calc(var(--caret-h) / 2) solid transparent;'), 'T178b 三角宽高走变量，用主色 currentColor');
  ok(pc.includes('body { --caret-w: 6px; --caret-h: 10px; --caret-box: 14px; }'), 'T178c 标准密度：三角 6×10、盒 14');
  ok(pc.includes('body[data-density="compact"] { --caret-w: 5px; --caret-h: 8px; --caret-box: 13px; }'), 'T178d 紧凑密度：三角 5×8、盒 13');
  ok(pc.includes('body[data-density="ultra"] { --caret-w: 4px; --caret-h: 7px; --caret-box: 12px; }'), 'T178e 极简密度：三角 4×7、盒 12');
  ok(pc.includes('.grp:not(.collapsed) .grp-caret::before { transform: translate(-50%, -50%) rotate(90deg); }'), 'T178c 展开时转 90°');
  ok(pj.includes('caret.textContent = \'\';'), 'T178e 不再塞字体字符（字形不居中才是错行的根）');
  ok(pc.includes('align-items: center; gap: 5px; min-height: 24px;'), 'T178d 组头与箭头纵向居中对齐，行高不再被撑大');
  ok(pc.includes('.grp.grp-open .grp-caret { color: var(--accent); }'), 'T178c 展开的目录箭头用强调色');
}

}

// T165：点 @目录 chip 跳转时优先落在"那个目录里的那一份"（同 URL 多处收藏不再跳错目录）
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  ok(pj.includes("splitTagInput, normalizeTagOrNull, tagKey"), 'T165a tagKey 复用 lib 口径（小写归一）');
  ok(pj.includes('function folderNameKeys(parentId)') && pj.includes('app.folderParent.get(pid)'), 'T165b 沿目录链逐级取上级文件夹名');
  ok(pj.includes('function rowInQueryDirs(row, dirs)') && pj.includes('folderNameKeys(row.parentId).some((k) => dirs.has(k))'), 'T165c 判断这行是否真在某目录里');
  const jump = pj.slice(pj.indexOf('function jumpToFirstHit()'), pj.indexOf('function renderList()'));
  ok(jump.includes('const dirs = new Set((app.data.queryDirs || []).filter(Boolean));') && jump.includes('const near = dirs.size ? picks.filter((r) => rowInQueryDirs(r, dirs)) : [];') && jump.includes('const pool = near.length ? near : picks;'), 'T165d 有 @目录 时先在同目录副本里挑，再按树序取最靠前');
}
// T184：关闭行内加标签编辑时只撤编辑控件，不能把整个标签格删掉
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(!/editor\.box\.remove\(\)/.test(bm), 'T184a 关闭编辑不删除标签格');
  ok(/editor\.input\.remove\(\);\s*editor\.tip\.remove\(\);\s*editor\.sug\.remove\(\)/.test(bm), 'T184b 逐个撤掉输入框/提示/推荐');
  ok(bm.includes('editor = { row, input, box, sug, tip };'), 'T184c 编辑态保存提示节点');
}

// T185：书签行内加标签候选改为侧栏同款彩色胶囊浮层
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../space/space.css', import.meta.url), 'utf8');
  ok(bm.includes('document.body.append(sug)'), 'T185a 候选浮层挂到 body，避免被行单元格裁掉');
  ok(bm.includes('function placeTagPop') && bm.includes('pop.style.left'), 'T185b 按输入框位置 fixed 定位');
  ok(bm.includes('b.style.color = colorFor(t.tag, colors)'), 'T185c 候选按标签配色显示');
  ok(bm.includes("b.title = `${t.tag} · ${t.count} 条`"), 'T185d 候选带全库标签条数');
  ok(css.includes('position: fixed; z-index: 250;') && css.includes('.bm-sug-item .c'), 'T185e 浮层与胶囊计数样式');
}

// T186：批量加标签输入框也使用同款彩色胶囊候选浮层
{
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(bm.includes('function renderBulkSug') && bm.includes("bulkSug.id = 'bmTagSuggest'"), 'T186a 批量输入框有独立候选浮层');
  ok(bm.includes("bmTags.addEventListener('focus', renderBulkSug)") && bm.includes("bmTags.addEventListener('input', renderBulkSug)"), 'T186b 聚焦和输入都刷新候选');
  ok(bm.includes('input.value = head + sep + quoteTag(t.tag)') && bm.includes("input.dispatchEvent(new Event('input'"), 'T186c 点候选替换当前词并填回输入框');
  ok(bm.includes('function bulkTagNeedle') && bm.includes('allTagList\n    .filter'), 'T186d 按最后一个词过滤全库标签');
}

// T187：侧边栏文件夹右键「添加当前页到此目录」
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  const mf = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  ok(mf.permissions.includes('tabs'), 'T187a manifest 增加 tabs，跨标签页能读当前页 URL');
  ok(pn.includes("label: '添加当前页到此目录'"), 'T187b 文件夹右键菜单有添加入口');
  ok(pn.includes('function activeBrowserTab') && pn.includes("windowTypes: ['normal']"), 'T187c 只取普通浏览器窗口的活动标签页');
  ok(pn.includes('function pageUrlAllowed') && pn.includes("u.protocol === 'http:'"), 'T187d 只允许 http/https/file');
  ok(pn.includes('skipDuplicate: true'), 'T187e 创建时带同目录去重开关');
  ok(bg.includes('if (msg.skipDuplicate)') && bg.includes('existed: true'), 'T187f 后台同目录同网址返回 existed，不再创建');
  ok(pc.includes('.ctx-menu button:disabled'), 'T187g 不可收藏时菜单项置灰');
}

// T188：推荐标签功能整体移除；弹窗与书签行内的候选都改为全库标签过滤
{
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const pp = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  const ph = readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../popup/popup.css', import.meta.url), 'utf8');
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  ok(!bg.includes('suggestTagsFor') && !bg.includes("type === 'suggest:tags'"), 'T188a 后台推荐接口已删');
  ok(!pp.includes('renderSuggest') && !ph.includes('sugBox'), 'T188b 弹窗「推荐」一栏已删');
  ok(!bm.includes("type: 'suggest:tags'"), 'T188c 书签行内候选不再依赖推荐');
  ok(ph.includes('id="tagMenu" class="tag-menu"'), 'T188d 弹窗标签输入框有候选面板');
  ok(pp.includes('allTagList = st.tags || []') && pp.includes('function renderTagMenu') && pp.includes('function menuNeedle'), 'T188e 弹窗候选取全库标签并按最后一个词过滤');
  ok(pp.includes("const skip = new Set([...page.tags, ...tagsFromInput(tagInput.value)]"), 'T188f 本页已有和已填入的标签不重复出现');
  ok(pp.includes("tagInput.addEventListener('focus', openTagMenu)") && pp.includes("tagInput.addEventListener('input'") && pp.includes('renderTagMenu();'), 'T188g 聚焦与输入都刷新候选');
  ok(pp.includes('function moveMenu') && pp.includes('insertMenuTag(rows[menuIdx].querySelector'), 'T188h 支持 ↑↓ 选择、Enter 填入');
  ok(pp.includes("if (e.key === 'Escape' && tagMenuEl && !tagMenuEl.hidden)") && pp.includes('closeTagMenu();'), 'T188i Esc 先收候选');
  ok(pp.includes('b.style.color = colorFor(t.tag, colors)') && pc.includes('.tm-tag.active'), 'T188j 候选按标签配色，带键盘选中态');
  ok(/\.tag-menu \{\s*margin: 0 10px 8px;\s*max-height: 120px;/.test(pc), 'T188k 候选随内容排布并限高，弹窗不超 600px');
}

// T189：所有标签候选面板按剩余空间定高——放得下就整列展开，不出滚动条
{
  const pn = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pp = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  const bm = readFileSync(new URL('../space/bookmarks.js', import.meta.url), 'utf8');
  const tg = readFileSync(new URL('../space/tags.js', import.meta.url), 'utf8');
  ok(pn.includes('function fitTagMenu') && pn.includes("tagMenuEl.style.maxHeight = 'none'") && pn.includes("tagMenuEl.style.maxHeight = `${Math.max(60, Math.floor(below))}px`"), 'T189a 侧边栏候选按输入框到窗口底部的剩余空间限高');
  ok(pn.includes('natural <= below || below >= above') && pn.includes('- Math.min(natural, above) - 4'), 'T189b 下方放不下且上方更宽敞时翻到输入框上方');
  ok(/function renderTagMenu\(list\) \{\s*try \{\s*paintTagMenu\(list\);\s*\} finally \{\s*fitTagMenu\(\);/.test(pn), 'T189c 每次重画候选后重新定高');
  ok(pn.includes("window.addEventListener('resize', fitTagMenu)") && pn.includes("suggestEl.style.maxHeight = `${Math.max(60"), 'T189d 窗口缩放时重算；查询补全列表同口径');
  ok(pp.includes('const POPUP_MAX = 600') && pp.includes("el.id === 'toast' || el.hidden") && pp.includes('tagMenuEl.style.maxHeight = `${Math.max(60, Math.floor(avail))}px`'), 'T189e 弹窗候选按 600px 上限减去上下控件后的剩余空间限高');
  ok(/function placeTagPop\(pop, input\) \{[\s\S]*pop\.style\.maxHeight = 'none';[\s\S]*natural <= below \|\| below >= above/.test(bm) && !bm.includes('const h = 224'), 'T189f 书签页行内/批量候选不再写死 224px');
  ok(tg.includes('box.style.maxHeight = `${Math.max(60, Math.floor(below))}px`'), 'T189g 隐私标签候选同口径');
}

// T190：工具栏弹窗「收藏到」换成可搜索的目录面板
{
  const ph = readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  const pj = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../popup/popup.css', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(ph.includes('id="destPick"') && ph.includes('id="destPage"') && ph.includes('id="destSearch"') && ph.includes('id="destList"') && ph.includes('id="destBack"'), 'T190a 收藏位置是按钮，点开进第二页（带返回、搜索、列表）');
  ok(!ph.includes('<select id="destSelect"') && !pj.includes('destSelect'), 'T190b 原生 select 整套撤掉');
  ok(pj.includes('function renderDestList()') && pj.includes('function pickDest(id)') && pj.includes('function openDest()') && pj.includes('function markText(text, words)'), 'T190c 渲染/选中/展开/高亮四个函数都在');
  ok(pj.includes("words.every((w) => (f.hay || '').includes(w))") && pj.includes("`${segs.join(' / ')} ${n.title || ''}`.toLowerCase()"), 'T190d 搜索按名字和整条路径匹配，空格分词取交集');
  ok(pj.includes("destSearch.addEventListener('keydown'") && pj.includes("moveDest(e.key === 'ArrowDown' ? 1 : -1)")
    && /if \(f\) \{\s*pickDest\(f\.id\);/.test(pj), 'T190e 方向键移动、回车落第一个（没有匹配时回车改成开新建行）');
  ok(ph.includes('<div id="mainView"') && pj.includes('mainView.hidden = true;') && pj.includes('mainView.hidden = false;') && pj.includes('destPage.hidden = false;'), 'T190f 第二页切换只藏主视图，不重建 DOM：已输入的标签和改过的名称都不会丢');
  ok(!pc.includes('can-pick') && !ph.includes('dest-grow') && !pj.includes('can-pick'), 'T190k 撤掉常驻撑高，「收藏到」不再被弹性空白推到最底');
  ok(pc.includes('max-height: 500px') && !pc.includes('body.picking') && !pj.includes('picking') && !pc.includes('.dest-panel'), 'T190l 列表按 600 上限封顶，浮层与撑高那套全部拆掉');

// T191：收藏到上移到第一行、名称网址可编辑、去提示、新文案
{
  const ph = readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  const pj = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  ok(ph.indexOf('id="destRow"') < ph.indexOf('id="ptitle"') && ph.indexOf('id="pcoll"') < ph.indexOf('id="btnSpace"') && ph.indexOf('id="pcoll"') < ph.indexOf('</header>'), 'T191a 「收藏到」在标题上方，状态挪到顶栏设置按钮左侧');
  ok(ph.includes('<input id="ptitle"') && ph.includes('<input id="purl"') && pj.includes('ptitleInput.readOnly = false') && pj.includes('savePageTitle'), 'T191b 名称/网址是输入框，已收藏时也能改');
  ok(pj.includes('function collectTarget()') && pj.includes('const target = collectTarget();') && pj.includes('page.url = target.url;'), 'T191c 收藏用输入框里的值，收藏后状态查询跟着改过的网址走');
  ok(pj.includes('if (pageDirty) return;') && pj.includes('pageDirty = true;'), 'T191d 手改过的名称/网址不被刷新覆盖');
  ok(!ph.includes('先收藏，才能挂标签') && !pj.includes('先收藏，才能挂标签') && !ph.includes('id="hint"'), 'T191e 去掉底部「先收藏，才能挂标签」');
  ok(ph.includes('placeholder="用「，」或「空格」分隔，带空格的 Tag 加「“”」。"') && !ph.includes('hint-line'), 'T191f 提示并入输入框 placeholder，底部那行撤掉');
  ok(pj.includes('box.hidden = !page.collected;') && !pj.includes('这个页面还没被收藏'), 'T191g 未收藏时不再重复一句状态');
  ok(ph.includes('id="destHead"') && pj.includes("destHead.addEventListener('click', closeDest)"), 'T191h 目录页顶部整条都是返回热区');
  ok(ph.includes('hidden>收藏</button>') && pc.includes('.foot .btn { flex: 1 1 auto; width: 100%; }'), 'T191i 底部按钮改叫「收藏」并铺满整条');
}

// T192：已收藏页面就地编辑——多位置列表、改名改网址、移动目录、删某一条
{
  const ph = readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  const pj = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../popup/popup.css', import.meta.url), 'utf8');
  const bg = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bg.includes('places: recs.map((r) => ({ id: r.id, parentId: r.parentId, path: r.path, title: r.text, url: r.url }))'), 'T192a page:info 把每个收藏位置单独带回来');
  ok(bg.includes('inboxId: await ensureInbox()'), 'T192b folders:list 顺带给出收件箱 id，移动到收件箱不用再猜');
  ok(ph.includes('<div id="places" class="places" hidden></div>') && ph.indexOf('id="places"') < ph.indexOf('id="tags"'), 'T192c 收藏位置列表在标签上方');
  ok(pj.includes('function renderPlaces()') && pj.includes('function selectPlace(id)') && pj.includes('row.dataset.active'), 'T192d 位置逐条列出，点一条切到那一条上编辑');
  ok(pj.includes('async function savePageTitle()') && pj.includes("send({ type: 'node:rename', id: p.id, title })") && pj.includes("send({ type: 'node:url', id: p.id, url })"), 'T192e 名称/网址改的是选中的那一条');
  ok(pj.includes("send({ type: 'bookmarks:move', ids: [p.id], parentId })"), 'T192f 已收藏时点目录是移动这一条，不动默认落点');
  ok(pj.includes('async function deletePlace(id)') && pj.includes("send({ type: 'delete', ids: [id] })") && pj.includes('r.needTrash'), 'T192g 每条位置都能删，没回收站就提示');
  ok(pj.includes("cap.textContent = page.collected ? '移动到' : '收藏到'"), 'T192h 已收藏时这一行文案变「移动到」');
  ok(pc.includes('.places {') && pc.includes('max-height: 108px') && pc.includes('.place-row[data-active]'), 'T192i 位置列表限高滚动，选中的那条高亮');
  ok(pj.includes('if (!page.collected || n < 2)') && pj.includes('还收在另外') && pj.includes('placesOpen = false'), 'T192j 只收一处时不出现位置块，多收才给一行「还收在另外 N 个目录」，默认折叠');
  ok(pj.includes("page.places.length > 1 ? `已收藏（${page.places.length} 处）` : '已收藏'"), 'T192k 顶栏只收一处就写「已收藏」，不拿位置数占位');
  ok(pj.includes("send({ type: 'tags:remove', ids: page.ids"), 'T192l 标签增删仍作用于整页（标签是网址级）');
  ok(pj.includes("btnCollect.textContent = page.collected ? '取消收藏' : '收藏'"), 'T192m 底栏按钮随状态换文案：未收藏「收藏」，已收藏「取消收藏」');
  ok(pj.includes('if (page.collected) {\n    const p = currentPlace();') && pj.includes('await deletePlace(p.id)'), 'T192n 已收藏时那颗按钮走删除当前这一条（进回收站）');
  ok(pc.includes('.btn.danger { color: #d9534f; }'), 'T192o 取消收藏用红字，和普通按钮区分开');
  ok(ph.includes('id="btnUndo"') && ph.indexOf('id="btnUndo"') < ph.indexOf('id="pcoll"'), 'T192p 「撤销修改」在已收藏状态左边，改动后才出现');
  ok(pj.includes('function takeBaseline()') && pj.includes('function hasEdits()') && pj.includes('b.hidden = !hasEdits()'), 'T192q 打开弹窗时记一份原样，改了之后才把按钮亮出来');
  ok(pj.includes("send({ type: 'node:url', id: b.id, url: b.url })") && pj.includes("send({ type: 'node:rename', id: b.id, title: b.title })") && pj.includes("send({ type: 'bookmarks:move', ids: [b.id], parentId: b.parentId })"), 'T192r 撤销按网址→名称→目录逐条还原');
  ok(pj.includes("send({ type: 'tags:clear', ids })") && pj.includes("baseline.tags.length") && pj.includes("'已经退回打开时的样子'"), 'T192s 标签清掉再补回打开时那套，还原后给提示');
  ok(bg.includes('const byId = String(msg.id || \'\');') && bg.includes('anchored: true'), 'T192t page:info 支持按单条 id 查，改完网址还能接着改这一条');
  ok(pj.includes('anchorId = p.id;') && pj.includes('? \'已改指向\''), 'T192u 改网址后不退回「未收藏」，改成钉在这一条上，顶栏写「已改指向」');
  ok(ph.includes('id="btnBack"') && pj.includes("back.hidden = !anchorId"), 'T192v 单条模式底栏多一颗「回到本页」');
  ok(pj.includes("anchorId = ''; // 网址改回去了，这条重新挂回本页"), 'T192w 撤销修改把网址改回去后，这一条重新挂回本页');
}

  ok(pj.includes("destId = saved && foldersFlat.some((f) => f.id === saved) ? saved : ''") && pj.includes('parentId: destId || undefined,'), 'T190g 落点记住上次选择，收藏时用这个目录');
  ok(pc.includes('min-height: 22px') && pc.includes('font-size: 10.5px') && pc.includes('.dest-parent') && pc.includes('.dest-cnt'), 'T190h 目录行压到 22px、父路径和条数降到 10.5px，一屏多塞几行');
  ok(!pc.includes('.dest {'), 'T190i 旧 select 样式清掉');
  ok(bg.includes('if (!depth && !node.title) {') && bg.includes('out.push(...build(node.children, 0, parentPath));'), 'T190j 无名根节点展开成孩子，不再出现「空名 + 全部书签」的一行');
}

// ---------------------------------------------------------------- 侧栏目录模式：默认收起 + 右键剪贴板
{
  const pj = readFileSync(new URL('../sidepanel/panel.js', import.meta.url), 'utf8');
  const pc = readFileSync(new URL('../sidepanel/panel.css', import.meta.url), 'utf8');
  ok(pj.includes('dirOpen: new Set(),') && pj.includes('空 = 全部收起'), 'T193a 目录模式默认全部收起：只记「已展开」的目录');
  ok(pj.includes("if (app.group === 'dir') return !app.dirOpen.has(key);"), 'T193b 目录模式反过来判断折叠，空集合就是折叠');
  ok(pj.includes('} else if (app.group === \'dir\') {\n    if (app.dirOpen.has(key)) app.dirOpen.delete(key);'), 'T193c 点组头在目录模式下改的是展开集合');
  ok(pj.includes('} else if (app.group === \'dir\') {\n      app.dirOpen = anyOpen ? new Set() : new Set(ids);'), 'T193d 「折叠全部/展开全部」在目录模式下作用在展开集合上');
  ok(pj.includes("{ label: '新建子文件夹', run: () => openNewFolderRow(head, node) }"), 'T193e 目录组头右键第一项是新建子文件夹');
  ok(pj.includes("const t = ctxTargets(folderKey(id), { folders: [id] });") && pj.includes("{ label: ctxLabel('复制', t), run: () => copyTarget(t) }") && pj.includes("{ label: ctxLabel('剪切', t), run: () => cutTarget(t) }"), 'T193f 目录整棵能复制、能剪切，勾了多项目录时作用于整份勾选');
  ok(pj.includes("label: '粘贴到这里',") && pj.includes('disabled: !clip,') && pj.includes('title: clipHint(),'), 'T193g 剪贴板空时「粘贴到这里」置灰并说明原因');
  ok(pj.includes("label: ctxLabel('删除（移入回收站）', t), danger: true, run: () => deleteNow(t.folders, t.bookmarks) }"), 'T193h 目录也能直接右键删除（进回收站），勾选时删整份勾选');
  ok(pj.includes("const one = ids.slice(0, 1);") && pj.includes("const t = ctxTargets(rowKey(item), { bookmarks: one });"), 'T193i 书签行右键：没勾选时复制/剪切只取代表那一条，勾了就是整份勾选');
  ok(pj.includes("{ label: ctxLabel('复制', t), run: () => copyTarget(t) }") && pj.includes("{ label: ctxLabel('剪切', t), run: () => cutTarget(t) }") && pj.includes("{ label: '复制网址', run: () => copyUrl(item.url) }"), 'T193j 书签行右键有复制、剪切、复制网址');
  ok(pj.includes('function ctxTargets(hitKey, single)') && pj.includes('app.selected.size > 1 && app.selected.has(String(hitKey))'), 'T193r 勾选模式下右键勾中的行，作用对象是整份勾选（和资源管理器一致）');
  ok(pj.includes('function clipTargets()') && pj.includes('if (r.url && seenUrl.has(r.url)) continue;'), 'T193s 勾选多条进剪贴板时同一网址只留一条，粘过去不会凭空多副本');
  ok(pj.includes('function clipSummary(t)') && pj.includes('个目录（含 ${inner} 个子目录）'), 'T193t 菜单直接写清楚搬什么：目录带「含 N 个子目录」，书签报条数');
  ok(pj.includes('function ctxCoveredItem(t, modal)') && pj.includes('随上级一起移动'), 'T193w 勾了父目录时，菜单开头点明有几个子目录已随它一起走（否则看着像只认了 1 个）');
  ok(pj.includes("const t = ctxTargets(rowKey(item), { bookmarks: one });") && pj.includes('run: () => (t.multi ? deleteNow(t.folders, t.bookmarks) : deleteNow([], ids))'), 'T193u 勾选多条时右键删除删的是整份勾选，不是光标那一条');
  ok(pj.includes("chrome.storage.local.set({ 'panel.clip': clip })") && pj.includes("await chrome.storage.local.get(['panel.expr', 'panel.text', 'panel.clip'])"), 'T193k 剪贴板落盘，关掉侧栏再打开还在');
  ok(pj.includes('已复制 ${n} 项，到目录模式右键目录粘贴') && pj.includes('已剪切 ${n} 项，到目录模式右键目录粘贴'), 'T193l 复制的提示告诉用户去哪粘');
  ok(pj.includes("await send({ type: 'bookmarks:paste', targetId: folderId, clip })"), 'T193m 粘贴走后台 bookmarks:paste，复用原有复制/剪切逻辑');
  ok(pj.includes("if (mode === 'cut') setClip(null);") && pj.includes('剪切是一次性的，粘完就清'), 'T193n 剪切粘完即清空，不会粘出两份');
  ok(pj.includes('deleteNow(t.folders, t.bookmarks)') && pj.includes("await send({ type: 'delete', ids: folders.concat(bookmarks) })"), 'T193o 删除仍走回收站那条链路');
  const bg2 = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  ok(bg2.includes("if (mode === 'copy') {\n      // 复制书签（标题带标签后缀，粘出来标签就在）"), 'T193v 剪切粘贴不会先复制一份再挪（否则粘出来是双份）');
  ok(pj.includes("await send({ type: 'folder:create', parentId: String(node.id), title })") || pj.includes("type: 'folder:create'"), 'T193p 新建子文件夹沿用后台 folder:create');
  ok(pj.includes('dragFolder: null,') && pj.includes('head.draggable = true;') && pj.includes("head.addEventListener('dragstart', (e) => {"), 'T193x 目录组头自己也能拖（以前只有书签行 draggable）');
  ok(pj.includes('function folderIsInside(id, ancestor)') && pj.includes('不能把目录拖进它自己或它的子目录'), 'T193y 拖目录时挡住「拖进自己 / 自己的子目录」，并说明原因');
  ok(pj.includes("if (folderId) {") && pj.includes("await send({ type: 'bookmarks:move', ids: [folderId], parentId"), 'T193z 拖目录走 bookmarks:move，整棵搬进目标目录');
  ok(pc.includes('.grp.dragging { opacity: .45; }'), 'T193aa 拖目录时原位置变淡，看得出正在拖哪个');
  ok(pj.includes('const full = (fid) => branchKeys(fid).every((k) => app.selected.has(k));') && pj.includes('if (full(fid)) {'), 'T193ab 整枝都勾着的目录才整棵发出去；勾了一半的目录本身不发');
  ok(pj.includes('if (app.selected.has(folderKey(cid))) visit(cid);') && pj.includes('pushRows((app.rowsByParent && app.rowsByParent.get(String(fid))) || []);'), 'T193ac 取消下级真的生效：只往下取勾中的子目录和直属书签，取消的那枝跳过');
  ok(pj.includes('function deletableTargets() {') && pj.includes('return resolveTargets({ allInstances: true });') && pj.includes('return resolveTargets();'), 'T193ad 删除算全部位置、复制剪切只取代表那一条，共用同一套勾选解析');
  ok(pc.includes('.grp-new {') && pc.includes('.grp-new-name') && pc.includes('.grp-new-ok') && pc.includes('.grp-new-no'), 'T193q 就地新建那一行有样式，纯鼠标可点');
}

console.log(`\n通过 ${pass} 项`);
if (failures.length) {
  console.log(`失败 ${failures.length} 项：\n`);
  for (const f of failures) console.log(' ✗ ' + f + '\n');
  process.exit(1);
}
console.log('全部通过 ✓');
