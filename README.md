# LexiVerse X · 语穹

英语训练桌面应用。Electron + Vue 3 + TypeScript + SCSS。**程序只提供工具，不内置任何第三方试题**：随包只有原创训练包与自建词表，其余材料由用户自己导入。

## 技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 桌面壳 | Electron 33 | 无边框自绘标题栏，单实例锁 |
| 渲染进程 | Vue 3.5 `<script setup>` + TypeScript | Vite 5 构建，路由用 hash 模式（打包后走 `file://`） |
| 样式 | SCSS + CSS 自定义属性 | 设计 token 走 CSS 变量，换肤只切 `data-theme`，不重新编译 |
| 状态 | Pinia（setup store 风格） | `library` / `practice` / `settings` 三个 store |
| 构建 | electron-vite 2 | 主进程、preload、渲染进程统一配置 |
| 打包 | electron-builder 25 | Windows portable 单文件 exe |
| 持久化 | JSON + 原子写入 | 不依赖原生模块，免 node-gyp 编译 |

**为什么不用 SQLite**：`better-sqlite3` 这类要 MSVC 编译或下载预编译包，打包机环境一变就容易装不上。本应用数据量级（几千条答题记录）用 JSON 足够，且用户备份就是拷一个目录。

## 目录

```
lexiversex/
├─ src/
│  ├─ main/                     主进程
│  │  ├─ index.ts               入口：单实例、铺内容、注册 IPC、开窗
│  │  ├─ paths.ts               数据目录解析（开发 / portable / 安装版三态）
│  │  ├─ content/               内容包加载、结构校验、自建词表派生
│  │  ├─ domain/judge.ts        判分（主观题不硬判）
│  │  ├─ ipc/register.ts        IPC 通道注册
│  │  └─ store/                 JSON 仓储 + 统计聚合（含词卡 words）
│  ├─ preload/index.ts          contextBridge 白名单
│  └─ renderer/
│     ├─ index.html
│     └─ src/
│        ├─ views/              Galaxy / Library / Import / Practice / Result / Review / Lexicon / Words …
│        ├─ components/         TitleBar / QuestionCard / PassagePanel / ImportQuestionRow
│        ├─ composables/        useSpeech（系统 TTS）/ useAudioTrack（录音播放）
│        ├─ stores/             Pinia
│        └─ styles/             tokens.css / mixins.scss / global.scss
├─ shared/types.ts              主进程与渲染进程共用的类型契约
├─ shared/import-parser.ts      试卷文本解析：纯函数，渲染层直接调用做实时预览
├─ shared/import-batch.ts       批量导入：文件名推断 + 网页另存降级，纯函数
├─ shared/import-sample.ts      导入页的格式示例（原创内容，不是真题）
├─ shared/word-drill.ts         间隔重复与默写判分：两侧共用的纯函数
├─ builtin/content/*.json       随包分发的原创训练包（只读）
├─ builtin/lexicon.json         自建主题词网（词条、释义、例句均原创）
├─ builtin/audio/*.mp3          公有领域真人录音（ShareAmerica）
└─ electron-builder.yml
```

## 开发

```bash
npm install
npm run dev        # 热更新，起 Electron 窗口
npm run typecheck  # 主进程 + 渲染进程分别检查
npm run build      # 只构建产物，不打包
```

> 若终端里设置了 `ELECTRON_RUN_AS_NODE=1`，Electron 会退化成纯 Node 运行，
> 表现为 `Cannot read properties of undefined (reading 'isPackaged')`。启动前需 `unset`。

## 打包

```bash
npm run pack       # → dist/LexiVerseX-0.1.0.exe（约 81 MB）
```

`portable` 目标会把程序解压到临时目录运行，因此**不能用 `app.getPath('exe')` 定位数据目录**，
必须读打包器注入的 `PORTABLE_EXECUTABLE_DIR`（见 `src/main/paths.ts`），否则每次启动都会丢数据。

产物目录是 `dist/`。若上次打包被中断，`dist/win-unpacked/resources/app.asar` 可能仍被系统持有，
此时**不要试图删除该目录**（会触发沙箱的回收站保护而失败），直接把 `directories.output` 换一个新名字重打即可。

必须在干净目录做首启验收，检查三项：`data/content/` 是否铺开全部内容包、
`data/user/` 是否生成、设置页显示的「数据目录」是否等于 exe 所在目录。

## 发布

官网在 `website/`，线上是 <https://bytemonsterhub.github.io/lexiversex-website/>；
安装包挂在同一个仓库的 Release 上，官网下载按钮走 `releases/latest/download/<文件名>` 这个稳定地址。

