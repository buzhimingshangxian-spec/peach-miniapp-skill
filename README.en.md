# Peach MiniApp Delivery

[中文](README.md) · [Installation](docs/INSTALL.md) · [Examples](docs/EXAMPLES.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

**[v0.1.0-alpha.3 · Public Alpha pre-release](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/releases/tag/v0.1.0-alpha.3)** for developers using AI coding tools to build WeChat Mini Programs for mainland China. The skill instructions are primarily in Chinese.

[Download the complete ZIP](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/releases/download/v0.1.0-alpha.3/peach-miniapp-skill-v0.1.0-alpha.3.zip) · [SHA-256 checksum](https://github.com/buzhimingshangxian-spec/peach-miniapp-skill/releases/download/v0.1.0-alpha.3/peach-miniapp-skill-v0.1.0-alpha.3.zip.sha256)

Start with a business idea or ask Codex to continue a specific change in an existing project. The skill keeps confirmed requirements, proposals and test evidence separate so the next session can pick up the work.

| Task | What to ask for |
| --- | --- |
| Plan a first version | Map roles to features, outline pages and propose a frontend, backend and database. Resolve one key decision at a time. |
| Prepare a filing or budget | Draft a description from confirmed facts. With web access, compare suitable providers on first-year and renewal costs, eligibility, filing conditions and maintenance. |
| Continue an existing project | Read project notes, relevant code and pending changes. Make the authorized edit and report the diff and checks. |
| Prepare delivery | Test, deploy and collect evidence where the tools and permissions allow. Continue independent work if an external dependency is unavailable. |

## What’s new

1. Review a four-step local intake and let your agent plan from the confirmed project record.
2. Upload authorized references or skip them. The agent analyzes the sources it can read and separates observations from preferences and suggestions. Compare concept previews before approving a versioned design baseline.
3. Capture a running page in WeChat DevTools, send feedback and ask the agent to claim it. Check the scope of the change, rebuild and compare the two simulator images before approval.
4. Restore private drafts after restarting. Projects and requirement revisions keep their own records. Outdated designs, images and tasks remain historical. Recheck the version and permissions before resuming a paused task. Inspect reported differences before retrying a failed verification.

## Try it in a test project

1. Copy the entire [peach-miniapp-delivery/](peach-miniapp-delivery/) folder from the extracted repository into the target project's `.agents/skills/` directory. Keep all subdirectories.
2. Open Codex at the project root. Verify the entry point is `.agents/skills/peach-miniapp-delivery/SKILL.md`. Specify that path if another skill has the same name.
3. Start with a read-only task and check the reported version and scope.

> $peach-miniapp-delivery Read the project-level SKILL.md and report its version. Plan a booking Mini Program for an art studio. Students choose a class and time. Teachers manage bookings. Give me a plan only and leave files unchanged.

For a new project, try the [optional Chinese-language workbench](docs/INSTALL.md). From an empty project with the skill installed, run the following command. It requires a local Node.js runtime, file access and a browser. You can also stay in chat.

```sh
node .agents/skills/peach-miniapp-delivery/workbench/server.mjs --open
```

If the browser does not open, copy the full local URL from the terminal. Review and save the form, then ask your agent to read `.peach-miniapp/state.json` and continue planning. Stop with Ctrl+C. Before development starts, restart in the same directory to edit the saved intake.

After intake, open Design References (设计参考) or run `node .agents/skills/peach-miniapp-delivery/workbench/server.mjs --design --open` in an initialized project or an existing Mini Program. Annotate each reference or skip this step and ask the host for two or three options. Confirm a proposal to save a private versioned design baseline. Later edits should stay within the requested scope. See the [guide](docs/INSTALL.md).

For a trusted local test Mini Program, run `node .agents/skills/peach-miniapp-delivery/workbench/server.mjs --preview --open` from the target root. Check the path and page, capture the simulator, submit feedback, then ask the host to claim the task. Compare the two captures before accepting. The [preview workflow](docs/INSTALL.md) has been exercised with Codex and WeChat DevTools on macOS only.

For an existing project, try a small edit.

> $peach-miniapp-delivery Read the project notes and home page code. Change only the label “View orders” to “My bookings”. Preserve styling and click behavior. Report the files changed, the diff and the checks you ran.

See [setup and troubleshooting](docs/INSTALL.md) for the directory layout and optional offline budget calculator. [More examples](docs/EXAMPLES.md) cover filing drafts and blocked work.

## Evidence and known limitations

- Earlier local Alpha trials covered a project plan, two button labels in a sample and read-only continuation in a real project. The filing draft passed checks for the business description, scope, role attribution and draft wording. Checking the official form fields and submitting the filing were outside that test and were not performed.
- On macOS with Codex and WeChat DevTools, local acceptance covered intake, design approval, real simulator screenshots, feedback, a scoped text edit, a rebuild and simulated user approval. The tested code passed 47 workbench checks and 6 budget tests. Simulator evidence was collected separately from test doubles.
- The workbench can check specific labels and source changes. Complex visuals, dynamic layouts and cross-color-space consistency still need human review. Host capabilities determine whether images or links can be read.
- Full compatibility with other agents, Windows, Linux and physical devices remains unverified. Status polling does not guarantee automatic agent activation. The verified workflow uses an explicit request to claim feedback.
- Official filing and category checks in the WeChat console are incomplete. Real payments and production launch have not been verified end to end. This Alpha covers local trials only.
- Two isolated tests explicitly loaded alpha.2. They covered continuing independent work and preparing the local part of a blocked task. Implicit activation, unrelated prompts, other agents and a full development-to-production run remain unverified. Cross-agent support is a goal.
- File access, web access, terminal commands and account permissions depend on the host. Missing prices and official requirements stay unverified. When commands cannot run, ask for a checklist and the remaining commands.
- The user completes and submits official filings. Purchases, billable calls, production changes, review submissions and releases require specific authorization. Keep credentials, identity documents, private records, customer data and raw logs out of public repositories.

When reporting an issue, include the version, host, minimal redacted steps, expected result and actual result. Remove account details and identifiers from screenshots.

[MIT License](LICENSE) · Copyright (c) 2026 Peach Software Studio
