# prompt-optimizer

输入框旁的「优化提示词」按钮：把草稿改写成高质量提示词后写回输入框（不发送），支持一键撤销和按修改意见迭代。

版本：0.2.0（固定模型改为设置页级联菜单选择）。

## 功能

- **一键优化**：点击发送键旁的 ✨ 按钮（或 `Ctrl/Cmd+Shift+E`），读取输入框草稿 → 一次无状态模型调用 → 优化后的提示词写回输入框。`@file`、`/command` chips 由应用自动还原。优化进行中再点一次 = 取消等待。
- **撤销原文**：优化后输入框上方出现迭代条，点「撤销原文」恢复原稿并清空优化状态。
- **按意见迭代**：在迭代条的「修改意见」框输入修改意见，点「再优化」（或回车），模型只按意见修订当前提示词。迭代中再点「再优化」= 取消等待。
- **发送后清理**：该会话发出第一条消息后，优化状态自动清除，迭代条消失。
- **模板与模型可配置**（Settings ▸ Plugins ▸ prompt-optimizer）。

## 配置项

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `template` | `minimal` / `full` | `minimal` | 精简（目标/关键约束/期望输出/验收标准）或完整（角色/背景/目标/约束/工作流程/输出格式/示例/边界情况）结构 |
| `mode` | `user` / `system` | `user` | 用户提示词 / 系统提示词。系统模式下按系统提示词的写法优化 |
| `model_mode` | `follow` / `fixed` | `follow` | 跟随会话模型，或固定模型（在设置页菜单中选择） |

## 安装

把本源码目录整体拷贝到 `~/.hermes/plugins/prompt-optimizer/` 即可（该步骤由调度方执行）：

```
cp -r /home/yy/code/hermes_plugins_development/prompt-optimizer ~/.hermes/plugins/
```

## 固定模型的配置说明

打开 **Settings ▸ Plugins ▸ prompt-optimizer** 设置页：

1. 「优化模型」选 **固定模型**；
2. 在 Provider 下拉菜单选择提供方（数据来自 Hermes `model.options`，列出所有已配置的提供方）；
3. 在 Model 下拉菜单选择该提供方下的具体模型；
4. 点 **保存固定模型**，模型写入用户配置的 `auxiliary.prompt_optimize`（通过插件后端 `POST /api/plugins/prompt-optimizer/aux-model`），后续优化调用即使用该模型，改动立即生效、无需重启。

点 **清除固定** 可取消固定。固定模型未设置时按钮不出现或不可用；provider 列表加载失败时显示错误与重试按钮。

注意：`model_mode=fixed` 但 `auxiliary.prompt_optimize` 未配置时，优化调用会回落到主模型。跟随会话模型（`follow`）不受该配置影响。

## 许可与署名

MIT License。基于 tuancookiez-hub 的 [hermes-enhance-prompt](https://github.com/tuancookiez-hub/hermes-enhance-prompt)（MIT）改造，详见 LICENSE。本次改造部分同样以 MIT 发布。