```bash
cd website && npm run build:docs            # 构建 → 同步到 docs/（含 .nojekyll）
GITHUB_TOKEN=ghp_xxx node scripts/publish.mjs   # 推源码 + docs → Pages 发布 main:/docs
GITHUB_TOKEN=ghp_xxx node tools/upload-release.mjs   # 覆盖 Release 里的 exe（--tag/--file 可改）
GITHUB_TOKEN=ghp_xxx node tools/push-code.mjs   # 应用源码 → 私有仓库 bytemonsterhub/lexiversex
```

`tools/push-code.mjs` 按 `.gitignore` 的口径收集文件（排除 `node_modules/ out/ dist/ release/ data/ shots/ _probe/` 与任意层级的 `dist/`），
`--dry` 只列清单不推送，`--private` 建私有仓库。官网仓库和应用仓库是分开的两个：
前者公开、放成品站与安装包；后者私有、只放代码。

两个脚本都只走 `api.github.com`，因为这台机器上 `github.com` 的 CONNECT 被代理拒绝（502），
`npm run publish` 内部用的是 Git Database API（blob → tree → commit → ref），不是 `git push`。

**只保留一个正式 Release。** `/releases/latest/` 按发布时间取最新，不按版本号 ——
仓库里只要多一个更新发布的 Release 且里面没有同名 exe，官网的下载按钮就会 404。
`tools/upload-release.mjs` 复用已有 tag 时会 `PATCH` 刷新发布说明，避免旧口径（分数、体积、题量）留在页面上。

## 内容包格式

每个 `builtin/content/<id>.json` 是一套训练包，运行时被复制到数据目录的 `content/` 下，
用户在「训练库 → 重新扫描」即可加载新放进去的包。

```jsonc
{
  "id": "reading-b1-coffee",
  "title": "一杯咖啡的三次浪潮",
  "level": "B1",                       // A1 A2 B1 B2 C1
  "topic": "生活方式",
  "skills": ["reading", "vocab"],      // 决定能力统计归属
  "estimatedMinutes": 12,
  "passages": [                         // 可为空（纯词汇/语法题）
    {
      "id": "p1",
      "kind": "article",                // article dialog cloze letters
      "blocks": [{ "text": "...", "label": "A", "speaker": "..." }],
      "translation": ["逐段对应"],
      "questionIds": ["q1", "q2"]
    }
  ],
  "questions": [
    {
      "id": "q1",
      "kind": "single",                 // single multi blank order short
      "stem": "...",
      "options": [{ "key": "A", "text": "..." }],
      "answer": "B",
      "explain": "...",
      "difficulty": 2,
      "skill": "reading"
    }
  ],
  "meta": { "author": "...", "license": "...", "provenance": "..." }
}
```

`short`（主观题）不参与自动判分，界面上标记为「对照参考」，不计入正确率分母。

## 内容：只有原创，不内置第三方试题

程序不附带任何受版权保护的试题与录音。随包分发的 14 个训练包、198 道题全部由本项目原创：

| 星港 | 训练包 | 题量 |
| --- | --- | --- |
| 精练苍穹 `elite` | 三套成套原创卷 | 60 |
| 四级 `cet4` | 高频词 40 个、时态专项、听力三段、研讨室听力 | 68 |
| 六级 `cet6` | 听力一段、阅读一篇、写作一封 | 30 |
| 考研 `postgrad` | 完形 20 题、阅读三篇、翻译五句 | 40 |

词表同样自建：`builtin/lexicon.json` 里 36 个词条按六个主题编排，释义、例句、构词线索均为原创。
背单词与词网的词源都取自这里，没有任何第三方词频数据。

想练更多材料，走「导入自己的材料」：把文字贴进来或丢一个文件夹，程序把它变成可做的卷子。
录音也由你自己提供：把音频放进数据目录的 `audio/`，在包里的 `passage.audio` 写上文件名即可。

## 背词（闪卡 + 默写）

「背词」页把上面这份词库变成能练的东西，两种模式共用同一份进度：

- **闪卡** — 正面只看单词，翻面看释义。`空格` 翻面，`1`/`2`/`3` 依次是
  不认识 / 模糊 / 认识。
- **默写** — 只给释义，把单词拼出来，`Enter` 提交。写错会逐字母标出差异；
  实在想不起来可以点「想不起来」直接看答案（算一次遗忘）。

### 间隔重复

自评之后按记忆阶段排下次复习时间（`shared/word-drill.ts`）：

| 阶段 | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 间隔 | 10 分 | 1 天 | 3 天 | 7 天 | 16 天 | 35 天 | 90 天 |

- 认识 → 前进一档；模糊 → 退一档；不认识 → 打回 0 档
- 走到最后一档算「毕业」，不再排进复习队列
- 默写写错一次会**取消毕业**：认得但写不出，不算会

