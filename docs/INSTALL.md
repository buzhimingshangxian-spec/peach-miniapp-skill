# 安装与检查 · Installation

[中文说明](../README.md) · [English overview](../README.en.md) · [项目级安装参考 / Codex skills](https://learn.chatgpt.com/docs/build-skills)

## 下载与校验 · Download and verify

从 [v0.1.0-alpha.3](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/releases/tag/v0.1.0-alpha.3) 下载下列两个附件，放到同一个新目录。校验文件对应这个 ZIP。GitHub 另行生成的 Source code 压缩包有不同的摘要。

- [peach-miniapp-skill-v0.1.0-alpha.3.zip](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/releases/download/v0.1.0-alpha.3/peach-miniapp-skill-v0.1.0-alpha.3.zip)
- [peach-miniapp-skill-v0.1.0-alpha.3.zip.sha256](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/releases/download/v0.1.0-alpha.3/peach-miniapp-skill-v0.1.0-alpha.3.zip.sha256)

在下载目录执行以下命令。确认输出的文件名与上面一致且结果为 `OK`，再解压。校验失败时停止安装。

Download both assets to the same directory. On macOS, run the following command there and check for `OK` before extracting the ZIP. The checksum applies only to the named release asset.

```sh
shasum -a 256 -c peach-miniapp-skill-v0.1.0-alpha.3.zip.sha256
```

## 在 Codex 项目中安装

1. 解压 `peach-miniapp-skill-v0.1.0-alpha.3.zip`，在 `peach-miniapp-skill-v0.1.0-alpha.3/` 下找到与 README 同级的 [peach-miniapp-delivery/](../peach-miniapp-delivery/) 文件夹。
2. 在目标项目根目录创建 `.agents/skills/`。若已有同名目录，先核对本地修改并把旧版备份到技能搜索目录之外。复制完整文件夹，避免重复嵌套。
3. 对照下面的目录结构，检查 [SKILL.md](../peach-miniapp-delivery/SKILL.md) 中的 `metadata.version` 是否为 `0.1.0-alpha.3`。从目标项目根目录打开 Codex。
4. 用下面的只读提示核对实际加载的文件。如果技能列表没有刷新，重启 Codex 或直接指定项目级入口。手动读取成功只验证文件可用性，自动触发需要另测。

> $peach-miniapp-delivery 请只读取 .agents/skills/peach-miniapp-delivery/SKILL.md，报告技能名、版本和读取路径，不修改文件。

## Install in a Codex project

1. Extract `peach-miniapp-skill-v0.1.0-alpha.3.zip`. Find the [peach-miniapp-delivery/](../peach-miniapp-delivery/) folder next to the README.
2. Create `.agents/skills/` at the target project root. Review local changes and back up any previous copy outside discovery paths. Copy the entire folder once.
3. Check the layout below. Confirm that `metadata.version` in [SKILL.md](../peach-miniapp-delivery/SKILL.md) is `0.1.0-alpha.3`. Open Codex at the project root.
4. Try the read-only prompt below. If the skill list is stale, restart Codex or specify the entry point directly. Manual loading and implicit activation are separate tests.

> $peach-miniapp-delivery Read only .agents/skills/peach-miniapp-delivery/SKILL.md. Report the skill name, version and path. Do not edit files.

```text
.agents/skills/peach-miniapp-delivery/
├── SKILL.md
├── references/           (12 Markdown files)
├── assets/
│   ├── budget-example.json
│   ├── project-notes.md
│   └── project-state.json
├── workbench/            (copy all files, including design and preview modules)
└── scripts/
    └── budget.py
```

## 本地初始化工作台 · Optional local intake

在空白目标项目中安装技能后，告诉助手你的想法，例如「我想做一家美甲店的预约小程序，请用本地工作台帮我初始化」。宿主有终端、文件读写、Node.js 和本地浏览器能力时可以启动。也可在目标项目根目录手动运行。使用 Node.js 标准库，本机验证版本为 24.21.0，无需安装依赖或配置云账号。

After installation, describe your idea and ask your agent to open the workbench, or run the command below from the new project root. It uses Node.js built-ins (tested on 24.21.0), local file access and a browser. No cloud account is required.

```sh
node .agents/skills/peach-miniapp-delivery/workbench/server.mjs --open
```

1. 浏览器未自动打开时，复制终端的完整 `http://127.0.0.1:端口/#会话值`。端口由系统分配，地址不要转发。按 Ctrl+C 停止。可加 `--once` 在成功保存后退出。宿主可加 `--idea-stdin` 从标准输入提供不超过 500 字的脱敏建议，输入结束后关闭标准输入。
2. 选择类型、填写名称。其余项可跳过。输入后会在 `.peach-miniapp/` 写入 `intake-draft.json` 和忽略规则。看到本机保存提示后，刷新或重新启动可恢复草稿。核对预览并点击「确认并生成项目档案」后才写入 `state.json`，清理对应草稿。不要输入证件、密钥和客户信息。
3. 回到原对话，请助手读取已确认资料，单列建议和未知项，继续规划。也可在相同目录运行下方命令核对摘要。档案内容属于私有资料，请勿提交到 Git。保存本身不会开始规划、部署或购买。
4. 初始化期间重新运行启动命令可继续编辑。工作台绑定启动目录，检测到已有代码、其他档案、阶段推进或目录迁移会拒绝初始化。请按已有项目流程续作。缺少本地能力、只要方案或用户不想填表时直接用聊天。

```sh
node .agents/skills/peach-miniapp-delivery/workbench/server.mjs --read
```

If necessary, open the full loopback URL printed in the terminal. Keep it private. Press Ctrl+C to stop, or add `--once` to stop after saving. Only the type and name are required. Intake, design and feedback drafts are private to the project and its revision. Wait for the local save indicator before closing the tab. After confirmation, ask the host to read the private state and continue planning. Use `--read` to inspect the summary. Before development, you can reopen the saved form from the same directory. For existing projects or hosts without local tools, continue in chat.

开发仓库的 [workbench/server.mjs](../workbench/server.mjs) 是相同入口的转发脚本。可在新建空目录中用该脚本的绝对路径启动，不要把技能仓库本身当作目标项目。运行 `node --test workbench/*.test.mjs` 和 `python3 -B tests/test_budget.py -v` 时则在技能仓库根目录执行。

## 设计参考 · Design references

初始化后点「下一步 · 设计参考」，或从预览页点「设计参考」。使用 `--once` 保存后服务会停止，可以在生成过项目档案的目录或已选定的原生小程序工程中单独启动。与预览一样，用终端显示的完整本机地址访问，按 Ctrl+C 停止。不要将会话地址或项目资料提交到仓库。

```sh
WB=.agents/skills/peach-miniapp-delivery/workbench/server.mjs
node "$WB" --design --open
```

1. 最多 6 份参考。每份可提供授权的静态 PNG（非隔行）或 JPEG、名称、网址和各自的借鉴与避开项。单张不超过 4 MiB、2000 万像素和单边 12000 像素，合计不超过 12 MiB。设计稿或录屏请先导出代表画面。原图会保留元数据，请先脱敏。网址只记录，不自动抓取。
2. 选择风格和关注点，写清喜欢、不喜欢及明确禁止的元素。没有参考时可只填文字，或点「跳过参考」。回到对话请助手按[设计规则](../peach-miniapp-delivery/references/design.md)读取资料、分析和提交方案，无参考给出 2–3 个方向。宿主用 `--design --read` 读取、`--design --template` 生成结构、`--design --propose` 从标准输入收取填好的 JSON。缺少图像或网页能力时说明限制，继续文字沟通。
3. 回到「选择方案」，核对实际读取结果、未知项和建议。先比较设计示意或对应的微信模拟器截图。示意图仅用于讨论视觉方向。核对需求版本和禁止项，选择并勾选后点击「确认并保存设计基线」。项目同级的 `.<工程名>.peach-design/` 保存图片、design.json 和各版基线。从 `--design --read` 的 `baseline.file` 查看生效文件。旧版和已移除的图片仍留本机，注意私有备份。工作台不会自动唤醒助手。
4. 让助手先读基线再开发，经授权从测试工程获取真实预览。仅改按钮时要保留其他样式，核对差异与复测图。重新提交偏好会作废未确认方案。替换已确认设计需先说明影响并重新确认。原图关联的基线变化后要重新取图。

Use the optional design screen after intake or from the preview workspace. Add up to six authorized references, or skip them. Ask the host to inspect the actual sources and submit proposals. Choose and explicitly confirm one to create a versioned baseline. Private images and historical versions remain in the project-specific sibling directory `.<project>.peach-design/`, outside the Mini Program package. Check `--design --read` before editing. The local web page does not fetch links or run an agent.

## 真实预览与反馈 · Simulator review

从**已明确选定的本地测试工程**根目录启动，目录中需有 project.config.json 和原生小程序源码。用测试号，确认不会访问正式资源或计费。本版在 Mac 上验证了默认安装的微信开发者工具 2.02.2609240 和其自带的 wechatide（Codex 客户端）。需要登录和相应的本机客户端授权，未要求额外安装 npm 自动化库。无工具时仍可在空白工程使用原初始化模式。

```sh
node .agents/skills/peach-miniapp-delivery/workbench/server.mjs --preview --open
```

1. 核对显示的工程绝对路径并选择已注册页面。需要切换工程时停止服务，在另一目录启动。浏览器不能输入任意工程路径。工具会打开工程并重编译指定页面。该模式适用于无需参数、无真实交易的本地前端页面。
2. 对照真图、标题、时间与版本填写意见，提交后在对话中请助手领取。工作台会定期读取本地状态，不会自动启动助手。宿主按[领取与复测说明](../peach-miniapp-delivery/references/testing.md)操作。复测后可点图放大，确认或继续反馈。每个工程同一时间处理一条任务。意见草稿仅恢复到原项目、原需求和原截图。历史截图可查看，失效后请撤回旧任务并重新取图。主动暂停时可复制恢复指令给助手，复测失败时展开差异核对，再请助手修正并重试。
3. 小程序源码在子目录时，私有文件默认位于工程的 `.peach-miniapp/preview/`。当源码根与工程根相同时，为避免数据被打包，使用与工程同级的 `.<工程名>.peach-preview/`。目录包含 Git 忽略规则、review.json 和原图。移动工程、切换测试号或改动已记录的源码会触发保护。请勿提交或转发私有内容。
4. 不支持的环境请使用原有聊天与初始化流程。不会用网页示意图代替真实模拟器。代码基线不含 Git 元数据、宿主配置、node_modules、私有项目记录和开发者工具的个人配置。遇到软链接、单文件超过 32 MB、总量超过 128 MB 或超过一万个文件的工程会停止扫描。

Use a trusted test project with a test account and no production side effects. Start in its root and verify the page. The browser saves feedback locally. Ask the host explicitly to claim it and retest. A paused task can be resumed by the host after rechecking the original scope, permissions and version. Outdated captures are for historical review only. Review both simulator captures before approving. This mode uses the standard Mac installation and the bundled Codex client interface. Other environments can use the original chat and intake flow.

## 可选的离线检查 · Optional offline check

有 Python 3 时，可从目标项目根目录运行下列命令。脚本使用标准库，读取虚构的年度预算示例，输出 JSON。缺少 Python 时仍可阅读并使用技能文档。

With Python 3 available, run this from the target project root. The optional helper uses only the standard library and prints JSON for a fictional annual budget. The skill documents can be used without Python.

```sh
python3 .agents/skills/peach-miniapp-delivery/scripts/budget.py .agents/skills/peach-miniapp-delivery/assets/budget-example.json
```

示例域名价格未知，两年 `required_total` 都应为 `null`。首年 `status` 为 `INCOMPLETE`。次年未设上限，显示 `NO_LIMIT`。计算器不联网，不购买资源。

The domain price is missing, so both years have a `null` required total. Expect `INCOMPLETE` in year one and `NO_LIMIT` in year two because the second year has no spending limit. The calculator works offline and makes no purchases.

## 更新、隐私与其他宿主 · Updates, privacy and other hosts

- 升级时替换已备份的技能目录，复查版本和本地修改。卸载仅移走技能目录。私有项目记录可能位于 `.peach-miniapp/`，请在目标项目中单独检查忽略规则。宿主手写笔记前，核对文件未被 Git 跟踪且已忽略。预览目录的忽略规则可能只覆盖该子目录。详见[项目记忆与权限](../peach-miniapp-delivery/references/memory-and-capabilities.md)。再分发时请保留 [MIT 许可与版权声明](../LICENSE)。
- When upgrading, replace the backed-up skill folder and check its version and local changes. To uninstall, remove only the skill folder. Review the target project's ignore rules for private `.peach-miniapp/` records. Keep the [MIT license and copyright notice](../LICENSE) when redistributing.
- 其他 Agent 尚未实测。按宿主文档确认支持的入口，必要时手动提供主文件和相关参考资料。
- Other agents remain untested. Consult the host's instructions or supply the entry file and relevant references manually.
