# Chrome 应用商店 · 全部文字材料

包：`dist/TagMyBookmarks-1.0.11.zip`（391389 字节 / 41 项）

每段都标了填在后台哪个位置。英文那几段直接粘贴，中文只有加中文语种时才需要。

---

## 1. 名称（Store listing › Name）

```
TagMyBookmarks
```

## 2. 摘要（Store listing › Summary，上限 132 字符，必须手填）

英文（130 字符）：

```
Tag-based bookmark manager: boolean tag queries, related-tag narrowing. Tags live in the bookmark title and sync with the browser.
```

中文（37 字符）：

```
书签标签化管理：布尔标签查询、相关标签收窄，标签写在标题里，随浏览器同步。
```

## 3. 详细描述 · English（Store listing › Description）

```
Bookmarks are easy to save and hard to find again. A folder holds each one in exactly one place, but what you remember about a page is usually what it was for — the report you were writing, the part you were buying. Tags answer that question. They just need somewhere to live that the browser itself can see.

TagMyBookmarks keeps tags in the bookmark title. Tagging a page appends [tag] to the title and leaves your own words in front of it. Nothing goes into a separate database, so the browser's bookmark manager shows the tags, sync carries them to your other machines, and an HTML export keeps them intact.

Side panel. Two query boxes at the top: tags and folder conditions on the left with and / or / exclude, free text over titles and URLs on the right. A related-tags block and a folder block underneath add a condition with one click. The list below toggles between a flat view and a folder view, both take drag and drop, and a folder's checkbox selects its whole branch so you can tag, untag, clear, copy, cut or delete it in one pass. Buttons that change data ask for a second click.

Toolbar popup. Click the icon on any page: title and URL are filled in, you type tags, pick a folder, save. On a page you already saved, the same popup edits that bookmark — rename, change the URL, move it, add or remove tags. When one URL sits in two folders it says so and lists both, and either copy can be edited or sent to the trash on its own. There is an undo button that returns the bookmark to how it looked when the popup opened.

Management page. Counts for bookmarks, unique URLs, tags and untagged items, then 15 kinds of health checks: tags whose brackets never close, the same tag twice in one title, colors pointing at tags no bookmark uses any more, and so on. Six of the 15 fix themselves in one click; the rest are reported only, because the fix means deciding which tag to drop and a wrong guess loses data. A tag page renames, merges or deletes tags and tells you how many bookmarks it touches before you confirm. A two-pane folder tree does copy, cut, paste, trash and undo. Settings cover colors, preferences, aliases and folder labels.

Privacy group. For bookmarks you would rather not see in the panel while someone is looking over your shoulder. Put their tags or their folders into the privacy group and they stop appearing there; the private view opens by clicking three disguised buttons in an order you set. The limit is worth stating plainly: this hides content in the side panel. It does not encrypt anything and does not modify the bookmarks — the browser's bookmark manager and sync still show everything.

Also there. tb in the address bar jumps straight to a tag query. Ctrl/Cmd+Shift+Y opens the panel, Ctrl/Cmd+Shift+E opens the management page. Right-click a folder to save the current page into it, without creating a duplicate.

Data. There is no server. The extension reads your bookmarks, writes bookmark titles, and keeps its settings in local storage. Nothing is collected, transmitted, sold or shared.
```

## 4. 详细描述 · 中文（加中文语种时才需要）

```
书签存到几百条，找起来就费劲了。文件夹只能给一条书签安排一个位置，可你记得的往往是「这个页面是干什么用的」——写方案时存的案例，买东西时存的型号。标签回答的正是这个问题，只是它得有个地方放，浏览器自己看得见的那种。

TagMyBookmarks 把标签写进书签标题末尾。给一条书签打标签，就是在标题后面追加「[标签名]」，你自己的标题原样留在前面。不另存数据库，所以浏览器自带的书签管理器能看到这些标签，同步会把它们带到你别的电脑，导出 HTML 也在。标签可以设颜色，颜色作为配置单独存放。

侧边栏。上方两个查询框：左边写标签和目录条件，支持与、或、排除；右边搜标题和网址。下面「相关标签」和「目录」两块，点一下就把条件加进查询，一步步收窄。列表可以在清单和目录两种视图之间切换，都能拖放；勾上文件夹等于选中整枝，可一次加标签、摘标签、清空、复制、剪切、删除。改数据的按钮要点两次。

工具栏弹窗。在任意页面点图标，名称和网址已经填好，打标签、选目录、收藏。已经收过的页面，弹窗改成编辑那一条：改名称、改网址、换目录、加减标签。同一个网址收在两个目录时会说出来并逐条列出，可以单独改，也可以单独丢进回收站。顶栏有「撤销修改」，退回刚打开弹窗时的样子。

管理台。先给数：书签数、唯一网址数、标签数、未打标签数；再做 15 类体检——标签括号没闭合、同一个标签在一条标题里出现两次、颜色指向已经没有书签在用的标签，诸如此类。15 类里有 6 类能一键修，其余只报告不动手，因为修的时候要判断删哪个标签，判断错了就丢数据。标签页管重命名、合并、删除，执行前先告诉你影响多少条。目录是双栏树，支持复制、剪切、粘贴、回收站和撤销。配置页管颜色、偏好、别名和目录标签。

隐私组。有些书签不想在旁人凑过来时出现在侧栏里，就把它们的标签或整个目录放进隐私组，侧边栏就不显示了；进隐私视图要按设定好的顺序点三个伪装按钮。边界说清楚：它只挡侧边栏这一处，不加密，也不改动书签本身，浏览器的书签管理器和同步照样是全量。

还有。地址栏输 tb 直接跳到标签查询；Ctrl/Cmd+Shift+Y 开侧栏，Ctrl/Cmd+Shift+E 开管理台；文件夹右键可以把当前页直接收进去，同一个目录里相同网址不会重复建。

数据。没有服务器。扩展只读你的书签、写书签标题、把设置存在本地，不收集、不上传、不出售、不共享任何东西。
```

