# Chrome 应用商店・提交文案（可直接粘贴）

每个方框内为可直接复制的正文，方框外为字段说明。英文栏按后台语言填写，中文栏仅在增加中文语种时使用。



***

## 1. 名称



```
TagMyBookmarks
```



***

## 2. 简短说明（Summary，上限 132 字符，需手填）

英文（123 字符）：



```
Tag-based bookmark manager: boolean tag queries, related-tag narrowing. Tags are stored in bookmark titles and follow sync.
```

中文（37 字符）：



```
书签标签化管理：布尔标签查询、相关标签收窄，标签写在标题里，随浏览器同步。
```



***

## 3. 详细描述・英文



```
TagMyBookmarks is a browser extension for managing bookmarks with tags. Tags are written into the bookmark title, so the browser's own bookmark manager shows them, and they are carried by browser sync and by HTML export. The extension has no server; all processing happens locally.

Tag format. Each tag is appended to the bookmark title as [#tag]. The original title is kept in front of the tag group, and multiple tags are separated by a space. The extension's own settings are stored in the same way, in a trailing [**...] group, so the bookmark file remains the only data store.

Side panel. Two query boxes at the top. The left one takes tag and folder conditions with and / or / exclude operators; the right one searches titles and URLs as free text. Below them are a related-tag block and a folder block, each of which narrows the current result in one click. The list supports two views, flat and by folder, and supports drag and drop. A whole folder branch can be selected, and every bookmark in it can be tagged, untagged, cleared, copied, cut, pasted or deleted in one operation. Buttons that modify data require a second click.

Folder view. Bookmarks are grouped by their real folder structure. Folder headings are indented by level, each row shows the folder's own name, and the full path is shown on hover.

Toolbar popup. Clicking the icon shows the current page's title and URL, takes tags and a destination folder, and saves the bookmark. If the page is already saved, the popup edits the existing entry: rename it, change its URL, move it to another folder, add or remove tags. When the same URL is saved in several folders, the popup lists each location, and a single duplicate can be edited or deleted; deleted entries go to a recoverable trash. An undo button restores the state the popup opened with. After the URL has been edited, the popup keeps working on that entry instead of switching back to the current page.

Management page. An overview shows bookmark, URL, tag and untagged counts, together with 15 kinds of bookmark health checks, 6 of which can be fixed in one click. A tag page renames, merges or deletes tags and states how many bookmarks are affected before the change is applied. A two-pane folder tree supports copy, cut, paste, trash and undo. A settings page holds colors, preferences, aliases and folder labels.

Privacy group. Selected tags or folders can be added to a privacy group, after which their bookmarks are hidden in the side panel. Opening the private view requires clicking three disguised buttons in a configured order. Scope: this hides content in the side panel only. It does not encrypt anything and does not modify bookmarks; the browser's bookmark manager and sync still show all content.

Other entry points. Typing tb in the address bar opens a tag query. Ctrl/Cmd+Shift+Y opens the side panel and Ctrl/Cmd+Shift+E opens the management page; both shortcuts can be reassigned at chrome://extensions/shortcuts. A folder context menu saves the current page into that folder, and a URL already present in that folder is not duplicated.

Data. No server, no collection, no transmission, no sale and no sharing of user data. All processing is local.
```



***

## 4. 详细描述・中文



