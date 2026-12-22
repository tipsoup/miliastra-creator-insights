<div align="center">
  <img src="public/icons/128.png" alt="千星奇域数据助手" width="76" height="76" />
  <h1>千星奇域数据助手 · Miliastra Creator Insights</h1>
  <p>为《原神 · 千星奇域》创作者设计的浏览器扩展。在本地保存创作数据，查看长期趋势、估算订阅人数、整理玩家评价。</p>

  <p>
    <strong>简体中文</strong> | <a href="README.en.md">English</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-4f46e5?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/License-MIT-059669?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/Storage-100%25_Local-2563eb?style=flat-square" alt="100% Local Storage" />
    <img src="https://img.shields.io/badge/i18n-10_Languages-7c3aed?style=flat-square" alt="10 Languages" />
  </p>
</div>

---

## 界面预览

> 截图使用示例数据，展示浅色主题。扩展也支持深色主题和跟随系统设置。

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/zh/overview-light.png" alt="数据总览（亮色模式）" />
      <br /><sub><b>数据总览</b> · 交互图表、版本分区与日期对比</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/zh/subscribers-light.png" alt="订阅人数推算（亮色模式）" />
      <br /><sub><b>订阅人数推算</b> · 历史数据校准与逐日明细</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/zh/stage-detail-light.png" alt="奇域评价归档与跟进收藏" />
      <br /><sub><b>奇域评价归档</b> · 增量采集、楼中楼展开与待处理/已完成收藏夹</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/zh/popup-light.png" alt="快捷弹窗面板" width="280" />
      <br /><sub><b>快捷弹窗</b> · 点击扩展图标即开即看，一键直达完整分析面板</sub>
    </td>
  </tr>
</table>

---

## 核心特性

- **订阅人数推算**：根据创作者中心的订阅曲线估算每日变化（支持最高万级跨度及相邻滑窗联合消歧）。如果知道某一天的订阅人数，可以用它校准总数。同一条曲线可能对应多组人数，请结合可信度提示解读结果。
- **长期趋势归档**：从首次同步开始，将创作者和奇域的每日指标保存在当前浏览器。已归档的数据可在 30 天后继续查看，支持在奇域趋势图叠加自身版本更新节点线。扩展无法补回创作者中心已不再提供且本地未保存的数据。
- **评价归档与收藏**：按需同步最多 500 页（10,000 条一级评价），支持断点续传、按更新版本统计好评率变化与疑似模板评价过滤。可以给评价添加备注，标记为「待处理」「已完成」或「纯记录」，并在奇域列表页集中处理全部待办评价。
- **两种面板模式**：默认的精简模式展示订阅推算、创作者权益和本地归档。在设置里切换到完整面板后，还可以将常用奇域固定在侧栏并拖动排序；快捷弹窗采用轻量纯 SVG 趋势图，响应更迅速。
- **多区服与 10 种界面语言**：同时支持国服（`mihoyo.com` / `miyoushe.com`）与国际服（`hoyoverse.com` / `hoyolab.com`），内置简体中文、繁體中文、English、日本語、한국어、Русский、Français、Deutsch、Español、Português，支持自定义字体文件（`.ttf` / `.otf` / `.woff` / `.woff2`）与 `11px–17px` 界面字号调节。
- **网页快捷入口**：在创作者中心「基础数据」右上角点击「数据面板 ↗」即可打开扩展（兼容全 10 种语言界面），也可在设置中关闭此入口。

---

## 工作原理

```mermaid
flowchart LR
  A["创作者中心网页<br/>(MAIN / ISOLATED 桥接)"] -->|只读捕获 / 无更新指纹对比| B["Background Service Worker<br/>(冷却控制 / 增量调度)"]
  B --> C[("本地 IndexedDB &<br/>chrome.storage.local")]
  C --> D["快捷弹窗<br/>(Popup)"]
  C --> E["完整分析面板<br/>(Dashboard)"]
```

---

## 数据存储与隐私

> **请妥善保管导出文件。** JSON 备份与 CSV 明细均为明文。根据导出范围，文件可能包含账号和奇域 ID、评价、玩家信息及个人备注。SHA-256 用于检查备份完整性。只导入可信来源的备份，反馈问题前请遮挡个人信息。

- **本地存储**：账号指标、订阅推算结果、奇域快照、评价、收藏备注与自定义字体仅保存在当前浏览器。扩展不收集遥测数据，不向第三方上传创作数据。
- **可校验的备份与导入**：支持导出带 SHA-256 完整性校验的 JSON 备份与防公式注入的 CSV 明细表，导入前先校验并预览新增条目，支持智能合并或覆盖还原。
- **安全请求策略**：
  - 同步数据和获取评价时会访问官方接口。请求按顺序发送，遇到限流时会延迟重试。可在设置中调整请求间隔。
  - 没有新数据时会跳过不必要的请求。
- **图片和字体**：
  - 头像、奇域封面与权益图标通过 HTTPS 按需加载。图片服务器可见你的 IP 地址。
  - 自定义字体以单槽位 `ArrayBuffer` 形式存入本地 `IndexedDB`（上限 15 MB）。

---

## 安装与更新

1. 在 [GitHub Releases](https://github.com/tipsoup/miliastra-creator-insights/releases) 下载 `miliastra-creator-insights-vX.Y.Z.zip`，解压到固定目录。GitHub 自动生成的 Source code 压缩包需要自行构建。
2. 打开 `chrome://extensions/` 或 `edge://extensions/`，开启开发者模式，选择「加载已解压的扩展程序」，选中直接包含 `manifest.json` 的目录。
3. **升级前请先导出备份，不要卸载扩展。** 将新版解压到原来加载的目录，替换旧文件，在扩展管理页点击「重新加载」，然后刷新已打开的创作者中心。更换目录或浏览器配置可能导致原存档不可见。

在「设置与隐私 → 扩展更新」中可以关闭自动检查、手动检查或忽略某个版本。默认在打开弹窗或面板时检查，每 24 小时最多自动请求一次，失败也计入间隔。手动检查不受此限制。发现新版后会显示红点，由你决定是否下载和安装。

检查时，扩展从 GitHub 获取最新正式版信息，并在本机比较版本。不携带 Cookie、令牌、当前版本号、账号或创作数据。GitHub 可见 IP 地址等网络信息。开关、检查结果与忽略的版本保存在本机，不随备份迁移。如果暂时无法获取版本信息，你可以继续使用当前版本，稍后再点「检查更新」。

## 从源码构建

1. **安装依赖并构建**：
   ```bash
   pnpm install
   pnpm run build
   ```
2. **加载扩展**：
   - 在 Chrome / Edge 浏览器打开 `chrome://extensions/`（或 `edge://extensions/`）。
   - 开启右上角 **开发者模式**，点击 **加载已解压的扩展程序**，选择项目生成的 `dist` 目录即可。

---

## 开发校验

```bash
pnpm test            # 运行全部单元测试
pnpm run typecheck   # TypeScript 静态类型检查
pnpm run build       # 构建 MV3 扩展产物至 dist/
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
