# 隐私政策 · Privacy Policy

**TagMyBookmarks**（以下称“本扩展”）
更新日期：2026-11-29

## 一句话说明

本扩展在你本机读写你的浏览器书签，把标签写在书签标题末尾。**不收集、不上传、不出售、不共享任何数据**；没有服务器，没有统计，没有账号。

## 本扩展访问什么数据

| 数据 | 为什么 |
| --- | --- |
| 书签（标题、网址、所在文件夹、移动/新增/删除事件） | 扩展的全部功能就是在书签上打标签、按标签查询、按目录整理。这些数据只在你本机被读取。 |
| 当前标签页的标题与网址 | 用于在工具栏弹窗里显示“这一页叫什么、收没收过”，并把页面收藏到书签。仅在点击扩展按钮时读取，或在你按下快捷键时读取。 |
| 扩展自身的设置（默认收藏目录、隐私标签、回收站位置等） | 存放在 `chrome.storage.local`，仅本机。 |

## 数据去向

- 全部数据留在你的浏览器和本机。本扩展不包含任何把书签、网址、浏览记录发送出去的代码。
- 不包含任何远程加载的脚本或样式（Manifest V3 下不允许，本扩展也没有使用）。
- 不使用 Cookie、不做埋点、不做 A/B 测试、不接入任何第三方 SDK。
- 浏览器自身的书签同步（若你开启了 Chrome/Edge 账号同步）由浏览器厂商按其政策执行，与本扩展无关；本扩展只是往书签里写标题。

## 权限与用途

| 权限 | 用途 |
| --- | --- |
| `bookmarks` | 读取书签树、修改书签标题（标签写在标题末尾）、新增/移动/删除书签。 |
| `storage` | 保存扩展设置与撤销记录，仅本机。 |
| `sidePanel` | 在浏览器侧边栏打开标签面板。 |
| `activeTab` | 在你点击扩展按钮时，读取当前标签页的标题和网址。 |
| `tabs` | 在侧边栏/管理台里打开书签对应的页面，在文件夹右键菜单里收藏当前页。不读取与操作无关的标签页内容。 |
| `contextMenus` | 提供“添加当前页到此目录”等右键菜单。 |
| 快捷键 `Ctrl/Cmd+Shift+Y`、`Ctrl/Cmd+Shift+E` | 打开侧边栏面板 / 打开全页管理台。 |
| 地址栏关键字 `tb` | 在地址栏用 `tb 标签A 标签B` 直接跳到筛选结果。 |

## 数据删除

- 取消收藏 / 删除书签 = 从你的浏览器书签里移进回收站（可在管理台恢复）或彻底删除，本扩展不留副本。
- 卸载扩展即清除 `chrome.storage.local` 中的全部设置与撤销记录。

## 儿童隐私

本扩展不面向儿童，也不收集任何个人信息。

## 变更

隐私政策若发生变化，会更新本文件并在扩展的更新说明中注明。

## 联系方式

问题、建议或数据相关请求：请在 https://github.com/vivikuyo/tagmybookmarks/issues 提交 issue。

---

# Privacy Policy (English)

**TagMyBookmarks** — Last updated: 2026-11-29

TagMyBookmarks reads and writes your browser bookmarks locally and stores tags as a suffix in bookmark titles. **It does not collect, transmit, sell, or share any data.** There is no server, no analytics, and no account.

**What it accesses:** your bookmarks (titles, URLs, folders, change events) to tag and organize them; the current tab's title and URL when you click the extension button or press its shortcut, so it can show whether the page is already saved; and its own settings, stored in `chrome.storage.local` on your machine only.

**Where data goes:** nowhere. The extension contains no code that sends bookmark, URL, or history data anywhere, and no remotely hosted code of any kind. No cookies, no tracking, no third-party SDKs. Browser-level bookmark sync (if you enabled it in Chrome or Edge) is handled by the browser vendor under its own policy.

**Permissions:** `bookmarks` to read and edit bookmarks; `storage` for local settings; `sidePanel` for the side panel; `activeTab` to read the current tab's title/URL on click; `tabs` to open bookmarks and save the current page from folder context menus; `contextMenus` for the right-click menu.

**Deletion:** removing a bookmark removes it from your browser (moved to the extension's trash folder, recoverable, or deleted permanently). Uninstalling the extension clears everything it stored locally.

**Contact:** https://github.com/vivikuyo/tagmybookmarks/issues
