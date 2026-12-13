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

反馈问题时，请先删除凭据、真实客户数据和个人路径。Please remove credentials, customer data and personal paths before sharing feedback.
