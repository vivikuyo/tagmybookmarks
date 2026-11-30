# Chrome 应用商店 · 提交材料

配套包：`TagMyBookmarks-1.0.11.zip`（仓库 `dist/` 下，已被 gitignore）
同类材料：`store/edge-listing.md`（Edge 那份，详细描述可直接复用）
隐私政策：`PRIVACY.md`（仓库根目录）

---

## 0. 结论：代码基本不用改

同一份包可以原样上传。唯一建议改的是 manifest 加一行 `minimum_chrome_version`，其余全在后台填表。

```json
"minimum_chrome_version": "114"
```

理由：侧边栏用的 `chrome.sidePanel` 从 Chrome 114 起才有。不设的话商店会把扩展挂给所有版本，老版本用户装上后侧边栏不存在（代码里 `chrome.sidePanel &&` 有保护，不会崩，但功能缺一块），审核员也可能问。设了之后商店直接拦掉不支持的版本。

这一行不影响 1.0.11 已发的包——要等下一次改动（1.0.12 或以后顺手带上）才会进包，不阻塞 Chrome 上架。

---

## 1. 商店信息字段

| 字段 | 填法 | 限制 |
|---|---|---|
| 名称 | `TagMyBookmarks` | ≤ 45 字符 |
| 简短说明（Summary） | 见下方，**手填**，Chrome 不读 manifest | ≤ 132 字符 |
| 分类 | `Productivity` → 工具 | 单选 |
| 语言 | English (United States) 为主，可再加中文 | — |
| 官网 | `https://github.com/vivikuyo/tagmybookmarks` | 可留空 |

**注意**：Chrome 的 Summary 不会从 `_locales/*/messages.json` 的 `appDesc` 自动取（这一点和 Edge 不同），必须手填。下面是照 `appDesc` 抄的，长度已卡在 132 内。

英文（130 字符）：

```
Tag-based bookmark manager: boolean tag queries, related-tag narrowing. Tags live in the bookmark title and sync with the browser.
```

中文（37 字符）：

```
书签标签化管理：布尔标签查询、相关标签收窄，标签写在标题里，随浏览器同步。
```

---

## 2. 详细描述

直接复制 `store/edge-listing.md` 第 3 节（English）全文，一字不改。那份已是纯英文、无关键词堆砌、无「比某某更好」这类比较，符合 Chrome 的描述政策。

中文那份（第 2 节）可选：只有加中文语种时才需要填。

---

## 3. 隐私规范（Privacy practices）逐项怎么填

这一页 Chrome 比 Edge 细，必须全填，填错会被退回。

**单一用途说明（Single purpose）**

```
TagMyBookmarks turns browser bookmarks into a tag-searchable library. It reads and edits bookmark titles to store tags, and provides search, tagging, and folder management in a side panel, a toolbar popup, and a full management page.
```

**权限理由（Permission justification）**

- `bookmarks` — 对应警告「读取和更改您的书签」
  ```
  Core function: the extension reads the bookmark tree to build its tag index and folder views, and writes to bookmarks the user acts on — renaming, moving, deleting, or appending a tag to a title.
  ```
- `tabs` — 对应警告「读取您的浏览记录」
  ```
  Used only to show and save the page the user is currently on. The toolbar popup fills in the active tab's title and URL; the side panel's folder context menu saves the current tab into that folder. Only the active tab's title and URL are read, only while the user is interacting with the extension, and nothing is sent anywhere.
  ```
- `storage`
  ```
  Stores the extension's own settings, the trash, and the undo history locally via chrome.storage.local. No data leaves the device.
  ```
- `activeTab`
  ```
  Gives the popup temporary access to the current tab when the user clicks the extension icon, so it can prefill that page's title and URL.
  ```
- `sidePanel`、`contextMenus`、`omnibox`、`commands` — 不触发警告，Chrome 后台通常不问；被问到就答「用于打开面板 / 提供右键收藏入口 / 提供地址栏 tb 快捷查询 / 提供快捷键」，一句话即可。

**远程代码（Remote code）**：选「否」。全部代码随包分发，不含 `eval`、`new Function`、远程脚本或远程样式。

**数据使用（Data usage）**

- 「您是否收集或使用用户数据」选 **否**——书签和设置全部在本机，不出设备，Chrome 的定义里不构成收集。
- 三个合规承诺全部勾上：不出售给第三方、不用于与功能无关的用途、不用于信用评估。

**隐私政策 URL**

```
https://github.com/vivikuyo/tagmybookmarks/blob/main/PRIVACY.md
```

**Trader 声明（EU DSA）**：选 **非商业/非 trader**——免费、开源、无内购、无广告。

---

## 4. 素材对照（Edge 那套哪些能用）

| 素材 | Chrome 要求 | 现有文件 | 能不能用 |
|---|---|---|---|
| 商店图标 | 128×128 | `icons/icon128.png` | ✅ 直接用 |
| 截图 | 1280×800 或 640×400，1–5 张 | `store/assets/screenshots/shot-1/2/3`（均 1280×800） | ✅ 三张全用 |
| 小型促销图 | 440×280 | `store/assets/promo-440x280.png` | ✅ |
| 大型促销图（marquee） | 1400×560 | `store/assets/promo-1400x560.png` | ✅ 尺寸刚好 |
| 300×300 logo | Chrome 无此规格 | `store/assets/logo-300.png` | ❌ Edge 专用，别传 |

---

## 5. 提交步骤

1. 注册开发者账号：https://chrome.google.com/webstore/devconsole ，一次性 **5 美元**（Edge 免费），需能付外币的卡。
2. `New item` → 上传 `TagMyBookmarks-1.0.11.zip`。
3. `Store listing`：填名称、Summary、详细描述、分类、语言，传图标和 3 张截图、2 张促销图。
4. `Privacy practices`：按第 3 节填，勾合规承诺。
5. `Distribution`：公开、所有地区、无内购。
6. `Submit for review`。首次审核通常 1–3 个工作日，新账号可能更久。

---

## 6. 与 Edge 的差异（容易踩的几点）

- **费用**：Chrome 收 5 美元注册费，Edge 免费。
- **短说明来源**：Edge 从包的 `appDesc` 自动取，Chrome 必须手填 Summary。
- **权限理由的粒度**：Edge 后台给一个大文本框，Chrome 按权限逐个问，`tabs` 和 `bookmarks` 必须写清用途。
- **`Ctrl+Shift+E`**：Edge 里可能被内置功能占用，Chrome 里没有冲突，两个快捷键都能按建议值生效。
- **审核观感**：Chrome 对「隐私伪装入口」（三个伪装按钮进隐藏视图）比较敏感，描述里务必保留现有的那句自我设限——只隐藏侧边栏显示、不加密、不改书签。`PRIVACY.md` 里已有同样表述，别再改弱。
