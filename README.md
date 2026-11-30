# hermes-prompt-optimizer

> 本插件基于 [tuancookiez-hub/hermes-enhance-prompt](https://github.com/tuancookiez-hub/hermes-enhance-prompt)（MIT）由 AI 改造而成：交互重设计、优化模板重写、设置页重建，均由 AI 完成。

一个 [Hermes Desktop](https://hermes-agent.nousresearch.com) 插件：在输入框发送键旁加一颗 **✦ 优化** 按钮，一键把你的提示词草稿改写成结构化提示词并写回输入框——**不发送消息、不进入会话、不消耗会话轮次、不写进聊天记录**。优化以一次无状态模型调用（`llm.oneshot`）完成。

> [!IMPORTANT]
> 本插件依赖 Hermes Desktop 的输入框插件接口（`host.composer` / `COMPOSER_AREAS`），要求 **Hermes ≥ 0.23.0** 的桌面端。CLI / TUI / 消息平台不受支持。

## ✨ 功能

- **一键优化**：点 ✦（或 `Ctrl/Cmd+Shift+E`）读取输入框草稿 → 一次模型调用 → 结构化提示词写回输入框；`@file`、`/command` chips 自动还原；调用进行中再点一次 = 取消等待
- **两种模板 × 两种模式**：精简（目标/关键约束/期望输出/验收标准）或完整（角色/背景/目标/约束/工作流程/输出格式/示例/边界情况）；用户提示词 / 系统提示词两种模式
- **按意见迭代**：优化后输入框上方出现迭代条——「撤销原文」一键恢复原稿；「修改意见」框输入反馈后「再优化」，模型只按意见修订当前版本
- **发送后清理**：该会话发出第一条消息后，优化状态与迭代条自动清除
- **模型路由**：默认跟随当前会话模型；也可在设置页从 Hermes 模型目录中级联选择（先 Provider 后 Model）固定模型，保存立即生效，未设置时回落主模型

## 📦 安装

```bash
git clone https://github.com/OneSakana/hermes-prompt-optimizer.git
cp -r hermes-prompt-optimizer ~/.hermes/plugins/prompt-optimizer
hermes plugins enable prompt-optimizer
```

然后回到 Hermes Desktop：**⌘K → Reload desktop plugins**，并在 **Capabilities ▸ Plugins** 打开 prompt-optimizer 开关（统一包的桌面半边默认关闭）。

## 🗑️ 卸载

```bash
hermes plugins remove prompt-optimizer
rm -rf ~/.hermes/desktop-plugins/prompt-optimizer
```

## 🧪 测试

```bash
node --check desktop/plugin.js        # 语法
node tools/check-template-sync.mjs    # 元提示词内联副本与 prompts/*.md 逐字一致
hermes plugins validate . --json      # 官方插件门禁
```

## 🚀 使用

1. 在输入框写下草稿；
2. 点 **✦ 优化**（发送键旁），稍等片刻，草稿即被替换为结构化提示词；
3. 不满意：迭代条输入修改意见 → **再优化**；想反悔：**撤销原文**；
4. 直接按发送——优化状态自动清理，正常发出。

设置入口：**Settings ▸ Plugins ▸ 提示词优化**（模板、模式、优化模型）。固定模型：模式切「固定模型」→ 菜单先选 Provider 再选 Model（数据来自 Hermes 模型目录 `model.options`，无硬编码清单）→ **保存固定模型**，立即生效；未设置固定模型时自动回落主模型。

## ⚙️ 架构速览

- **Python 半** `__init__.py`：注册 auxiliary 任务槽 `prompt_optimize`——`llm.oneshot` 的 `task` 挂载点，也是固定模型配置（`auxiliary.prompt_optimize`）的生效前提。
- **后端** `dashboard/plugin_api.py`：`GET/POST /api/plugins/prompt-optimizer/aux-model`，读写 config.yaml `auxiliary.prompt_optimize.{provider, model}`（`write_config_key`，保存立即生效，无需重启）。
- **桌面半** `desktop/plugin.js`：`COMPOSER_AREAS.actions` 优化按钮、`COMPOSER_AREAS.top` 迭代条、`KEYBINDS_AREA` 键位、`registerSettingsPage` 设置页（级联模型菜单）；草稿读写走 `host.composer.getDraft/setDraft`（chips 自动还原），优化调用走 `llm.oneshot`（无状态、非 agent 回合，`max_tokens` 2048 / `temperature` 0.3）。
- **元提示词** `prompts/*.md`：优化（精简/完整）与迭代模板，原创撰写；`desktop/plugin.js` 内有逐字相同的内联副本（渲染进程不可读盘），由 `tools/check-template-sync.mjs` 守护同步。
- 每次点击 = 1 次无状态模型调用，无评分、无第二次调用。

## 🙏 致谢

- 基于 [tuancookiez-hub/hermes-enhance-prompt](https://github.com/tuancookiez-hub/hermes-enhance-prompt)（MIT）改造，保留其上游提交历史。
- 优化模板结构与设置项组织方式参考 [linshenkx/prompt-optimizer](https://github.com/linshenkx/prompt-optimizer)（AGPL-3.0）与 [OneSakana/dsh-prompt-optimizer](https://github.com/OneSakana/dsh-prompt-optimizer) 的设计思路；本项目元提示词为原创撰写，未复制 AGPL 项目的文本。

## 📄 许可证

[MIT](./LICENSE)
