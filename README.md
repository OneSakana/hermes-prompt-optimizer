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
- **模型路由**：默认跟随当前会话模型；也可在设置页从 Hermes 模型目录中级联选择（先 Provider 后 Model）固定模型，保存立即生效，未设置时自动回落主模型

## 📦 安装

本插件包含两部分代码，分别运行在两个进程中（类比 VS Code 扩展的后台逻辑与界面）：

- **后台部分**（Python + 元提示词 + 配置，运行在 Hermes agent 进程）→ 手动安装到 `plugins/hermes-prompt-optimizer/`（`%HERMES_HOME%` 下）。目录名 = 仓库名 = plugin.yaml 的 `name`，**三者一致，clone 下来直接拷贝即可，无需重命名**；
- **界面部分**（`desktop/plugin.js`，负责输入框按钮/迭代条/设置页等 UI，运行在桌面应用）→ **无需手动安装**：桌面应用会在扫描时自动把它复制到 `desktop-plugins/hermes-prompt-optimizer/`（带 `.hermes-package.json` 标记），并默认停用，等你在界面打开开关。

> ⚠️ 不要把 clone 直接放进 `desktop-plugins/`——那是桌面应用的界面插件目录，CLI 的 plugins 命令不扫描它，且无标记的副本会被当作独立界面插件加载，与本插件自动生成的界面部分冲突（duplicate id）。

### Linux / macOS

```bash
git clone https://github.com/OneSakana/hermes-prompt-optimizer.git
cp -r hermes-prompt-optimizer ~/.hermes/plugins/
hermes plugins enable hermes-prompt-optimizer
hermes gateway restart        # 后台部分（auxiliary.prompt_optimize 任务槽）需网关重启生效
```

### Windows（cmd）

Hermes 安装器把 `HERMES_HOME` 设为 `C:\Users\<用户名>\AppData\Local\hermes`（**没有** `C:\Users\<用户名>\.hermes`），以下路径一律以 `%HERMES_HOME%` 为准：

```bat
git clone https://github.com/OneSakana/hermes-prompt-optimizer.git
xcopy /E /I /Y hermes-prompt-optimizer "%HERMES_HOME%\plugins\hermes-prompt-optimizer"
hermes plugins enable hermes-prompt-optimizer
hermes gateway restart
```

### 收尾（所有平台）

回到 Hermes Desktop：**Ctrl/Cmd+K → Reload desktop plugins**，并在 **Capabilities ▸ Plugins** 打开 hermes-prompt-optimizer 开关（插件的界面部分安装后**默认停用**，不打开开关按钮不会出现）。

验证：`hermes plugins list` 中 hermes-prompt-optimizer 为 enabled；桌面应用开着时，`desktop-plugins/hermes-prompt-optimizer/plugin.js` 会在安装后数秒内自动出现。

## 🗑️ 卸载

Linux / macOS：

```bash
hermes plugins remove hermes-prompt-optimizer
rm -rf ~/.hermes/desktop-plugins/hermes-prompt-optimizer
```

Windows（cmd）：

```bat
hermes plugins remove hermes-prompt-optimizer
rd /s /q "%HERMES_HOME%\desktop-plugins\hermes-prompt-optimizer"
```

## 🛠️ 常见问题

**`hermes plugins enable hermes-prompt-optimizer` 报 `No plugin named 'hermes-prompt-optimizer'`**

插件的后台部分没有安装到 `%HERMES_HOME%\plugins\hermes-prompt-optimizer`。最常见错法：把 clone 直接放进了 `desktop-plugins\`（那是界面目录，CLI 的 plugins 命令不扫描它）。按上文安装步骤重来：`plugins\` 下目录名必须是 `hermes-prompt-optimizer`（= 仓库名 = plugin.yaml 的 `name`，三者一致，无需重命名）。

**enable 成功，但输入框旁没有 ✦ 按钮**

按顺序排查：

1. **Capabilities ▸ Plugins** 里 hermes-prompt-optimizer 开关是否打开——界面部分默认停用，这是最常见原因；
2. `%HERMES_HOME%\desktop-plugins\hermes-prompt-optimizer\plugin.js` 是否存在——不存在说明桌面应用还没有完成自动复制：完全退出桌面应用（含托盘图标）再启动即会触发；
3. `hermes --version` 是否 ≥ 0.23.0——低版本没有 `host.composer` 接口，装上也不会出现按钮，先 `hermes update`。

**Capabilities ▸ Plugins 出现重复条目或 duplicate id 报错**

`desktop-plugins\` 下混入了无 `.hermes-package.json` 标记的手动副本（比如把 clone 直接放了进去）。删掉该副本，只保留 `plugins\hermes-prompt-optimizer`（后台部分）+ 桌面应用自动生成的 `desktop-plugins\hermes-prompt-optimizer`（带标记）。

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

- **Python 部分** `__init__.py`：注册 auxiliary 任务槽 `prompt_optimize`——`llm.oneshot` 的 `task` 挂载点，也是固定模型配置（`auxiliary.prompt_optimize`）的生效前提。
- **后端 API** `dashboard/plugin_api.py`：`GET/POST /api/plugins/hermes-prompt-optimizer/aux-model`，读写 config.yaml `auxiliary.prompt_optimize.{provider, model}`（`write_config_key`，保存立即生效，无需重启）。
- **桌面 UI 部分** `desktop/plugin.js`：`COMPOSER_AREAS.actions` 优化按钮、`COMPOSER_AREAS.top` 迭代条、`KEYBINDS_AREA` 键位、`registerSettingsPage` 设置页（级联模型菜单）；草稿读写走 `host.composer.getDraft/setDraft`（chips 自动还原），优化调用走 `llm.oneshot`（无状态、非 agent 回合，`max_tokens` 2048 / `temperature` 0.3）。
- **元提示词** `prompts/*.md`：优化（精简/完整）与迭代模板，原创撰写；`desktop/plugin.js` 内有逐字相同的内联副本（渲染进程不可读盘），由 `tools/check-template-sync.mjs` 守护同步。
- 每次点击 = 1 次无状态模型调用，无评分、无第二次调用。

## 🙏 致谢

- 基于 [tuancookiez-hub/hermes-enhance-prompt](https://github.com/tuancookiez-hub/hermes-enhance-prompt)（MIT）改造，保留其上游提交历史。
- 优化模板结构与设置项组织方式参考 [linshenkx/prompt-optimizer](https://github.com/linshenkx/prompt-optimizer)（AGPL-3.0）设计思路；本项目元提示词为原创撰写，未复制 AGPL 项目的文本。

## 📄 许可证

[MIT](./LICENSE)
