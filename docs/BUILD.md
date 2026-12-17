# 构建与校验

本次发布的桌面端和移动端分别维护。Windows 使用 `app/` 的 1.2.8，Android 使用 `mobile/` 的 1.2.8。两者均包含可编辑的 HTML、CSS、JavaScript 和本地资源。移动端部分路径已转换成短文件名，按 [路径对照表](../mobile-path-map.json) 可从中文工具名称定位文件。

## 检查源码

在仓库根目录使用 Node.js 22 或更高版本运行以下命令。检查脚本只依赖 Node.js 标准库，会核对两端的分类、工具入口、资源引用和移动端文件映射。

```sh
node scripts/check.cjs
node scripts/sync-mobile-search.cjs --check
node --test scripts/norm-check.test.cjs
```

## Windows 1.2.8

在 Windows x64 上安装 Node.js 和 npm，先从仓库根目录进入桌面工程。首次安装依赖和打包需要网络。

```sh
cd desktop
npm ci
npm start
```

关闭调试窗口后，在同一目录运行以下命令生成 NSIS 安装程序。

```sh
npm run dist
```

- 输出文件为 `电脑版安装包/工地试验助手-电脑版安装-1.2.8.exe`，该目录位于仓库根目录。
- Electron 主进程从 `desktop/main.cjs` 启动，使用 `127.0.0.1:3462` 提供本机页面和接口。启动前请确认端口空闲。
- `desktop/preload.cjs` 提供文件、对话框和设备信息接口。`service/` 提供规范查询和联网校时，无需另开服务。
- `app/modules/` 每个目录对应一个工具分类，工具入口定义在 `app/assets/catalog.js`。

## Android 1.2.8

直接使用 [mobile](../mobile/) 目录作为 HTML5+ 工程，入口为 `index.html`，工程配置为 `manifest.json`。该目录保留了本次 APK 对应的网页资源，打包工具会生成适配原生运行时的 manifest。

1. 在 HBuilderX 中打开 `mobile/`，检查工程的应用标识、Android 包名和版本。自行分发时请使用自己的应用标识和签名证书。
2. 准备支持 File、XMLHttpRequest 和 Invocation 的 HTML5+ Android 运行环境，保留联网权限和横竖屏配置。应用图标在 `assets/app-icon.png`。
3. 使用 HBuilderX 的 Android 打包流程生成 APK。签名证书、密码、原版授权私钥及管理工具不在仓库中。自行签名的 APK 无法直接覆盖原签名版本。
4. 使用 Android SDK Build Tools 的 `apksigner verify --verbose 文件名.apk` 验证签名。

### 原版的本地打包流程

原版基于 HBuilderX 生成的原生基座打包。若已有自己应用的兼容基座和本地打包工具，可按以下流程装配。这里的 `stage` 指自行准备的基座工程目录。

1. 将 `mobile/` 中的网页资源复制至 `stage/assets/apps/<应用标识>/www/`。保留基座编译后的 manifest，把其中的版本名称、版本号和屏幕方向与工程配置同步。原版对应版本为 `1.2.8` 和 `128`。
2. 将原生版本信息与上述配置同步。原版基座里 `PandoraEntry`、`PandoraEntryActivity`、`WebAppActivity` 的屏幕方向设置为 `user`。使用工程图标替换基座对应的启动图标。
3. 在已配置好 Java、Apktool 和 Android SDK Build Tools 的环境中构建、对齐并签名。以下为命令示例，签名密码按提示输入。

```sh
apktool b stage -o unsigned.apk
zipalign -p -f 4 unsigned.apk aligned.apk
apksigner sign --ks my-release.jks --out SiteLab.apk aligned.apk
apksigner verify --verbose SiteLab.apk
```

### 同步查新规则

修改桌面端查新规则后，运行 `node scripts/sync-mobile-search.cjs` 更新移动端查新引擎，再执行上面的检查命令。回归测试使用本地样本和模拟响应。移动端通过原生网络接口查询，保留独立的界面、触控适配与导出逻辑。

`node build-mobile.cjs` 只从桌面资源生成临时转换结果，不能用它的输出替代本版本的 `mobile/` 工程。

## 校验发布文件

[SHA256SUMS.txt](../SHA256SUMS.txt) 记录两个原版安装包的 SHA-256。在 PowerShell 中进入下载目录，对照文件名检查哈希值，英文字母大小写不影响比较。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\SiteLab-Windows-x64-1.2.8.exe
Get-FileHash -Algorithm SHA256 -LiteralPath .\SiteLab-Android-1.2.8.apk
```

不同的构建环境、基座和签名证书会改变安装包的哈希值。以上校验值仅用于核对本次发布的两个下载文件。