```
TagMyBookmarks 是一款以标签管理浏览器书签的扩展。传统浏览器的书签管理依赖文件夹目录树，一条书签只能放在一个位置。书签少的时候还好，一旦数量多起来，就容易遇到两个问题：保存时不知道该归到哪个文件夹，查找时也很难从层层目录中找到想要的内容。
TagMyBookmarks 提供了一种更灵活的管理方式：用标签代替固定的文件夹归属。 保存书签时，可以顺手添加一个或多个标签，让同一条书签拥有多个分类维度。需要查找时，通过标签云快速筛选，按照用途、主题或其他自定义标签定位书签，不必再纠结应该把它放在哪个文件夹，也不用在庞大的书签列表里反复翻找。
扩展直接将标签写入书签标题末尾，利用浏览器原生书签同步机制保存数据，多设备无缝同步，无需服务器，也不依赖额外的云端服务。

标签格式。每个标签写作 [#标签名]，原有标题保留在标签组之前，多个标签之间以空格分隔。扩展自身的配置同样写在标题中，以 [**...] 形式置于末尾。除书签文件外不设其他数据存储。

侧边栏。顶部为两个输入框：左侧输入标签与目录条件，支持 and、or、排除三种组合写法；右侧按标题与网址做文字搜索。其下为相关标签区与目录区，均可用一次点击收窄当前结果。列表可在清单视图与目录视图之间切换，并支持拖放。可选中整个目录分支，对其中的全部书签批量加标签、摘标签、清除标签、复制、剪切、粘贴或删除。会改动数据的按钮需要点击两次确认。

目录视图。书签按实际目录结构分组显示。目录标题按层级缩进，每行显示该级目录名，完整路径在鼠标悬停时显示。

工具栏弹窗。点击图标后显示当前页面的标题与网址，填写标签并选择目录后保存。页面已收藏时，弹窗改为编辑该条书签：修改名称、修改网址、移动到其他目录、增加或删除标签。同一网址收藏在多个目录时，弹窗列出各条位置，可单独编辑或删除其中一条，删除的条目进入可恢复的回收站。撤销按钮可将弹窗恢复到打开时的状态。修改网址后，弹窗继续编辑该条书签，不退回当前页面。

管理页。概览显示书签数、网址数、标签数与未打标签数，并提供 15 类书签健康检查，其中 6 类可一键修复。标签页可重命名、合并、删除标签，执行前显示受影响的条数。双窗目录树支持复制、剪切、粘贴、回收站与撤销。配置页包含颜色、偏好、别名与目录标签四项。

隐私组。可将指定的标签或目录加入隐私组，加入后相关书签不在侧边栏显示。进入隐私视图需按设定顺序点击三个伪装按钮。功能边界：仅影响侧边栏显示，不加密数据，不改动书签，浏览器书签管理器与同步仍显示全部内容。

其他入口。地址栏输入 tb 直接进入标签查询；Ctrl+Shift+Y 打开侧边栏，Ctrl+Shift+E 打开管理页，两个快捷键可在 chrome://extensions/shortcuts 重新设置。在目录上使用右键菜单可将当前页面收藏到该目录，目录内已存在相同网址时不重复创建。

数据。无服务器，不收集、不上传、不出售、不共享用户数据，全部处理在本机完成。
```



***

## 5. 分类、语言、地区



| 字段           | 值                       |
| ------------ | ----------------------- |
| 分类（Category） | Productivity            |
| 主要语言         | English (United States) |
| 其他语言（可选）     | 中文（简体）                  |
| 地区           | 所有地区                    |
| 定价           | 免费                      |



***

## 6. 单一用途说明（Single purpose）

英文：



```
TagMyBookmarks makes browser bookmarks searchable and editable by tag. It reads and writes bookmark titles to store tags, and provides tag search, tagging and folder management in a side panel, a toolbar popup and a management page.
```

中文（参考）：



```
本扩展用于按标签检索和管理浏览器书签：读写书签标题以保存标签，并在侧边栏、工具栏弹窗与管理页中提供标签检索、打标签和目录管理功能。
```



***

## 7. 权限理由（Permission justification）

后台为英文，逐条粘贴。

`bookmarks`（触发提示：读取和更改您的书签）



```
The extension's core function depends on the bookmark tree. It reads the tree to build the tag index and the folder views, and it writes to bookmarks only when the user acts on them: renaming a bookmark, changing its URL, moving it to another folder, deleting it, or appending a tag to its title. No bookmark data is transmitted outside the device.
```

`tabs`（触发提示：读取您的浏览记录）



```
Used only to identify and save the page the user is currently viewing. The toolbar popup reads the active tab's title and URL to prefill the save form; the side panel's folder context menu saves the current tab into the chosen folder. Only the active tab's title and URL are read, only during a user action, and nothing is transmitted.
```

`storage`



