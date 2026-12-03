# 接单台

把任务交给你的空闲设备，完成后回来验收。

接单台是独立的 DSH 插件。无需安装 Baton、创建房间或邀请成员。Baton 继续用于人工协作；feishu-bro 负责飞书入口和通知，接单台负责本机执行与验收。

## 三步开始

1. **连接设备**：在侧栏打开「接单台」，导入管理员提供的私有接入文件，或粘贴连接码。连接成功后自动读取获准项目，不用填写群 ID、open_id 或 workerId。
2. **接入项目**：粘贴飞书工作项链接，选择本机 Git 仓库，明确选择开发基线和交付目标。一个项目可关联多个仓库；PRD、设计稿等阅读工具可在高级设置指定。
3. **开始接单**：在获准飞书群发送工作项链接并 @ 机器人。任务会创建独立会话与 worktree；结果回到飞书，本机可打开会话、目录和验收预览。

主界面聚焦「正在处理」「等我验收」「需要我处理」。项目和并发设置保存后直接生效。暂停只停止领取新单，已接任务继续观察和回传。

已交付结果可明确验收并归档，失败结果也可归档到本机历史。归档保留原结果、会话和工作区，不改变服务端任务状态、不推送或合并代码；仍有待回传结果或活动会话时拒绝归档。飞书后续输入形成新轮次时，任务自动回到处理中，沿用原基线。

## 安装与版本要求

本目录是插件源码，包名 `@ohmynpm/dsh-dispatch`，初始版本 `0.1.0`。此处版本号不代表已经发布到 npm。

支持通过 DSH 插件管理器安装本地打包产物。开发时可运行：

```sh
npm install --ignore-scripts
npm test
npm pack --ignore-scripts
```

包自带安全空配置，不包含服务地址、设备身份或接入凭据。插件补丁 ID 为 `dispatch`，不会覆盖 Baton 的 `baton` 入口。

需要 Rust 派单服务 `0.2.4` 或后续兼容版本。该版本已增加 `worker.hello` 专用入口，旧 `0.2.3` 不具备此能力。feishu-bro 现有 `/api/dispatch` 桥接、项目授权和通知协议保持兼容，不需要额外复制飞书应用凭据到本机。

## 管理员：准备一次接入文件

接入文件代表一台已授权设备，包含长期设备令牌，不是一次性邀请码。每台设备应有独立身份与令牌，仅交给设备所有者；撤销时从服务端设备授权中移除或轮换令牌。

服务器已有私有派单配置时，使用随插件提供的工具导出一个设备：

```sh
node connect.mjs \
  --dispatch-config /absolute/private/dispatch.json \
  --worker-id DEVICE_UUID \
  --server-url wss://dispatch.example.com/ws \
  --display-name 我的电脑 \
  --output /absolute/private/device-connection.json
```

该操作不注册新设备、不扩大项目授权、不读取任务正文，仅导出指定设备的连接信息。新设备仍需管理员在现有服务端配置中授权；普通使用者无需接触这些内部字段。输出使用 `0600` 权限，目标已存在时拒绝覆盖；不向终端输出令牌。服务器只部署 Rust 容器或二进制，不发布到 npm。

已有 Baton 设备可在本机导出原设备接入文件，保留原有任务归属：

```sh
node connect.mjs \
  --from-baton "$HOME/.dsh/baton" \
  --server-url wss://dispatch.example.com/ws \
  --output "$HOME/.dsh/device-connection.json"
```

随后在接单台导入文件，按界面提示导入旧任务。不要把接入文件放进仓库或发到群里。

## 从 Baton 导入

- 先停止旧自动接单及正在运行的旧任务。在接单台连接原设备，再明确选择导入。
- 导入保留任务 ID、会话、worktree、任务分支和原始基线；旧 `jobs.json` 不删除、不覆盖，不自动重放 Prompt。
- 活动锁、活动会话、等待批准或无法确认的状态都会阻止导入。接单台已有项目或任务时拒绝覆盖。
- 导入成功后只关闭旧 Baton 的自动接单设置，保留房间、人工接力与工作目录。接单台还会持有旧接单锁，防止旧插件重复接单。
- 锁需要人工核对时，先检查会话和任务，不要直接删除 `dispatch.lock` 绕过检查。

接单台私有状态默认在 `~/.dsh/dispatch`；可通过 `DISPATCH_HOME` 更改。Baton 原数据保留在其原目录。两插件可以同时用于人工协作与自动任务；旧 Baton 的自动派单模块应停用后再接入。拆分后的 Baton 源码已移除派单工具，避免重复注册。

## 分支、并发与预览

每单固定开发基线的提交 SHA，创建 `dispatch/<任务>/<仓库>-<后缀>` 分支及独立 worktree；不切换日常仓库分支。追问沿用原会话、任务分支、目录与基线。交付目标只是明确记录的目标分支，插件不会自动 push、merge、发布或删除业务 worktree。

每设备支持 1–4 单并发，默认 1。开发可并发，固定端口预览同一时间只运行一套，沿用已有 Auth 回调地址。切换人工预览需确认；不能抢占 Agent 验证，也不会杀死外部占用端口的程序。可检测 Vite/Next 开发脚本，其余启动方式通过高级参数数组指定，不使用 shell。

预览依赖与本机运行环境需就绪。插件不会复制 `.env`、安装项目依赖或把 localhost 暴露到公网。工作目录规则属于执行约定，不能替代 DSH 自身权限和操作系统沙箱。

## 结果与隐私

结果优先由绑定真实 DSH 会话、轮次和私有令牌的 `dispatch_job_result` 工具持久保存，固定端口使用 `dispatch_job_preview` 工具。文本回报使用 `DISPATCH_RESULT`，同时支持读取旧 `BATON_RESULT`，以核对导入任务的历史证据。接单台不注册 Baton 的同名工具，即使旧 Baton 仍安装也不争用工具名称。

会话空闲不等于交付成功；无有效报告、执行结果不确定或资料无法读取时转入待处理，不自动重跑。飞书只接收受限、脱敏后的结果摘要。资料正文、Prompt、会话历史、路径与凭据留在本机，不通过任务列表或普通快照返回。打开目录的专用本机操作仅使用保留的 manifest。

`reportPending` 表示本机状态上报尚未确认，不表示飞书已送达。飞书通知发送结果不确定时保留原有保守策略，不盲目重发；可通过飞书只读任务状态命令查询。

## 开发验证

```sh
npm test
npm run preview
npm run test:client
DISPATCH_SERVER_BIN=/absolute/path/to/baton-server npm run test:integration
DISPATCH_SERVER_BIN=/absolute/path/to/baton-server FEISHU_BRO_BIN=/absolute/path/to/feishu-bro npm run test:feishu-integration
```

浏览器预览使用明确标记的模拟数据，不会连接真实 DSH、派单服务器或飞书。集成测试运行临时 Rust 服务、Git 仓库和 worktree，以合成 Agent 适配器验证并发、排队、续聊与通知确认，不调用真实模型。
