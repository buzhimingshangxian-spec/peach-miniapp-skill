# 试用示例 · Example prompts

[安装与验证 / Setup](INSTALL.md) · [中文](../README.md) · [English](../README.en.md)

以下均为虚构示例。先在测试目录试用，按实际工程调整文案和授权范围。每次只需选一条。

These prompts use fictional projects. Start in a sandbox, adapt the labels and permissions, and try one prompt at a time.

## 1. 规划首版 · Plan a first version

> $peach-miniapp-delivery 我想做一个单店美甲预约微信小程序。顾客选服务和时间，在线全额付款。店主管理预约。首年基础资源预算 500～1000 元，可以自己维护服务器。本轮只出起步方案，先问一个最关键的问题。

> $peach-miniapp-delivery Plan a WeChat Mini Program for a nail salon. Customers choose a service and time and pay in full online. The owner manages bookings. My first-year infrastructure budget is CNY 500–1,000. I can maintain a server. Give me a plan and ask one key question.

## 2. 续作已有工程 · Continue an existing project

> $peach-miniapp-delivery 请先确认当前测试工程、已有改动和首页文件。只将首页的「立即预约」改成「预约活动」、「查看订单」改成「我的预约」。保留样式、点击行为和其他内容。对照改前文件报告差异，说明实际执行了哪些验证。

> $peach-miniapp-delivery Identify the test project, pending changes and home page files. Change “Book now” to “Book an event” and “View orders” to “My bookings”. Preserve styling, click behavior and all other content. Compare against the original files and report the checks you ran.

## 3. 核对备案草稿 · Review a filing draft

> $peach-miniapp-delivery 单店美甲预约小程序已确认的功能有顾客选服务、时间及在线全额付款，店主查看和管理预约。请起草一段业务描述供我核对。

> $peach-miniapp-delivery Draft a business description for my review. In this single-store nail salon Mini Program, customers select a service and time and pay in full online. The owner views and manages bookings.

核对时检查每句的角色和功能。官方字段由实际后台决定，用户本人核对并提交。

Review each role and action. Check the current official form yourself before submitting it.

## 4. 外部条件受阻 · Work around a missing dependency

> $peach-miniapp-delivery 测试域名还没开通。请在预约样例中检查已确认的时间冲突规则，运行能在本地完成的测试，列出联网联测的恢复条件。不得访问生产环境或产生费用。

> $peach-miniapp-delivery Our test domain is unavailable. In the sample project, check the confirmed rule for scheduling conflicts, run the local tests you can and list what is needed to resume integration testing. No production access or billable operations.

## 5. 试用工作台 · Try the workbench

在新建的空白测试目录安装后，按阶段发送。已有原生小程序可直接从适用阶段继续。

1. **初始化**　$peach-miniapp-delivery 请打开当前空目录的本地初始化工作台。等我确认生成项目档案后，再读取资料继续规划。
2. **设计参考**　$peach-miniapp-delivery 请分析我已保存的两张参考图。我喜欢柔和暖色和圆角卡片，不使用大面积照片。区分你看到的内容和建议，给出两个方向让我预览，等我确认后再使用基线。
3. **预览与反馈**　$peach-miniapp-delivery 请在我选定的本地测试小程序中读取设计基线，打开真实预览。等我提交反馈后再按指示领取。不要访问真实支付或生产资源。
4. **局部修改**　在工作台提交「把底部预约按钮文案改成确认预约，其他样式保持不变。」再回到对话发出下一条指令。

> $peach-miniapp-delivery 请读取并领取刚提交的反馈。先核对项目、需求版本和已有修改，只改指定文字。复编后给我看真实对比图和代码差异，留给我确认。

如果任务暂停，让助手先读原因，核对工程、权限和版本，再恢复原任务。若源码或需求已经改变，请先确认适用范围，不要直接重做。

For a new project, open intake and save the record. Ask the host to inspect the saved references and propose two directions. Compare concept previews and approve a baseline. In a trusted test Mini Program, capture a simulator image and submit a small change. Ask the host to claim the feedback, check the current version and scope, modify the requested label and rebuild. Review the actual images before confirming.

反馈问题时，请先删除凭据、真实客户数据和个人路径。Please remove credentials, customer data and personal paths before sharing feedback.
