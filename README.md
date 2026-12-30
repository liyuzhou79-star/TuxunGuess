# TuxunGuess

图寻风格的地理猜测游戏（Android）。看街景、找线索，在地图上落针猜位置。

## 当前版本

- 1.0.0（versionCode 438）
- 1.0.0：提示圈圆心完全随机化（面积均匀分布，答案可在圈内任意位置包括贴边），半径保持 2500km；继续优化加载速度
- 0.10.423：紧急修复 0.10.422 启动闪退（smali 寄存器数误改）；保留黑屏刷新恢复、2500km 提示圈与提示反复开关
- 安装包见本仓库 Releases

## 玩法要点

- 街景题目来自 Mapillary 公开全景，需要在应用内填写自己的 Mapillary Client Token 后联网抽题
- 地图源可在应用内切换，也可填写自己的地图服务 Key
- 支持按国家/地区筛选题目、经典与多种模式、成就与题库日志诊断

## 源码结构

- `app/src/main/java/com/tuxunguess/android/`：Android 原生层（Kotlin / Jetpack Compose）
- `app/src/main/assets/index.html`：游戏主体页面
- `app/src/main/assets/questions.json`、`questions.js`：随包题库数据
- `tools/`：本地打包与包检查脚本、版本号、R8 规则

## 构建说明

`tools/local-build.sh` 是作者本机的打包流水线（aapt2 → kotlinc → R8 → zipalign → apksigner），脚本里引用的 Android SDK、Kotlin 编译器与签名文件路径需要按自己的环境调整后才能运行。本仓库不包含任何签名密钥与服务令牌。

## 数据来源

街景影像来自 Mapillary 贡献者，地图数据来自应用内所选地图源，各自遵循其服务条款与署名要求。