## 5. 单一用途（Privacy practices › Single purpose）

```
TagMyBookmarks turns browser bookmarks into a tag-searchable library. It reads and edits bookmark titles to store tags, and provides search, tagging, and folder management in a side panel, a toolbar popup, and a full management page.
```

## 6. 权限理由（Privacy practices › Permission justification）

`bookmarks`（警告：读取和更改您的书签）

```
Core function: the extension reads the bookmark tree to build its tag index and folder views, and writes to the bookmarks the user acts on — renaming, moving, deleting, or appending a tag to a title.
```

`tabs`（警告：读取您的浏览记录）

```
Used only to show and save the page the user is currently on. The toolbar popup fills in the active tab's title and URL; the side panel's folder context menu saves the current tab into that folder. Only the active tab's title and URL are read, only while the user is interacting with the extension, and nothing is sent anywhere.
```

`storage`

```
Stores the extension's own settings, the trash, and the undo history locally via chrome.storage.local. No data leaves the device.
```

`activeTab`

```
Gives the popup temporary access to the current tab when the user clicks the extension icon, so it can prefill that page's title and URL.
```

`sidePanel` / `contextMenus` / `omnibox` / `commands` — 不触发警告，后台一般不单独问；被问到就一句话：用来打开侧边栏、提供文件夹右键收藏入口、提供地址栏 tb 快捷查询、提供两个快捷键，都只在用户主动操作时工作。

## 7. 远程代码与数据使用（Privacy practices › 勾选项）

- Remote code：选 **No, I am not using remote code**。全部代码随包分发，无 `eval`、无 `new Function`、无远程脚本或样式。
- Data usage：三个类别全部不勾（书签和设置只在本机，不出设备，按 Chrome 的定义不构成收集）。
- 三个承诺全部勾上：不出售给第三方、不用于与功能无关的用途、不用于信用评估或借贷。
- Trader 声明（EU DSA）：选 **非商业 / 非 trader**。免费、开源、无内购、无广告。

## 8. 三处 URL

| 用途 | 填 |
|---|---|
| Homepage | `https://github.com/vivikuyo/tagmybookmarks` |
| Support / 反馈 | `https://github.com/vivikuyo/tagmybookmarks/issues` |
| Privacy policy | `https://github.com/vivikuyo/tagmybookmarks/blob/main/PRIVACY.md` |

## 9. 更新说明（1.0.13）

**后台没有「What's new」输入框**：Chrome 的包 / 商品详情 / 隐私 / 分发四个标签里都没有这个字段，Edge 的 Details for <language> 页同样只有名字、描述、图标、宣传图、截图、YouTube、搜索词。更新日志写在哪里，见 `chrome-copy.md` 第 12 节：GitHub Release 正文是唯一的正式去处，商品描述末尾可选加一段「最新更新」。

发给用户看的一行摘要（放描述或 Release 开头都行）：

```
The folder tree starts collapsed; right-click a folder to create a subfolder, copy, cut, paste or delete; the clipboard also works from the flat list; folders can be dragged onto other folders; cut-and-paste no longer leaves a duplicate copy; unchecking a subfolder now truly excludes it.
```

英文：

```
Two fixes. Deleting a folder no longer permanently deletes the bookmarks inside it when they are selected in the same batch: those bookmarks now follow the folder into the trash and can be restored. The side panel's folder view no longer flattens nested folders: each level is indented, a row shows only that folder's own name, and the full path moved to the tooltip.
```

中文：

```
修复两处问题。同一批里勾选了目录和它里面的书签时，删除不再把这些书签彻底删掉，而是随目录一起进回收站，可以撤销恢复。侧边栏目录视图不再把下几层目录平铺到同一层：现在按层级缩进，每行只显示本级名字，完整路径放到悬停提示里。
```

## 10. 别填的

- `store/assets/logo-300.png` 是 Edge 专用的 300×300，Chrome 没有这个规格，别传。Chrome 的商店图标用 `icons/icon128.png`。
- 描述里不要写「best」「No.1」「替代某某」这类比较或排名，Chrome 会以描述政策退回。
