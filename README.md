# XWordRadar

Chrome Manifest V3 插件：在本地检测网页与文案中的**违禁词、敏感词、极限词**，在弹出侧边栏按类别展示命中词与**建议替换词**。全部词库、白名单与检测均在本地浏览器完成，不上传用户文本。

## 安装

1. Chrome 打开 `chrome://extensions/`，开启「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择本目录（`xwordradar`）。
3. 点击工具栏 XWordRadar 图标，勾选词库后点击「开始检测」（中文浏览器；其他语言或无法识别语言环境时显示 `Run Compliance Scan`）。

## 功能

- **三类独立词库**：IndexedDB 中分别使用 `banned_words`、`sensitive_words`、`extreme_words` 三个 object store 存储（`word / category / origin / source / updatedAt`），另有 `settings`、`meta` 存储配置、白名单、替换建议与版本信息。内置 544 条基础词条（2026-12-29 整理）。
- **在线更新与白名单**：安装及浏览器启动时自动从公开词表地址同步最新词条（含 `houbb/sensitive-word-data` 6W+ 字典的安全合规子集，实际入库数取决于清洗过滤结果，通常为数万条），经清洗后按库写入 IndexedDB；也可点击「在线更新词库」手动刷新。支持启用/停用、新增 HTTPS 词源、导入本地 `.txt/.csv/.json`、增删自定义词条，以及内置白名单豁免（`allowlist`）减少误报。
- **多选检测**：弹出界面三个词库可多选，默认全选，选择持久化。
- **侧边栏分类展示 + 建议替换词**：点击「开始检测」后在弹出侧边栏按违禁词/敏感词/极限词分组列出命中词、分类、次数与上下文摘要；每条附**建议替换词**与一键复制，支持「复制结果」导出报告。可选勾选「在页面高亮命中词」。受限页面（如 `chrome://`）可在「文本检测」粘贴文案获得同样分类结果与建议。
- **语境与白名单豁免**：对「第一次 / 最近 / 治愈系 / 独家报道 / 不要使用极限词」等常见合法语境及白名单词组做豁免，降低误报。
- **语言自适应**：中文界面显示「开始检测」，其他语言显示 `Run Compliance Scan`；无法检测浏览器语言环境时统一使用英文。
- **自定义替换建议**：管理页可添加/修改/删除词条到建议替换词的映射，优先级高于内置建议。

## 词库参考与在线来源

按需求参考的 4 个项目：

| 参考项目 | 插件中的使用 |
|---|---|
| `houbb/sensitive-word` | DFA/最长匹配思路与自定义替换策略参考 |
| `houbb/sensitive-word-data` | `sensitive_word_allow.txt` 白名单、`sensitive_word_tags.txt` 合规标签子集、`sensitive_word_dict.txt` 全量字典安全子集（均默认启用，自动同步） |
| `konsheng/Sensitive-lexicon` | `Vocabulary/广告类型.txt` 广告词库（默认启用），结构化词库经 `open-moderation-lexicon` 安全分类子集引入 |
| `open-moderation-lexicon` (npm) | CDN 结构化 `lexicon.json`（2026.07.29，17,689 默认词条），仅取 `advertising / covid-19 / supplementary / corruption` 非涉政低误报分类 |

其他资料与来源：
- 《中华人民共和国广告法》（2021 修正）第九条、第十七条、第二十八条
- 国家市场监督管理总局《广告绝对化用语执法指南》（2023 年第 6 号）、《广告引证内容执法指南》（2025–2026）
- 《互联网广告管理办法》（2023）、《金融产品网络营销管理办法》（2026-09-30 施行）
- 《网络信息内容生态治理规定》（国家网信办令第 5 号）第六、七条（非涉政类别）
- 2025–2026 年市场监管部门公开合规提示与违禁词汇总
- `mintsuite-lab/cn-ad-compliance-checker`（MIT，2026 规则集与替换建议）、`mengbao/content-compliance-checker`、`ffinly/sensitive-stop-words`

默认在线词源与解析格式见 `data/sources.js`；`node scripts/update-lexicon.mjs` 可联网刷新 `data/seed.json`，`node scripts/gen-icons.mjs` 可重新生成图标。

## 免责声明

本插件词库整理自公开法律法规、监管提示与开源词库，**可能并非最新，也可能存在遗漏或误报**。建议替换词仅为常见合规改写参考，不能保证适用于所有行业、平台与语境；广告绝对化用语及内容合规性需结合具体事实依据、行业规范与有效证明综合判定（参见 2023 年《广告绝对化用语执法指南》，不宜「一刀切」）。检测结果与替换建议**仅供辅助自查，请用户自行核验并把控发布内容，切勿完全依赖本插件的判断**；本插件不构成法律意见。

## 开源协议

本项目代码采用 [MIT 协议](LICENCE) 开源。引用的第三方词库与规则集仍各自遵循其原有许可协议（见上文「词库参考与在线来源」）。
