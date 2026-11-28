# FILMSTACK macOS 移植执行单

基线为 2026-11-28 的 `codex/mac` 分支，提交 `4a08066`，应用版本 0.1.0。验收对象是用户从 Finder 启动的 FILMSTACK.app。当前已完成 Windows 工作区源码盘点，以下 Mac 真机任务均待执行。

## 产品范围与技术决策

沿用 Electron + React + TypeScript 的正式版。两端共享胶卷数据模型、SQLite、离线地图、导入、看图和索引图导出。macOS 窗口、文件面板、菜单、辅助功能偏好由 Electron 调用系统能力。这样同一卷的评分、帧序和成像规则只需维护一份。旧版 `FILMSTACK.py` 是单独的预览程序，本期迁移基线为 Electron 资料库。

**首发必须原生支持 Intel Mac（x64）和 Apple Silicon Mac（arm64），两版同日交付、功能相同。** 建议按架构各发一个签名 DMG，共享源码、版本号、应用标识和资料库格式。双包便于各自携带匹配的 Electron、sharp 和 libvips，并独立验证。M1 按架构记录最低可运行系统，在拟发布的最低版本上实测后写入打包配置和下载说明。

| 用户操作 | 当前实现 | Mac 端决策 |
|---|---|---|
| 拖动窗口、切换焦点、看侧栏磨砂 | `src/electron/main.cts` 已设隐藏标题栏、系统红黄绿按钮位置、透明底和 `vibrancy: 'sidebar'`；`mac-appearance.css` 也在两端全局加载 | 保留系统窗口材质，让指定区域透出底层。照片画布和详情阅读区保留稳定底色。按 M3 处理辅助功能与标题栏 |
| 选文件、选文件夹、保存 PNG、打开资料目录 | 已使用带父窗口的 `dialog.showOpenDialog`、`showSaveDialog` 和 `shell.openPath` | 沿用原生打开／保存面板和 Finder，保留现有文件筛选、取消及覆盖行为 |
| 设置、编辑、关窗、退出 | 有设置页、模态窗口保护、导入停止处理和 Dock 激活逻辑；主进程未定义产品专用菜单 | 用 macOS 应用菜单触发现有动作，编辑命令使用系统菜单角色，与输入框及模态状态协调 |
| 整卷浏览、单张看图、导出、地图选点 | 有独立查看器、TIFF 转换、HDR 识别、本地地图和两种索引版式 | 复用上述业务。保留离线选点、评分和色彩处理；用同一批样片与 Windows 基线对照 |

## 工单与交付顺序

工作量为工程人日粗估，包含自测。M1 完成后可并行开展 M2、M3、M4。M5 汇总功能回归，M6 用最终发行包复测安装。双架构合计初估 11–17 人日，包含两套构建和真机回归。假设开工时能取得 Intel Mac 和 Apple Silicon Mac，证书办理和设备等待另计。

