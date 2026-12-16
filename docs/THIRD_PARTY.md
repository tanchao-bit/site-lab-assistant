# 第三方组件

以下组件保留各自的版权和许可声明。项目根目录的 GPL-3.0 适用于本项目自有源码。

| 组件 | 用途 | 许可声明 |
| --- | --- | --- |
| Electron | Windows 桌面运行时 | [MIT](licenses/electron.txt)，Chromium 声明随 Windows 程序提供 |
| html2canvas | 页面截图 | [MIT](licenses/html2canvas.txt) |
| jsPDF | PDF 导出 | [MIT](licenses/jspdf.txt) |
| docx | Word 文档导出 | [MIT](../app/modules/4、配合比设计/docx/LICENSE) |
| Three.js 和 OrbitControls | 三维展示 | [MIT](../app/assets/vendor/three/LICENSE) |
| SheetJS | 电子表格读写 | [Apache-2.0](../app/modules/2、规范批量查新/规范查新系统/assets/SheetJS-LICENSE.txt) |

Windows 构建依赖及其版本见 [package-lock.json](../desktop/package-lock.json)。Android 端使用 DCloud HTML5+ 原生运行时，需自行准备 HBuilderX 和相应的打包环境。原生运行时和打包工具归各自权利人所有。