### 判分口径

默写比较前先归一化（忽略大小写、空格、连字符），所以 `well-known` 写成
`well known` 算对，`affect` 写成 `effect` 算错。差 2 个字母以内且词长 ≥ 4 时
判「差一点」而不是直接判错 —— 手滑和没记住要分开。

### 存哪儿

`data/user/words.json`，只记碰过的词（没学过的不落盘，否则「新词」筛选会立刻失效）。
整份 JSON 拷走就是迁移，和答题记录、错题本放在同一个 `user/` 目录下。

## 导入自己的材料

程序不提供题库，材料全部由你自己导入。文字贴进来，解析成可以做的卷子。
内容只写本机 `data/content/`，不上传。

入口：训练库右上角「导入材料」。

> 请只导入你合法取得的材料，并仅限个人学习使用。导入件的著作权归原权利人，本项目不提供、
> 不代为分发任何第三方试题。

### 能认什么

| 元素 | 支持的写法 |
| --- | --- |
| 题号 | `1.` `1、` `1)` `（1）` `[1]`，要求从小递增 |
| 选项 | `A)` `A.` `A、`；一行里四个选项能切开；选词填空的 `A) word  I) word` 两列也能切 |
| 答案 | 文末区间 `1-5 BACDA`、逐条 `1. A`、行内 `【答案】A` / `答案：A` |
| 材料标题 | `Passage One` `Text 1` `News Report One` `Conversation One` `Lecture 1` |
| 自动丢弃 | 页码、`第 3 页` 页眉、`Directions:` 说明段、`Questions 1 to 3 are based on…` |

认不出来的会**在预览里给出明确警告**，不会静默吞掉：

- **选词填空** — 词库是 A–O 单词表，挖空位置只存在于原卷排版里，纯文本无法还原
- 作文题、图片题

### 三步流程

1. 粘贴或读文件（`.txt` / `.md`），点「开始解析」
2. 校对页逐题核对：题干可改、答案点字母改、多余的题可删；缺答案的题黄底标出
3. 填卷名 / 星港 / 难度 / 时长，保存后直接进练习

### 批量导入

一次几十上百套，不用一套套粘贴。导入页顶部切到「批量导入」，两种入口：

| 入口 | 行为 |
| --- | --- |
| 选一个文件夹 | 递归扫描（深度 6 层，跳过 `node_modules`/`.git` 等），**一个文件 = 一套卷** |
| 挑几个文件 | 只导入选中的那几个，适合先试水 |

能吃 `.txt` `.md` `.markdown` `.csv` `.html` `.htm`。网页另存下来的 `.html` 会先降级成
纯文本（去掉 script/style/nav，块级标签变换行）再交给同一个解析器，不需要手动整理。

卷名 / 星港 / 年月 / 第几套从**文件名**推断，认不出再看正文开头，都没有就用你在页面上选的兜底：

```text
2024-12-cet6-1.txt              → 2024年12月 · 六级 · 第1套
2024年12月六级真题（第一套）.md   → 2024年12月 · 六级 · 第1套
2023.06-CET4-B.txt              → 2023年6月 · 四级 · 第2套
考研英语一 2021 Text1.txt        → 2021年 · 考研
```

导入前会列出「文件名 → 推断结果」的清单给你过一眼；导入后逐文件给出成败，
失败的点名到文件和原因（如「没有识别到题目」），成功的给出题数与因缺答案被跳过的题数。
一个坏文件不会拖垮整批，也不会静默丢文件 —— 被跳过的（pdf / 空文件 / 超大）会在提示里计数。

上限：单文件 2 MB、一次 600 个文件。文件正文只在主进程里流转，渲染层只拿到
文件名和大小（选完文件后主进程发一个句柄，导入时按句柄取），几百套也不会把 IPC 撑爆。

解析器在 `shared/import-parser.ts`，文件名推断与网页降级在 `shared/import-batch.ts`，
两者都是纯函数、不依赖 Node，渲染层直接调用做实时预览。
设计原则是**宁可少认，不可错认**：题号必须单调递增、选项字母必须从 A 起递增，
用这两条挡掉正文里的 `1.5 million`、`Dr. A.` 这类误判。素材上限 2 MB。

导入的卷子在训练库卡片右下角有 `×` 可删（随包分发的原创包，
主进程会拒绝删除 —— 删了下次启动 `seedBuiltin()` 也会重新铺回来，所以干脆不给这个入口）。
删除会连带清掉这套卷的作答记录、错题、收藏与笔记
—— 否则星轨页的「最近练习」会留一条点进去是空页的孤儿记录，统计里也会出现
「练过 7 套 / 共 6 套」。如果是手动去 `data/content/` 删 json 文件，残留记录在复盘页
会显示为「（该题已随内容包移除）」，统计与最近练习会自动忽略它们。

