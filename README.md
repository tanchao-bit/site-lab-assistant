# 工地试验助手

用于公路工程现场检测和试验室数据处理的 Windows 与 Android 应用。内含 **14 个分类、48 个工具**，可以按试验名称搜索、录入数据、查看曲线和导出报告。

## 下载安装

| 平台 | 版本 | 安装包 | 大小 |
| --- | --- | --- | ---: |
| Windows 64 位 | 1.2.8 | [下载 Windows 安装程序（EXE）](https://github.com/tanchao-bit/site-lab-assistant/releases/download/v1.2.8/SiteLab-Windows-x64-1.2.8.exe) | 120.3 MiB |
| Android 手机 | 1.2.8 | [下载 Android 安装包（APK）](https://github.com/tanchao-bit/site-lab-assistant/releases/download/v1.2.8/SiteLab-Android-1.2.8.apk) | 22.2 MiB |

[查看发布说明](https://github.com/tanchao-bit/site-lab-assistant/releases/tag/v1.2.8) · [核对 SHA-256](SHA256SUMS.txt) · [从源码构建](docs/BUILD.md)

Windows 安装程序未做数字签名，系统可能显示“未知发布者”。Android 安装包已通过 APK v1 和 v2 签名校验。安装前请核对文件来源和校验值，升级前建议先备份试验数据。

**首次使用**　部分工具保留原版的 365 天试用和设备授权机制。首次联网校时成功后会开始试用，也可在「我的 → 使用授权」中启用试用或输入已有授权码。规范查新需要联网。

## 1.2.8 更新

- 规范查新优先核对官方目录和公告，同批合并重复编号。工标网受限后，其他来源继续查询。支持手动核对、名称纠正、已购买后更新台账和待实施新版提示。
- 调整 Word、Excel 和 PDF 的表格对齐与分页，改进打印预览。规范台账和查新记录保留 Excel、PDF 和打印。
- 证件照新增两款男士发型，试验室建模增加围栏选择，优化手机端触控。

仅需查新功能时，可使用 [TC 规范查新独立电脑版](https://github.com/tanchao-bit/tc-standard-check)。两个程序的数据分开保存，已建立的台账可以用 Excel 转移。

## 界面预览

下图展示工具首页和击实试验，取自早期版本。

<table>
  <tr>
    <th width="36%">Android · 工具首页</th>
    <th width="64%">Windows · 工具首页与土工击实曲线</th>
  </tr>
  <tr>
    <td valign="middle"><a href="docs/images/android-home.jpg"><img src="docs/images/android-home.jpg" alt="Android 首页的 14 个工具分类" width="100%"></a></td>
    <td valign="middle">
      <a href="docs/images/windows-home.png"><img src="docs/images/windows-home.png" alt="Windows 首页的分类导航和搜索框" width="100%"></a>
      <br>
      <a href="docs/images/soil-compaction.png"><img src="docs/images/soil-compaction.png" alt="土的击实试验数据、干密度曲线和最佳含水率" width="100%"></a>
    </td>
  </tr>
</table>

## 可以做什么

| 工作场景 | 典型工具 |
| --- | --- |
| 现场检测 | 灌砂法压实度速算、回弹、弯沉、地基承载力、平整度和现场记录 |
| 配合比设计 | 基层与底基层、水泥混凝土、沥青混合料、试配与调整 |
| 土工和材料试验 | 含水率、击实曲线、CBR、集料筛分与掺配、水泥、岩石、砂浆、钢筋和焊接 |
| 试验室日常工作 | 规范台账批量查新、检测报告、证件照处理、印章提取和工地试验室建设 |

例如，在首页搜索「击实」，进入「土 → 击实试验」，录入各组试验数据后即可查看含水率与干密度的关系曲线、最大干密度和最佳含水率。正式出具报告前，请结合原始记录、试验条件和适用规范复核结果。

## 源码与许可

- [Windows 界面和试验模块](app/) · [Electron 桌面端](desktop/) · [本地查询服务](service/)
- [Android 1.2.8 源码](mobile/) · [中文文件名与移动端路径对照](mobile-path-map.json)
- [构建与校验说明](docs/BUILD.md) · [反馈问题](https://github.com/tanchao-bit/site-lab-assistant/issues)

本项目自有源码按 [GNU GPL 第 3 版](LICENSE)（`GPL-3.0-only`）发布。原版程序内的设备授权用于控制部分功能的使用，源码的使用、修改和分发适用上述开源许可。第三方库及运行时保留各自的许可证，详见[第三方声明](docs/THIRD_PARTY.md)。
