# Edge 加载项商店 · 提交材料

配套包：`TagMyBookmarks-1.0.10.zip`（仓库 `dist/` 下，已被 gitignore）
商店图片：`store/assets/`（logo-300.png / promo-440x280.png / promo-1400x560.png）
隐私政策：`PRIVACY.md`（仓库根目录）

提交入口：https://partner.microsoft.com/dashboard/microsoftedge

---

## 1. 基本信息

| 字段 | 内容 |
| --- | --- |
| 扩展名称（取自 manifest，只读） | TagMyBookmarks |
| 简短说明（取自 manifest `description`） | 中文：书签标签化管理：布尔标签查询、相关标签收窄，标签写在标题里，随浏览器同步。<br>英文：Tag-based bookmark manager: boolean tag queries, related-tag narrowing. Tags live in the bookmark title and sync with the browser. |
| 类别 | 生产力 / Productivity（次选：开发者工具不合适，不要选） |
| 网站 | https://github.com/vivikuyo/tagmybookmarks |
| 支持联系方式 | https://github.com/vivikuyo/tagmybookmarks/issues |
| 隐私政策 URL | https://github.com/vivikuyo/tagmybookmarks/blob/main/PRIVACY.md |
| 成人内容 | 否 |

> 简短说明来自 manifest，改了要重新打包再传。提交前如需改文案，改 `_locales/<语言>/messages.json` 的 `appDesc`（上限 132 字符），manifest 里只留 `__MSG_appDesc__` 占位。

**语言（i18n，1.0.9 起）**

包里现在带 `_locales/en` 与 `_locales/zh_CN`，`default_locale` 为 `en`。Edge 只认包里声明的语言，所以：

- 包里没有 `_locales` 时，后台只能识别出 English (United States)，`Add a language` 下拉是灰的，加不了中文——没有 locale 时只能上英文商店页。
- 1.0.10 传上去之后，语言表里会出现 **English (United States)** 和 **中文（中国）** 两份，各自独立填详情。
- 中文那份：详细描述用第 2 节的中文，徽标、小磁贴、大磁贴、截图都可以用「Duplicate … for all languages」一键复制，不用重传。
- 短说明不用手填，两份各取自己语言的 `appDesc`。

---

## 2. 详细描述 · 中文（zh-CN）

书签收得多了，问题不在“存”，在“找”。文件夹只能给一条书签安排一个位置，可你真正记得的往往是“这条是给谁的、干什么用的”——那是标签能回答的问题。TagMyBookmarks 把标签直接写进书签标题末尾，因此标签跟着浏览器账号同步走，不依赖任何服务器。

主要功能：

一、标签写在标题里
标签以 `[标签名]` 的形式追加在书签标题末尾，原标题保留在 `[标签名]` 之前。这意味着标签不是某个数据库里的私有字段，而是书签本身的一部分：浏览器自带书签管理器能看到，换浏览器、换电脑、导出 HTML 都带着走。标签支持颜色，颜色作为配置的一部分单独存放。

二、侧边栏查询
点击工具栏图标或在侧边栏打开面板，上方是两个查询框：左侧写标签和目录条件，支持布尔组合（与、或、排除），右侧搜标题和网址。中间是“相关标签”和“目录”两块，点一下即可把条件加进查询，用来一步步收窄范围。下方列表可在“清单”和“目录”两种视图之间切换，目录视图按文件夹分组铺开，支持拖放移动；勾选支持整枝文件夹，可批量加标签、摘标签、清空标签、复制、剪切、粘贴、删除，改动数据的按钮需要点两次确认。

三、工具栏弹窗
在任意页面点扩展图标，弹窗显示这一页的名称和网址，写标签、选目录后一键收藏。已收藏的页面再次打开弹窗，可以直接改名称、改网址、换目录、加摘标签；同一个网址被收在多个目录时，会提示“还收在另外 N 个目录”，点开逐条列出，可选中某一条单独修改，也可删掉其中重复的一条（进回收站，可恢复）。改完不满意，顶栏的“撤销修改”一键退回刚打开弹窗时的样子。

