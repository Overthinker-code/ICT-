# 绘语

绘语是一个交互式学习工作区。学生可以从文字、题图或课题资料发起问题，在讲解旁拖动对象、核对读数，再把实验条件带入下一问。老师可以保留原图，修改一个条件，让学生先预测再对照。

## 运行

使用 Node.js 22.16 或更高版本。本次在 Node.js 24 上复核。在项目根目录执行以下命令。

```sh
npm ci
npm run build
MODEL_PROVIDER=offline npm start
```

打开 [本机工作区](http://127.0.0.1:4419)。离线模式可试已有的内置实验及学习功能。试着输入「双缝实验」，对比两缝相干、路径标记和遮住一缝时的中央亮度。首次验证请使用空白工作区。要隔离已有数据，可以让 `DB_PATH` 指向专用目录内的新 SQLite 文件。

- 题图与文件解析按需使用 Poppler 和 Tesseract。中文材料需要 `chi_sim` 和 `eng` 语言包。
- 模型、端口、资料路径与工具服务的示例见 [.env.example](.env.example)。云端问答需要可用的服务和凭证。有计费的请求与离线验收分开执行。
- 所有凭证都由服务端注入。不要把环境文件、访问密钥、个人数据库或教学记录放进浏览器、仓库或镜像。

## 从一条问题追到画布

| 环节 | 代码入口 | 建议核对 |
| --- | --- | --- |
| 对话和请求 | [HTTP 入口](server/index.mjs)、[对话路由](server/chat-routes.mjs)、[编排](server/turn.mjs) | 账号、课题、有效上下文、取消、部分输出 |
| 读题与选图 | [题图](server/question-vision.mjs)、[意图](server/diagram-intent.mjs)、[规划](server/diagram-planner.mjs) | 原图条件、用户是否要画图、要解释的变化 |
| 智能体和工具 | [模型](server/model.mjs)、[工具](server/tools.mjs)、[主入口](runtime/hosted-agent.mjs)、[学科服务](runtime/subject-mcp.mjs) | 工具参数、超时、失败与用量 |
| 可操作场景 | [动态场景](labs/stage-model.mjs)、[轨迹](labs/trace-model.mjs)、[宿主](labs/browser.mjs) | 对象、约束、有效范围、拖动、时间与复位 |
| 独立校验 | [实验](server/experiment-verification.mjs)、[场景](server/scene-audit.mjs)、[步骤](server/trace-audit.mjs) | 用其他方法计算关键量，复查退化与临界状态 |
| 追问与复盘 | [修订](server/scene-revision.mjs)、[观察](server/scene-observation.mjs)、[学习记录](server/learning-records.mjs)、[计划](server/adaptive-plan.mjs) | 保留未修改对象、记录作答时的状态、核对授权 |

增加一类实验时，先定义它要表达的对象、约束与可测量量，再让渲染器、讲解和复位共用同一状态。测试应包括不同参数、边界、连续追问、禁用画布的请求以及无法求解的输入。对运动场景，检查关键时刻之间也能达到的状态。讲解中的时间、位置和读数应能回到图面核对。

## 运行时与验收

部署有两个独立的构建目标，分别使用 [主智能体](runtime/Dockerfile.agent) 与 [学科 MCP](runtime/Dockerfile.mcp) 的构建清单。主入口接受 `/invocations`，工作区负责对话状态、资料权限、个人数据和浏览器展示。使用托管主入口的部署由工作区配置 `MODEL_PROVIDER=maas`、`HUIYU_AGENT_URL`、MaaS 服务配置和运行时 IAM 环境。密封请求要求两端匹配 `HUIYU_SEALED` 设置。工具运行时另按示例配置 MCP 地址和认证方式。工作流与 Python SDK 示例属于其他接入方式。

```sh
npm test
npm run agentarts:check
node scripts/verify-personas.mjs
```

`agentarts:check` 依据构建清单装配隔离目录，并在回环地址核查入口与工具发现。它不会构建或推送镜像。若需保留构建上下文，请从 Git 工作树运行 `npm run agentarts:check -- --out <一个尚不存在的新目录>`。新引入的运行时文件要同时核对 COPY 和对应的 dockerignore 清单。

构建网页后，可以使用本地 Playwright 做桌面复核。下例中 PW 指向已安装的 Playwright 入口，浏览器须与其版本匹配。输出请放在项目之外的新目录。

```sh
node scripts/verify-study.mjs --playwright "$PW" --browser webkit
node scripts/verify-workshop-visual.mjs --playwright "$PW" --browser chromium --case slider --out "$CAPTURE_DIR"
```

[现有开发题与测评说明](benchmarks/README.md)记录了早期样本与分组。核对新版本时请固定代码、输入和评分规则，分开报告首次新题、同题回归、模型输出和浏览器操作。若使用模拟角色，不将其结果解释为真实学习效果。

升级前备份数据库和关联资料。先升级 API 与相应的渲染服务，再切换静态网页。复核登录、保存、旧图回放和新图交互后再放量。回退时一起恢复与数据兼容的接口和静态文件，保留新写入的记录以便核对。
