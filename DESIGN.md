# 绘语画布设计规范

范围为实验面板、沙箱教学图和相关读数。对话与个人主页沿用现有品牌规范。

## 视觉层次

画面先回答学生正在观察什么。标题、讲解进度、图形、观察结果和参数依次组织。颜色相同的线在图中和图例中表达同一含义。轨道图可以使用深色背景，测量区始终保留清晰的数字与单位。图上含义不得仅靠颜色区分，辅以形状、虚线、数字或文字。

| 项目 | 雾光 | 精印 |
| --- | --- | --- |
| 基底 | 冷白、浅青和淡蓝，局部柔光 | 暖白 #FAF9F5 |
| 主操作 | 松绿 #00695F | 墨蓝 #234663 |
| 说明底色 | #E2F4F0 | #E6EEF5 |
| 主要圆角 | 16 px | 5 px |
| 图形 | 分层、投影与光照强调深度 | 依靠轮廓、线宽与虚实区分结构 |

原版去除沙箱根元素的 data-look 属性。数学实验的试卷白和深色选择独立保留。深色画板使用原有深色控件，避免浅色卡片覆盖深色读数。

## 细节

- 系统中文字体。图注和单位从 12 px 起，操作提示 13 px，读数 15–20 px。数值采用等宽数字，保留原始精度。
- 以 4 px 为间距基准，外边距通常 12 px。按画布自身宽度调整布局。两栏或单栏可切换，窄屏保留单位、标题和键盘焦点。
- 透明层用于边缘和控件组。光路、受力箭头、坐标和探针采用清晰实线或带底描边的虚线。禁止用模糊滤镜覆盖实验和读数。
- 坐标、手柄、材质和检测区域共用求解结果。画面上的坐标不能靠 CSS 非等比缩放。取样过密时隐藏单点，保留矩形轮廓。
- 矩阵文字目标对比度至少 4.5∶1。更改色阶时同步核对前景阈值。保留键盘焦点和掩码纹理，遵循系统减少动效选项。
- 切换风格只触发重绘。禁止替换 iframe、改写参数、迁移题目数据或触发新的模型调用。客户端不得从消息装载任意样式文本。

## 验收

在独立的离线测试库启动本地服务，先运行 npm run build 和 npm test。提供 Playwright、Chrome 与 WebKit 后，将 HUIYU_PREVIEW_PORT 指向该服务，运行 node scripts/verify-scene-look.mjs。可用 WEBKIT=1、WIDTH、HEIGHT 和 SCREENSHOTS 分别切换内核、指定窗口大小与截图输出目录。脚本会生成访客对话，请勿使用个人数据库。

## 参考

- [Google Labs DESIGN.md](https://github.com/google-labs-code/design.md) 和 [Atmospheric Glass](https://github.com/google-labs-code/design.md/blob/main/examples/atmospheric-glass/DESIGN.md) 用于设计变量和光感层次。
- [Google Chrome Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) 和 [Learn Responsive Design](https://web.dev/learn/design/) 用于窗口适配。
- [Chrome DevTools 无障碍调试](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/skills/a11y-debugging/SKILL.md) 用于焦点、命中区域和对比度的检查方法。

本分支使用原生 Canvas、SVG 与 CSS 绘制，保留绘语自己的标识、配色和交互逻辑。