```
Stores the extension's settings, the trash contents and the undo history locally through chrome.storage.local. No data leaves the device.
```

`activeTab`



```
Gives the popup temporary access to the current tab when the user clicks the extension icon, so that the page title and URL can be prefilled.
```

`sidePanel`



```
Opens the extension's main interface in the browser side panel, either from the extension icon or from a keyboard shortcut.
```

`contextMenus`



```
Adds a folder context menu entry that saves the current page into that folder.
```

`omnibox`（关键字 `tb`）



```
Lets the user type a tag query in the address bar and open the result in the extension.
```

`commands`



```
Registers two keyboard shortcuts: one opens the side panel, the other opens the management page.
```



***

## 8. 远程代码



```
否。全部代码随扩展包分发，不含 eval、new Function、远程脚本或远程样式表，不加载任何外部资源。
```



***

## 9. 数据使用（Data usage）



* 是否收集或使用用户数据：**否**。书签、网址、配置与回收站内容均保存在本机，不出设备，按 Chrome 的定义不构成收集。

* 以下三项合规承诺全部勾选：


  * 不向第三方出售或转让用户数据。

  * 不将用户数据用于与扩展单一用途无关的目的。

  * 不将用户数据用于判定信用度或用于借贷相关目的。



***

## 10. 隐私政策 URL



```
https://vivikuyo.github.io/tagmybookmarks/privacy.html
```

说明：GitHub 的 `blob` 页面会被商店的链接校验判为无法访问，已改由 GitHub Pages 发布静态页。该页源文件为 `docs/privacy.html`，内容与仓库根的 `PRIVACY.md` 一致，中英双语。



***

## 11. Trader 声明（EU DSA）



```
非商业（non-trader）。本扩展免费提供、无内购、无广告、无付费功能。
```



***

## 12. 版本更新说明（1.0.13）

**Chrome 应用商店后台没有「What's new in this version」这个字段**（包 / 商品详情 / 隐私 / 分发四个标签里都没有），扩展也不像 Google Play 那样按版本显示更新日志。这段文字的正确去处只有 GitHub Release 正文，以及下面可选的做法：在商品详情末尾加一个「最新更新」小节（会长期留在描述里，下次发版要自己改）。

商品详情末尾可选追加（英文）：

```
What's new in 1.0.13: the folder tree starts collapsed; right-click a folder to create a subfolder, copy, cut, paste or delete it; the clipboard also works from the flat list, so you can copy there and paste in the folder view; folders themselves can be dragged onto other folders; cut-and-paste no longer leaves a duplicate copy; unchecking a subfolder now truly excludes it.
```

商品详情末尾可选追加（中文）：

```
1.0.13 更新：目录树默认收起；右键文件夹可新建子文件夹、复制、剪切、粘贴、删除；清单里也能复制剪切，切到目录模式粘贴即可；文件夹本身可以拖到别的文件夹里；剪切粘贴不再留副本；取消勾选的下级目录真的不算。
```

1.0.13 的完整说明见 GitHub Release 正文（`https://github.com/vivikuyo/tagmybookmarks/releases/tag/v1.0.13`）。

英文：



```
Two fixes. When a folder and the bookmarks inside it are selected in the same delete operation, those bookmarks are no longer removed permanently: they now move to the trash together with the folder and can be restored. The side panel's folder view no longer flattens nested folders: each level is indented, a row shows only that folder's own name, and the full path moved to the tooltip.
```

中文：



```
修复两处问题。同一批操作中同时选中目录及其内部书签时，这些书签不再被永久删除，而是随目录一起移入回收站，可撤销恢复。侧边栏目录视图不再把下级目录平铺到同一层：现按层级缩进，每行只显示该级目录名，完整路径移至鼠标悬停提示。
```



***

## 13. 需注意的一处表述更正

现有 Edge 商店描述中写的是「标签以 `[tag]` 形式追加到标题」，与代码实际写入格式不一致。`lib/title.js` 的 `buildTitle()` 写入的是 `[#tag]`，配置组为 `[**...]`。Chrome 这份文案已按实际格式写作 `[#tag]`；Edge 商店详情页建议同步更正，避免审核时与实际行为不一致。
---