四、全页管理台
管理台用于批量整理：概览页给出书签数、网址数、标签数、未打标签数，并做 15 类健康检查，其中 6 类可一键修复；标签页可重命名、合并、删除标签，执行前说明影响条数与预计耗时；书签页是文件夹树双栏视图，支持复制、剪切、粘贴、回收站与撤销；配置页管理颜色、偏好、别名与目录标签。

五、可选隐私组
如果有些书签不想在侧边栏被顺手看到，可在管理台把标签或整个目录放进隐私组，侧边栏就不再显示这些内容。进入隐私视图需要按配置好的顺序点三个伪装按钮。说明白一点：它只挡侧边栏这一处，不加密、不改标题，浏览器书签管理器和同步仍是全量——挡的是顺手看一眼的人，不是加密。

六、其他
地址栏输入 `tb` 加标签可直接跳转到筛选结果；快捷键 `Ctrl/Cmd+Shift+Y` 打开侧边栏，`Ctrl/Cmd+Shift+E` 打开管理台；文件夹右键菜单可把当前页直接收藏到该目录，同一目录内相同网址不会重复创建。

关于数据：本扩展没有服务器，不收集、不上传任何数据，全部读写都在你本机的浏览器书签与本地存储里完成。

---

## 3. Details · English (en-US)

*(Partner Center 要求 en-US 的说明与徽标；直接复制这段)*

Bookmarks are easy to save and hard to find. A folder gives each bookmark exactly one home, but what you actually remember is what the page was for — and that is what tags are good at. TagMyBookmarks writes tags into the bookmark title itself, so your tags travel with your browser account instead of living in someone else's database.

**Tags live in the title.** Each tag is appended to the bookmark title as `[tag]`, with your original title kept in front of it. The tags are therefore part of the bookmarks, not a private field in an extension database: the browser's own bookmark manager shows them, and they follow you across browsers, machines, and HTML exports.

**Side panel search.** Two query boxes at the top: tags and folder conditions on the left with boolean combination (and / or / exclude), free-text over titles and URLs on the right. A "related tags" block and a folder block let you narrow the result one click at a time. The list below switches between a flat view and a folder view, supports drag and drop, and lets you select a whole folder branch to tag, untag, clear tags, copy, cut, paste, or delete in bulk — data-changing buttons ask for a second click.

**Toolbar popup.** Click the icon on any page to see its title and URL, type tags, pick a folder, and save it in one go. On a page that is already saved, the popup edits the existing bookmark: rename it, change its URL, move it to another folder, add or remove tags. If the same URL sits in several folders, the popup says "saved in N other folders" and lists each one, so you can edit or delete a single duplicate (it goes to a recoverable trash). An "undo changes" button restores the state the popup opened with.

**Full management page.** An overview with bookmark, URL, tag, and untagged counts plus 15 kinds of health checks (6 of them fixable in one click); a tag page to rename, merge, or delete tags with a preview of how many bookmarks are affected; a two-pane folder tree with copy, cut, paste, trash, and undo; a settings page for colors, preferences, aliases, and folder labels.

**Optional privacy group.** If some bookmarks should not be visible at a glance in the side panel, add their tags or folders to the privacy group and they disappear from the panel. Entering the private view requires clicking three disguised buttons in a configured order. To be clear about the limits: it hides content in the side panel only. It does not encrypt anything and does not alter bookmarks — the browser's bookmark manager and sync still show everything.

**Also included.** Type `tb` in the address bar to jump straight to a tag query; `Ctrl/Cmd+Shift+Y` opens the side panel and `Ctrl/Cmd+Shift+E` opens the management page; a folder context menu saves the current page into that folder without creating duplicates.

**Data.** There is no server. Nothing is collected, transmitted, sold, or shared. Everything happens locally against your browser bookmarks and local extension storage.

---

## 4. 隐私页 · 逐项怎么填

**单一用途说明（Single purpose）**

