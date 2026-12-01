"""hermes-prompt-optimizer — 输入框提示词优化按钮（桌面插件）。

桌面半边（desktop/plugin.js）负责按钮、草稿读写、迭代条和键位。本文件只做
一件事：注册 auxiliary 任务槽 ``prompt_optimize``。新版 Hermes 构建会拒绝
``llm.oneshot`` 携带未注册的任务名（``unknown auxiliary task``），所以这个槽
必须存在；model_mode=fixed 时它也是固定模型的挂载点
（auxiliary.prompt_optimize.provider / .model，由 dashboard/plugin_api.py 写入）。

元提示词的权威副本在 prompts/*.md；桌面半边无法读磁盘文件，故在
desktop/plugin.js 内有一份逐字相同的内联副本。
"""

from __future__ import annotations

import logging

logger = logging.getLogger(__name__)

AUX_TASK = "prompt_optimize"


def register(ctx) -> None:
    """注册 auxiliary 任务槽（照 prompt-enhancer 的 prompt_repair 注册模式）。"""
    add = getattr(ctx, "register_auxiliary_task", None)
    if not callable(add):
        logger.debug("hermes-prompt-optimizer: register_auxiliary_task unavailable")
        return
    try:
        add(
            AUX_TASK,
            display_name="提示词优化",
            description="把输入框草稿改写成高质量提示词。默认跟随会话模型，可在插件设置里固定模型。",
        )
    except Exception as exc:  # noqa: BLE001 - 注册失败不能拖垮插件加载
        logger.debug("hermes-prompt-optimizer: auxiliary task unavailable: %s", exc)