## 14. 后台其余字段

### 14.1 商店详情页（Store listing）

| 字段 | 填法 | 说明 |
|---|---|---|
| 产品名称 | `TagMyBookmarks` | 由 manifest 的 `name` 自动带入，不可编辑 |
| 版本 | `1.0.11` | 由 manifest 带入，不可编辑 |
| 简短说明 | 第 2 节 | 手填，上限 132 字符 |
| 详细描述 | 第 3 节 | 上限 16000 字符 |
| 分类 | `Productivity` | 单选 |
| 语言 | `English (United States)` | 主要语言 |
| 商店图标 128×128 | `icons/icon128.png` | 直接用包内图标 |
| 截图（1–5 张，1280×800） | `store/assets/screenshots/shot-1/2/3.png` | 三张全部上传，按 1、2、3 顺序 |
| 小型促销图 440×280 | `store/assets/promo-440x280.png` | 可留空 |
| 大型促销图 1400×560 | `store/assets/promo-1400x560.png` | 仅用于精选展示，可留空 |
| 宣传视频 | 留空 | 只接受 YouTube 链接，无视频则不填 |
| 官方网址 | 留空 | 只对已在 Google Search Console 验证所有权的站点开放，未验证时下拉为空 |
| 首页网址 | `https://github.com/vivikuyo/tagmybookmarks` | 上限 2048 字符，须为可公开访问的网址 |
| 支持信息页面网址 | `https://vivikuyo.github.io/tagmybookmarks/` | 必须是网页地址，不能填邮箱；该页含 issues 入口与隐私政策链接 |
| 成人内容 | 否（保持关闭） | 关掉才允许在所有地区分发 |

### 14.2 隐私规范页（Privacy practices）

| 字段 | 填法 |
|---|---|
| 单一用途说明 | 第 6 节 |
| 权限理由 | 第 7 节，逐条对应 |
| 是否使用远程代码 | 否，并勾选「不使用远程代码」确认项 |
| 数据使用类别 | 全部不勾 |
| 三项合规承诺 | 全部勾选 |
| 隐私政策 URL | 第 10 节 |
| 有限使用（Limited Use）认证 | 勾选 |

### 14.3 分发设置（Distribution）

| 字段 | 填法 | 说明 |
|---|---|---|
| 付款 | 免费，无内购 | |
| 可见性 | 公开（Public） | 仅在需要邀请测试时选不公开或私有 |
| 地区 | 所有地区 | 可先只选中国大陆，再逐步放开 |
| 发布方式 | 审核通过后自动发布 | 勾选后无需再手动点发布 |

### 14.4 发布者与账号

| 字段 | 填法 | 说明 |
|---|---|---|
| 发布者显示名 | `vivikuyo` | 与 GitHub 账号一致，显示在详情页「开发者」处 |
| Trader 状态 | 非商业（non-trader） | 第 11 节 |
| 邮箱验证 | 完成 | 首次提交前必须验证发布者邮箱 |
| 开发者身份验证 | 按提示完成 | 部分地区要求，需要身份证件与人脸核验 |
| 联系邮箱 | 账号设置内填写 | 详情页不单独展示，用户反馈走支持信息页面网址 |

### 14.5 审核备注（Notes for reviewer）

英文，粘贴到提交页的备注栏。无账号体系，说明清楚入口即可：

```
No account or sign-in is required. After installing:

1. Click the toolbar icon on any web page to open the popup. Enter one or more tags, choose a destination folder, then click Save. The bookmark is created in the chosen folder with the tags appended to its title.
2. Open the side panel (Ctrl/Cmd+Shift+Y, or the side panel button). Type a tag in the left query box to filter bookmarks; switch between the flat and folder views with the toggle above the list.
3. Open the management page (Ctrl/Cmd+Shift+E) to see the overview with health checks, the tag page and the two-pane folder tree.

All data is written only to the browser's bookmarks and to chrome.storage.local. The extension makes no network requests. Bookmarks created during review can be removed from the trash in the management page.
```
