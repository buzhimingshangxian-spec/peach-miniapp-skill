# Changelog · 版本记录

## [v0.1.0-alpha.3](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/releases/tag/v0.1.0-alpha.3) · 公开 Alpha 测试版 / Pre-release

- 设计确认前可比较方案示意，显式禁止的元素出现冲突时会提示。设计规范、截图、反馈和复测结果绑定工程及需求版本。旧记录可查，失效后不能沿用原任务验收。
- 补齐初始化、设计偏好和反馈草稿的恢复。展示暂停原因、恢复条件和失败差异。恢复前复核版本、任务范围和写权限。
- 保护局部改动范围，修复明确指定但未加引号的短按钮文案可能被错误替换的问题。补充手工记录的 Git 隐私检查。
- 本机在 Mac、Codex 与微信开发者工具上验证，其他平台、真机、真实支付及商业上线仍待验证。详见[已知限制](README.md#验证范围与已知限制)。
- Added visual proposal review, project and requirements isolation, draft recovery and guarded task resumption. Fixed validation for explicit unquoted button labels. Complex visuals still need human review.

- [#4](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/issues/4) 新增可跳过的设计参考、逐图偏好、宿主分析与版本化基线。预览关联已确认规范，文字复测可核验实际元素。Added optional design references, host proposals, approved design versions and simulator text checks.
- [#3](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/issues/3) 新增独立的本地「预览与反馈」模式。支持微信模拟器原图、私有任务、宿主显式领取、复测对比和人工确认。Added a separate simulator review mode with explicit task claiming and before/after captures.
- 新增可选的四步本地工作台，在用户确认后保存私有项目档案。宿主读取后按原流程规划，无本地网页能力时继续使用聊天。
- 修复 [#2](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/issues/2) 中的起步方案问题。按年核算价格、免费期与续费条件，缺项保留未知。区分官方原文、适用判断及实施建议。分开确认项和建议，每轮只推进一个关键决策。
- Added optional local project intake and handoff using the existing project state. Improved annual cost checks, evidence attribution and first-turn planning.

## v0.1.0-alpha.2

### 本版变化

- 外部依赖受阻时，记录原因、影响、恢复条件和现有证据，继续独立且已授权的任务。用户切换目标时保留原项目待办。
- 分开记录用户确认、实际核验和操作授权。查询无结果时保留未知状态。
- 整理项目级[安装说明](docs/INSTALL.md)、[试用示例](docs/EXAMPLES.md)、中英文说明和 [MIT 许可证](LICENSE)。

### 延续的 Alpha 功能

- 新项目从已确认功能、建议、暂定技术路线和一个关键决策开始。已有项目先核对代码与进度。
- 联网时比较适用的云资源方案，区分已核实价格、预算估算和未知项。备案文案只使用已确认的业务事实并明确角色。

### Changes in this version

- Record the cause, impact, recovery conditions and evidence for a blocker. Continue authorized independent work and keep project-specific pending items when the goal changes.
- Track user statements, verification and permissions separately. Keep missing query results unknown.
- Include bilingual overviews, [installation steps](docs/INSTALL.md), [examples](docs/EXAMPLES.md) and the [MIT license](LICENSE).

### Existing Alpha features

- Separate confirmed requirements from ideas and propose a technical direction for new projects. Review current code and progress before resuming an existing one.
- Compare suitable cloud options when online. Distinguish verified quotes, estimates and unknowns. Attribute confirmed filing facts to the correct roles.

验证范围和已知限制见 [中文说明](README.md)。For test coverage and known limitations, see the [English overview](README.en.md).