| 工单 | 负责角色／依赖／估时 | 程序员执行项 | 完成判据 |
|---|---|---|---|
| M1 打通真机构建 | 桌面工程／先做／2–3 日 | Intel Mac 与 Apple Silicon Mac 各自全新检出同一提交和锁文件，使用对应架构的 Node，独立安装依赖、缓存原生构件并输出到各自目录。按下方命令安装本机依赖并构建。检查 `package.json` 的本地 `electronDist`、`npmRebuild: false` 和成品中 sharp 的 Darwin 二进制、libvips 动态库及架构。记录主机系统、芯片、Node、Electron 版本和产物位置 | 将 .app 复制到应用程序目录，用 Finder 离线启动；建卷、导入 JPEG、显示缩略图、导出 PNG、退出重开。在两种芯片上分别复验并提交记录；成品主进程 process.arch 在 Intel 上为 x64，在 Apple Silicon 上为 arm64 |
| M2 Windows 旧库接续 | 存储工程／M1／2–3 日 | 检查 `src/electron/archive.ts` 的 `originalFile`、`photos.source`、`fingerprint`。用下方流程验证复制库。为失效引用提供“重新定位原片”入口：先实现用户选择文件并按已有 SHA-256 校验，成功后仅更新该照片的来源；目录批量匹配可后续增加 | 迁移样本库后卷数、照片数、封面、帧序、评分及最近删除一致。引用原片缺失时可看已有缓存，能区分缓存与原片；错选同名文件和取消操作后数据库无变更，正确定位后可打开原片，重启仍有效 |
| M3 原生窗口与磨砂 | 桌面＋前端／M1／1–2 日 | 改动入口为 `main.cts`、`preload.cts`、`src/view/mac-appearance.css` 和 `style.css`。仅为 Darwin 增加平台样式作用域。依下方材质规范调试工作台、标题栏及查看器 | 提交同一侧栏在聚焦、失焦和系统减少透明度下的对照截图。最小窗口 780×580、普通窗口与全屏下，红黄绿灯均不遮住可点击项；拖动栏可拖，按钮可点，照片区域无壁纸透色 |
| M4 菜单与窗口行为 | 桌面＋前端／M1／1–2 日 | 在 `main.cts` 建立应用、文件、编辑、窗口菜单。⌘, 打开现有设置；⌘W 关闭窗口；⌘Q 退出；编辑菜单提供复制、粘贴、全选。菜单动作复用现有页面入口及主进程退出流程。检查 `preload.cts` 对 `dialog:modal` 的处理和仅保留右侧按钮空间的代码 | 关最后一个窗口后由 Dock 重开；模态打开时菜单不穿透，设置可关闭，输入框可正常编辑。导入时点停止、关窗、⌘Q 分别测试，当前文件收尾，已导入文件保留，无重复写入或无法退出 |
| M5 功能与照片质量回归 | QA＋影像工程／M2–M4／3–5 日 | 用同一份 Windows 样本库的独立副本和同一组照片，在 Intel 与 Apple Silicon 真机上各跑一遍下方矩阵。分别记录原生磨砂、菜单、关窗和退出的 M3/M4 结果，重点查 `src/electron/tiff.ts`、`hdr.ts`、`src/view/photo-viewer.tsx` 和 `index-sheet.tsx`。将输入、期望、实测、设备和截图写入同一测试记录；在 Windows 上复跑受共享代码改动影响的路径 | 全部必测旅程通过；区分 HDR 文件识别和屏幕实际输出，对未具备设备的项目标为待验。资料损坏、引用串片、导出错误或最低支持系统无法启动均阻断发布 |
| M6 发行交付 | 发布工程／M5／2 日 | 保留现有 `package:mac` 内测入口，增加 x64、arm64 两个 DMG 构建任务，各自显式指定目标架构，并将版本和架构写入文件名。为站外发行配置 Developer ID Application 签名、Hardened Runtime、公证和票据装订 | 交付 FILMSTACK-<版本>-x64.dmg 和 FILMSTACK-<版本>-arm64.dmg、下载指引、各架构最低系统说明、迁移说明及两份测试记录。逐包验证签名、公证和装订；在对应芯片的干净 Mac 上从带下载隔离标记的 DMG 安装，经 Gatekeeper 启动，复跑 M1。两包均通过后一起发布 |

### M1 起步命令

在 Intel Mac 与 Apple Silicon Mac 各执行一次，使用项目 README 指定的 Node 24，记录实际小版本。第一条命令应分别输出 x64 和 arm64。每条命令成功后再继续。开发态验证完毕先退出应用。

```sh
node -p "process.arch"
npm ci
npm exec -- install-electron
npm run dev
npm run package:mac
```