> 给浏览器书签添加、查询和管理标签。标签以 `[标签名]` 的形式写在书签标题末尾，扩展据此提供标签筛选、相关标签收窄、目录整理与书签增删改。

英文（如界面要求英文）：

> Add, query, and manage tags on browser bookmarks. Tags are stored as a `[tag]` suffix in the bookmark title, and the extension uses them to filter bookmarks, narrow results, organize folders, and edit bookmarks.

**权限理由（Permission justification）**

| 权限 | 理由（可直接粘贴） |
| --- | --- |
| `bookmarks` | 核心功能：读取书签树以建立标签索引，改写书签标题以写入/摘除标签，创建、移动、删除书签与文件夹。不用该权限扩展无法工作。 |
| `storage` | 保存扩展自身的设置（默认收藏目录、标签颜色、别名、隐私组）、撤销记录与回收站来源信息。仅存本机。 |
| `sidePanel` | 在浏览器侧边栏显示标签查询面板，这是扩展的主要界面。 |
| `activeTab` | 用户点击扩展图标时，读取当前标签页的标题与网址，用于展示“这一页是什么、收没收过”，并在收藏时写入书签。 |
| `tabs` | 从书签列表/管理台打开书签对应的页面；文件夹右键菜单“添加当前页到此目录”需要取得当前标签页信息；收藏后按需新建标签页。不读取页面内容。 |
| `contextMenus` | 在文件夹与页面右键菜单中提供“添加当前页到此目录”等入口。 |

**远程代码（Remote code）**：否。全部代码随包分发，不含 `eval`、`new Function`、远程脚本或远程样式。

**数据使用披露（Data usage）**

勾选并如实说明：

- 不勾选任何“向第三方出售/传输”类项目。
- 书签属于用户数据，但**仅在本机读写、不上传**。若表单要求勾选访问的数据类型，勾选 “Bookmarks” 并在说明中注明：仅本地读写，不传输。
- 认证声明（“我证明以上披露是真实的”）需要勾选。

**隐私政策 URL**

> https://github.com/vivikuyo/tagmybookmarks/blob/main/PRIVACY.md

发布前请先在浏览器里打开确认可访问，且内容与上面披露一致。

---

## 5. 商店一览 · 文案与图片

| 项 | 值 |
| --- | --- |
| 扩展徽标 | `store/assets/logo-300.png`（300×300，1:1） |
| 小型促销磁贴 | `store/assets/promo-440x280.png`（440×280，可选） |
| 大型促销磁贴 | `store/assets/promo-1400x560.png`（1400×560，可选） |
| 屏幕截图 | `store/assets/screenshots/` 下 3 张，均 1280×800（规格只能是 640×480 或 1280×800，最多 6 张）：`shot-1-sidebar.png` 侧边栏标签查询 → `shot-2-overview.png` 管理台概览与健康检查 → `shot-3-dual.png` 管理台书签双窗（按这个顺序上传） |

截图说明：三张都是从真实界面原尺寸裁切后合成，没有 AI 重绘；裁掉了书签列表里的网址，只剩标签云、目录名与计数，不暴露个人书签内容。

**搜索词（最多 7 个，每个 ≤ 30 字符，合计 ≤ 21 个字）**

> 书签标签、书签管理、标签管理、bookmark tags、bookmark manager、bookmarks organizer

**认证说明（给测试员）**

> 本扩展没有账号、没有付费、没有服务端。
> 1）点击工具栏图标会弹出打标签弹窗；在任意普通网页上写标签并点“收藏”，书签会出现在所选目录，标签写在标题末尾（形如 `标题 [标签]`）。
> 2）点击“面板”或按 Ctrl/Cmd+Shift+Y 打开侧边栏，左侧查询框输入 `标签名` 回车即可筛选；`a b` 或 `a, b` 表示同时满足，`a + b` 或 `a | b` 表示任一满足，`!a` 表示排除，`@目录名` 只查目录，`#标签名` 只查标签。
> 3）管理台按 Ctrl/Cmd+Shift+E 打开，可查看标签统计、批量改标签。
> 4）删除类操作默认移入回收站：首次使用会在“其他书签”下创建 `TagSpace` 配置目录与回收站目录，这属于正常行为。若浏览器未配置回收站，删除会提示先设置。
> 5）隐私组默认关闭，不设置就不会影响任何显示。
> 6）扩展不含远程代码，全部逻辑在包内。

