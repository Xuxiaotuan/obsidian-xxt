# xxt magic (DeepSeek Translator + xxt 日程)

一个 Obsidian 插件，提供：
- 选中文本即时翻译（DeepSeek API 或本地 Qwen/Ollama）
- 翻译历史与侧边「翻译助手」面板
- xxt 日程：解析每日笔记中的 Work/Self 清单，按月/列表展示，时间线可点击跳转原笔记
- 一键将日程导出为 ICS 日历文件

## 安装与构建
```bash
npm install
npm run dev    # 开发模式，生成 main.js
npm run build  # 严格类型检查并打包
```
将 `main.js`、`manifest.json`、`styles.css` 复制到你的 Vault：`<vault>/.obsidian/plugins/deepseek-translator/`。

## 功能一览
- 翻译：自动/手动翻译选中内容，智能检测中/英，内联气泡显示；状态栏一键切换自动模式；支持翻译历史查看、复制、清空、导出 Markdown。
- 模型：可切换 DeepSeek API 或本地 Qwen（Ollama 兼容）；本地模型支持连接测试、列出可用模型。
- 代码辅助：命令触发代码分析（Ctrl+Shift+A）与代码优化（Ctrl+Shift+O，删除冗余）。
- xxt 日程：解析每日笔记中的 `## Work` / `## Self` 清单（全 Vault，或指定目录）；日历/列表切换，日期选择器快速跳转；任务状态 ✅/❌、分类、时间段展示；时间线点击可跳转原笔记并定位行；面板内可直接导出 ICS。
- ICS 导出：按任务时间段/单点生成事件；单点使用默认时长；可配置默认开始时间、提醒、导出目录。

## 常用命令
- Translate selected text
- Translate editor selection
- Switch translation direction (中↔英)
- Quick translate (Ctrl+T)
- Show translation history
- Open translator panel （侧边栏「翻译助手」）
- Open xxt Schedule （侧边栏「xxt 日程」）
- Export study plan to ICS
- Test Local Qwen Model Connection
- List Available Local Models
- Analyze Selected Code (Qwen with Thinking)（Ctrl+Shift+A）
- Optimize Selected Code (Remove Redundant)（Ctrl+Shift+O）

## 设置项
### 翻译
- DeepSeek API Key
- Local Qwen：模型 URL / 名称 / 可选 API Key，连接测试、刷新模型列表
- Source/Target Language
- Auto Translate（选中文本自动翻译）
- Show Shortcut（侧边栏图标）
- Show Translator Panel（右侧翻译面板）

### 学习计划
- 事件开始时间：ICS 默认开始时间（HHmm 或 HHmmss，例如 0900/090000）
- 提前提醒（分钟）：生成 VALARM，0 表示不提醒
- 导出文件夹：ICS 保存路径（相对 Vault），留空则与源笔记同级
- 默认持续时间：单点任务的默认时长（分钟），用于时间线与 ICS
- 每日笔记目录：相对 Vault 的路径，留空则扫描整个 Vault；可点击“选择目录”在 Vault 内选取
- 分类标题：要解析的二级标题列表，默认 Work,Self

## 使用速览
1) 翻译：选中文本 → 自动弹出气泡，或用命令/快捷键；状态栏可切换自动/手动。
2) 查看历史：命令 “Show translation history” 或打开右侧「翻译助手」面板。
3) xxt 日程：在设置中选每日笔记目录（不选则全 Vault）和分类（默认 Work/Self）→ 命令 “Open xxt Schedule” 打开侧栏；顶部按钮可切换日历/列表、跳转月份/指定日期、直接“导出 ICS”；点击时间线任务可跳转到原笔记行。
4) 模型切换：在设置中选择 DeepSeek 或本地 Qwen，填入配置后可测试连接。

### 日程 Markdown 示例（支持时间/状态/分类）
```
## Work
- [ ] 09:00-10:30 机器学习作业
- [x] 14:30 ssc-databuss优化

## Self
- [ ] today todo             # 未写时间则用默认开始时间 + 默认持续时间
- [x] 08:00 健身
```