现有 `package:mac` 调用 electron-builder 的 `--mac --dir`，生成本机架构的 .app 目录。锁文件已列出两种架构的 sharp 和 libvips 包。用 `file` 或 `lipo -archs` 核查各成品的应用可执行文件、Electron Framework、sharp 的 .node 文件和 libvips 的 .dylib：Intel 成品须包含 x86_64，Apple Silicon 成品须包含 arm64。若开发态通过、成品导入失败，检查目标架构的可选依赖是否随包，以及原生模块能否从 ASAR 外加载。以实际缺失项修订打包规则。[sharp 安装与 Electron 打包说明](https://sharp.pixelplumbing.com/install/)

### M2 资料库迁移演练

1. 在 Windows 测试库准备一卷复制原片、一卷引用原片和一卷最近删除记录。保留一张重复文件名但内容不同的照片，记录卷数、每卷照片数及评分。完整退出应用，再备份资料目录；数据库使用 SQLite WAL 模式。
2. 在 Mac 将备份还原到空的测试目录，用 `FILMSTACK_DATA_DIR` 指向该目录演练。正式默认目录是 `~/Library/Application Support/FILMSTACK`。已有目标库须另存备份，向用户单独说明整库还原和两库合并的区别。
3. 核对 `filmstack.sqlite3`、`originals/`、`thumbnails/`。复制模式的原片按库内文件名定位，断开 Windows 来源盘后仍应打开全尺寸原片。引用模式的来源为绝对路径，另行复制或挂载原片后测试重新定位。检查器材封面、镜头、设置和地点坐标能随库恢复。
4. 测试外置盘弹出、文件移动、拒绝读取权限、中文及空格路径。缺失或不可读时保留既有记录，提示用户恢复访问或定位。取消迁移或校验失败时，可退出并恢复迁移前的完整备份。

### M3 材质与系统偏好的实现规范

- **侧栏与标题栏**。现有 `vibrancy: 'sidebar'` 作用在窗口层。用透明背景露出系统材质，逐项检查全局 `--glass-filter`、局部渐变和不透明父容器；只在确实需要模糊页面内部内容的位置保留 CSS 滤镜。将窗口移过明暗两种壁纸验证侧栏，在照片旁对照中性底色。[Electron 窗口 API](https://www.electronjs.org/docs/latest/api/browser-window)
- **透明度设置**。保留现有 0–40%（默认 20%）和预览、取消、保存语义，用它调节覆盖在材质上的底色。读取 `nativeTheme.prefersReducedTransparency`，系统要求减少透明度时切为实色，关闭相应模糊；系统恢复后重新应用用户原值。验证运行中切换和冷启动两条路径。[Electron 系统外观 API](https://www.electronjs.org/docs/latest/api/native-theme)
- **控件与显示**。沿用现有系统字体栈。在浅色、深色桌面检查标题栏、控件文字和图标对比度。检查首屏、整卷查看器及弹窗左右安全区；系统全屏与照片查看器自身全屏分别进出，Esc 后焦点回到触发位置。

### M5 必测旅程

测试记录分 Intel x64、Apple Silicon arm64 两列，各自填写机型、系统版本、安装包名与结果。Rosetta 可作补充诊断，Intel 验收须使用 Intel 硬件。HDR 实际输出按显示器能力单列，普通显示器也须通过文件识别与 SDR 回退。

| 场景 | 验收动作与预期 |
|---|---|
| 建档与找卷 | 新建空卷、编辑、导入、保存重开。用列表、胶片墙、离线地图找到同一卷；排序、胶片和器材筛选结果一致。断网后仍能选择城市、落点和返回地图 |
| 导入与完整性 | 文件多选、子目录勾选、复制／引用、同卷重复导入、坏文件及中途停止。对照汇总计数与入库行数。外置盘临时离线后重新连接，原片恢复可读 |
| 影像与交互 | JPEG、PNG、WebP、AVIF、8/16 位带 ICC 的 TIFF；核对方向、尺寸、支持的 TIFF 位深与 ICC，超出支持范围时提示或回退。测试触控板缩放／拖动、方向键、0／1、F、Esc，Retina 下检查像素查看 |
| HDR | 用增益图 JPEG、带 PQ／HLG 标记的样片和普通 SDR 对照。在支持 HDR 的 Mac 显示器上验证识别、SDR/HDR 切换及实际高光；普通显示器验证可读性。记录机型、屏幕和系统显示设置 |
| 编辑与导出 | 调整帧序、评分、设卷封、删除并恢复。分别导出胶片条和接触印相 PNG，用 macOS“预览”核对数量、次序、布局、像素尺寸和 300 DPI 元数据。取消保存时原文件完整 |
| 原生操作与离线运行 | Finder 打开资料目录，系统面板取消、覆盖、拒绝写入均有确定结果。无开发工具环境断网重开，胶片封面、器材封面、地图和缓存缩略图正常显示 |

**发布验收人**由项目负责人指定。M1 内测先看“打包版成功导入并导出一张照片”；M5 看“从 Windows 带来的一整卷能继续工作”；M6 看“用户从下载到首次建卷全程自行完成”。站外分发细节按 Apple 公证流程执行。[Apple 的 macOS 软件公证说明](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)