## 判分口径

- 归一化：去首尾空白、折叠空格、小写、统一中英文引号
- 单选 / 填空：字符串相等
- 多选：集合相等（不计顺序）
- 排序：顺序完全一致
- 主观题：不判分，单独计数

正确率 = 答对数 / 可自动判分题数，`Attempt.accuracy` 存判分当时快照，避免事后口径漂移。

## 听力训练

音源按优先级取，材料决定走哪条：

1. **自备录音**（`builtin/audio/*.mp3` + `data/audio/*`）
   材料的听力段落带 `passage.audio` 时用这条：先在随包音频目录里找同名文件，
   再到数据目录的 `audio/` 里找。把 mp3 / ogg 丢进 `data/audio/`，包里写上文件名即可。
   面板会标注「真人录音」，有真实时长、可拖动、0.75×–1.5× 变速。
2. **随包真人录音**（`builtin/audio/*.mp3`）
   听力专项练习用的 ShareAmerica「Everyday Conversations」，公有领域（详见「版权」）。
3. **系统语音**（`src/renderer/src/composables/useSpeech.ts`）
   没有录音的材料退回 Web Speech API 实时朗读，支持英音/美音/男女分角色切换。
   Web Speech 不提供真实时长，按字符数估算（`CHARS_PER_SECOND` 对着真实录音校准过）。

三档都由 `lexi-audio://` 自定义协议读取（`src/main/media.ts`），主进程实现了 HTTP Range，
所以进度条可以拖动跳转。

`kind: "dialog"` 的材料默认进入**盲听模式**：先隐藏原文，听完可展开核对。

### 随包听力素材是怎么来的

```bash
node tools/fetch-corpus.mjs      # 抓对话页面 → _probe/manifest.json
node tools/build-audio.mjs       # 下载 mp3 并转 32kbps 单声道 → builtin/audio/
node tools/build-listening-packs.mjs   # 对话 + 原创题目 → builtin/content/listen-*.json
node tools/check-packs.mjs       # 体检验证：结构、答案、引用、音频是否齐全
```

站点对 mp3 直链做了防盗链，必须带 `Referer` 才能下（否则 403）；
`share.america.gov` 在国内不可达，脚本会自动换成 `archive-share.america.gov` 镜像。
`_probe/` 是中间产物（约 160MB 原始音频），已排除出版本管理，可随时重建。

## 免费

这个项目**完全免费**：没有激活码、没有试用期、没有内购、没有赞赏入口，也不锁任何功能 ——
装完就能用全部内容。原先那套 Ed25519 离线授权（试用期、机器码绑定、激活码签发）已经整体移除，
不再有 `tools/license-*.mjs`、`src/main/license/`、`license:*` 这几个 npm script。

只做工具：不含任何题库订阅、内容商店或付费下载，导入什么就练什么。

## 版权

分三类，边界清晰：

| 内容 | 来源 | 授权 |
| --- | --- | --- |
| 程序代码、精练苍穹三卷（60 题）、词汇/语法/翻译/写作/阅读包 | 本项目原创 | 随程序免费分发 |
| 考研阅读三篇 + 完形填空 20 题（`postgrad-reading-1` / `postgrad-cloze-1`，共 35 题） | 本项目原创英文撰写 | 同上 |
| `builtin/content/listen-*.json` 的**题干、选项、解析**（72 题） | 本项目原创 | 同上 |
| `builtin/content/listen-*.json` 的**对话与录音** | 美国国务院 ShareAmerica「Everyday Conversations」系列 | 美国政府作品，公有领域；原页面明示可作**教育及商业用途再版**，需署名 share.america.gov |
| `builtin/lexicon.json`（36 个词条） | 本项目原创撰写 | 随程序免费分发 |

关于公版语料这条：只取对话正文与真人录音，**不使用其任何图片**（页面图片多为 AP、Reuters
等通讯社版权，那部分不能转用）。各包 `meta.provenance` 里都写了出处。

**不含任何第三方试题。** 程序不打包、不分发、不代下历年真题，也不做真题词频统计 ——
题库与词频都已从代码库和发行包中移除。用户导入的材料由用户自己负责其来源与使用范围，
程序只负责解析和练习，`meta.provenance` 会记为「由用户自行录入」。

需要扩题时请沿用当前做法：用公版语料 + 自写题目，或直接原创。

## 尚未完成

- 主观题的 AI 评分
- 代码签名（`signtool` 未配证书，exe 会被 SmartScreen 提示）
- 阅读类公版语料扩充（目前只有听力用了公版语料）
- 选词填空的导入（挖空位置无法从纯文本还原，需要手工录入）