---

## 6. 提交前自查

- [ ] `manifest.json` 版本 1.0.10，与压缩包一致
- [ ] 压缩包根目录直接是 `manifest.json`，不是外面再套一层文件夹
- [ ] 图标 16/32/48/128 齐全，`action.default_icon` 有 16/32
- [ ] 无远程代码、无内联脚本（CSP 兼容 MV3）
- [ ] 隐私政策 URL 可公开访问
- [ ] 描述 ≥ 250 字符（中英文各自满足）
- [ ] 徽标 300×300、促销磁贴 440×280 与 1400×560
- [x] 截图 3 张已就位，均 1280×800（**不是 1280×720**）
- [ ] 市场：默认“所有市场”；如需只上部分市场再改

---

## 7. Edge 与 Chrome 的差异（已核对）

- `chrome.sidePanel` 在 Edge 支持（Edge 侧边栏），`side_panel` 字段可用。
- `chrome.bookmarks`、`storage`、`tabs`、`activeTab`、`contextMenus`、`omnibox`、`commands` 均受支持。
- Manifest V3 是 Edge 当前唯一可用的清单版本，本包已是 MV3。
- 快捷键 `Ctrl+Shift+E` 在 Edge 可能与内置功能冲突：若被占用，Edge 会忽略该建议键，用户仍可在 `edge://extensions/shortcuts` 自行绑定，不影响功能。
- 侧边栏在 Edge 的位置与 Chrome 不同（右侧栏），面板宽度会随窗口变化，已有媒体查询适配。

---

## 8. 账号与注册（来自你另一条对话的结论，已核对）

- Edge 加载项计划**免费**，大陆个人开发者可直接注册，不用外币卡、不用缴纳费用。
- 注册入口：https://partner.microsoft.com/ ，用微软账号（outlook / live / hotmail）登录，选 **国家/地区 = 中国**、账户类型 = **个人**。
- **账户国家一旦注册完成不可修改**，这是唯一填错就麻烦的字段，填国内真实地址。
- 免费开源、无内购，不需要税务与收款资料。
- 分发市场在「可用性」页单独设，默认「所有市场」即可（与账户国家是两件事，别混）。

## 9. 关于你上一条对话里那几张素材

已在 `~/Downloads/Edge扩展上架.png`（2048×1152，16:9）看到其中一张：左边是**AI 重绘**的界面，右边是「标签云 / 分组管理 / 快速搜索 / 本地数据 / 隐私保护」的彩色胶囊和一句主标题。

结论：

- **不要当“功能截图”提交。** 那张图里的界面文字是 AI 重绘出来的糊字，不是真实渲染；统计数字（1337、1241 之类）也是编的。审核员如果把截图和真实扩展对照，或者用户装上发现界面不一样，都是明确的风险点。功能截图要求反映真实功能。
- **可以当“大型促销磁贴”的素材来源，但要重做。** 尺寸必须是 1400×560，目前是 2048×1152（16:9），比例不对；而且里面仍然嵌了一块糊字界面。促销图里放界面缩略图是可以的，但建议换成你真实截的图缩进去，而不是重绘。
- 之前生成的另外三张（`edge_store_screenshot_01/02`、`edge_store_promo_01`）同理，先别直接传。
- 我在 `store/assets/` 里给的两张磁贴（440×280、1400×560）是纯图形 + 文字，没有嵌假界面，可以直接用，不会踩这个坑。

**真实截图怎么出**：先在 Edge 里装好扩展，打开侧边栏、弹窗、管理台，用系统截图（`Cmd+Shift+4` 选区）各拍一张，别裁成 16:9，按 16:10 左右留白，我帮你统一成 1280×800。
