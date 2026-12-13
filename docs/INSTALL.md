# 安装与检查 · Installation

[中文说明](../README.md) · [English overview](../README.en.md) · [项目级安装参考 / Codex skills](https://learn.chatgpt.com/docs/build-skills)

## 在 Codex 项目中安装

1. 解压 `v0.1.0-alpha.2` 源码包，找到与 README 同级的 [peach-miniapp-delivery/](../peach-miniapp-delivery/) 文件夹。
2. 在目标项目根目录创建 `.agents/skills/`。若已有同名目录，先核对本地修改并把旧版备份到技能搜索目录之外。复制完整文件夹，避免重复嵌套。
3. 对照下面的目录结构，检查 [SKILL.md](../peach-miniapp-delivery/SKILL.md) 中的 `metadata.version` 是否为 `0.1.0-alpha.2`。从目标项目根目录打开 Codex。
4. 用下面的只读提示核对实际加载的文件。如果技能列表没有刷新，重启 Codex 或直接指定项目级入口。手动读取成功只验证文件可用性，自动触发需要另测。

> $peach-miniapp-delivery 请只读取 .agents/skills/peach-miniapp-delivery/SKILL.md，报告技能名、版本和读取路径，不修改文件。

## Install in a Codex project

1. Extract the `v0.1.0-alpha.2` source archive. Find the [peach-miniapp-delivery/](../peach-miniapp-delivery/) folder next to the README.
2. Create `.agents/skills/` at the target project root. Review local changes and back up any previous copy outside discovery paths. Copy the entire folder once.
3. Check the layout below. Confirm that `metadata.version` in [SKILL.md](../peach-miniapp-delivery/SKILL.md) is `0.1.0-alpha.2`. Open Codex at the project root.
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
└── scripts/
    └── budget.py
```

## 可选的离线检查 · Optional offline check

有 Python 3 时，可从目标项目根目录运行下列命令。脚本使用标准库，读取虚构的年度预算示例，输出 JSON。缺少 Python 时仍可阅读并使用技能文档。

With Python 3 available, run this from the target project root. The optional helper uses only the standard library and prints JSON for a fictional annual budget. The skill documents can be used without Python.

```sh
python3 .agents/skills/peach-miniapp-delivery/scripts/budget.py .agents/skills/peach-miniapp-delivery/assets/budget-example.json
```

示例域名价格未知，两年 `required_total` 都应为 `null`。首年 `status` 为 `INCOMPLETE`。次年未设上限，显示 `NO_LIMIT`。计算器不联网，不购买资源。

The domain price is missing, so both years have a `null` required total. Expect `INCOMPLETE` in year one and `NO_LIMIT` in year two because the second year has no spending limit. The calculator works offline and makes no purchases.

## 更新、隐私与其他宿主 · Updates, privacy and other hosts

- 升级时替换已备份的技能目录，复查版本和本地修改。卸载仅移走技能目录。私有项目记录可能位于 `.peach-miniapp/`，请在目标项目中单独检查忽略规则。再分发时请保留 [MIT 许可与版权声明](../LICENSE)。
- When upgrading, replace the backed-up skill folder and check its version and local changes. To uninstall, remove only the skill folder. Review the target project's ignore rules for private `.peach-miniapp/` records. Keep the [MIT license and copyright notice](../LICENSE) when redistributing.
- 其他 Agent 尚未实测。按宿主文档确认支持的入口，必要时手动提供主文件和相关参考资料。
- Other agents remain untested. Consult the host's instructions or supply the entry file and relevant references manually.
