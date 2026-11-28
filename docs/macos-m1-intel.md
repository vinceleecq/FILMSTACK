# M1 Intel Mac 真机构建记录

2026-11-28，`codex/mac`，检出提交 `35c3f89`。该提交相对执行单所列的 `4a08066` 只增加了执行单，构建时沿用同一份应用源码和锁文件。

| 项目 | 实测 |
| --- | --- |
| 设备与系统 | MacBookPro15,2，Intel Core i5-8259U，macOS Ventura 13.7.8（22H730） |
| 构建工具 | Node 24.15.0（`x64`），npm 11.12.1，electron-builder 26.18.0 |
| 应用运行时 | FILMSTACK 0.1.0，Electron 45.5.0，内置 Node 24.22.3，主进程 `process.arch === 'x64'` |
| 产物 | `release/mac/FILMSTACK.app`，约 314 MiB。本机内测副本位于 `/Applications/FILMSTACK.app` |
| 构建 | `npm ci`、`npm exec -- install-electron`、`npm run dev`、`CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac` 均通过 |
| Windows 和 Apple Silicon | 本次未运行。Apple Silicon 的 M1 仍待原生 arm64 真机验证 |

默认连接下载缓慢时，通过本机代理从 [Electron 官方 v45.5.0 Release](https://github.com/electron/electron/releases/tag/v45.5.0) 下载 Darwin x64 ZIP。SHA-256 与锁定 Electron npm 包的 `checksums.json` 一致（`9ce4b0e25ce95e743b2d8f04ebfbfd76027060ff8b47829de22334fbdbdd4cc4`），随后从本地缓存运行原有安装命令。

electron-builder 使用了本地 `electronDist`，按 `npmRebuild: false` 跳过重编译。包内四个 Mach-O 文件都为 `x86_64`。

| 文件 | Mach-O `minos` |
| --- | --- |
| `Contents/MacOS/FILMSTACK` | 13.0 |
| `Electron Framework.framework/Electron Framework` | 13.0 |
| `app.asar.unpacked` 内的 sharp 0.35.5 `.node` | 10.15 |
| `app.asar.unpacked` 内的 libvips 8.18.7 `.dylib` | 10.15 |

应用的 `Info.plist` 也声明 macOS 13.0。实际启动和功能验证在 13.7.8 上完成，13.0 本身待实测。

| 验收动作 | Intel 结果 |
| --- | --- |
| 从「应用程序」启动 | Finder 打开应用成功，观察到安装副本的主进程及渲染进程，默认目录初始化了空资料库 |
| 建卷、导入和缩略图 | 在独立 `FILMSTACK_DATA_DIR` 通过打包版界面建卷并以复制模式导入一张合成 JPEG。可见 680×453 缩略图，库内原片 SHA-256 与输入一致 |
| 生成索引图和退出重开 | 导出胶片条 PNG，解析得到 2400×664、300 DPI。退出重开后仍有 1 卷、1 张，缩略图可加载，SQLite `integrity_check` 返回 `ok` |
| 原生面板与离线 | 自动化传入了选片和保存面板应返回的路径。应用使用不可达代理，Chromium 渲染器模拟离线并验证了 `navigator.onLine === false`。系统面板的实际选取、保存和取消操作，以及关闭网络后从 Finder 冷启动，仍待手动复测 |
| 发行 | 本次是未签名的本地 `.app`。DMG、Developer ID 签名、公证和 Gatekeeper 安装属于 M6 |

本机证据位于项目内的 `.devtools/macos-m1/`，包括建卷导入截图、保存成功截图、重开截图和导出的 `Intel M1 index.png`。测试照片仅写入独立测试库。
