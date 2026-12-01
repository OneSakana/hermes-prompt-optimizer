"""hermes-prompt-optimizer 的后端路由（挂载在 /api/plugins/hermes-prompt-optimizer/）。

唯一职责：固定模型的选择。把用户的固定模型写进 ``auxiliary.prompt_optimize``，
Hermes 在每次 llm.oneshot 时读取该块，改动立即生效、无需重启网关。

  GET  /aux-model → { ok, task, provider, model }
  POST /aux-model → {provider, model} 固定模型；{"clear": true} 取消固定。

渲染进程不能直接写 config.yaml，所以写配置必须走这里。
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, HTTPException

router = APIRouter()

TASK = "prompt_optimize"
_MAX_FIELD = 200


def _config_path():
    from hermes_cli.config import get_config_path

    return get_config_path()


def _write(key_path: str, value: Any) -> None:
    from hermes_cli.config_backend import write_config_key

    write_config_key(_config_path(), key_path, value)


def _read_task() -> dict[str, str]:
    from hermes_cli.config import load_config_readonly

    config = load_config_readonly() or {}
    aux = config.get("auxiliary") if isinstance(config, dict) else None
    aux = aux if isinstance(aux, dict) else {}
    block = aux.get(TASK)
    block = block if isinstance(block, dict) else {}
    return {
        "provider": str(block.get("provider") or ""),
        "model": str(block.get("model") or ""),
    }


def _clean(payload: dict, key: str) -> str:
    value = payload.get(key)
    if not isinstance(value, str):
        raise HTTPException(status_code=400, detail=f"{key} must be a string")
    value = value.strip()
    if not value:
        raise HTTPException(status_code=400, detail=f"{key} is required")
    if len(value) > _MAX_FIELD:
        raise HTTPException(status_code=400, detail=f"{key} longer than {_MAX_FIELD} chars")
    return value


@router.get("/aux-model")
def read_aux_model() -> dict:
    return {"ok": True, "task": TASK, **_read_task()}


@router.post("/aux-model")
def set_aux_model(payload: dict = Body(default_factory=dict)) -> dict:
    clear = bool(payload.get("clear"))
    if clear:
        # None unsets the key; empty blocks are harmless and stay parseable.
        _write(f"auxiliary.{TASK}.provider", None)
        _write(f"auxiliary.{TASK}.model", None)
    else:
        provider = _clean(payload, "provider")
        model = _clean(payload, "model")
        _write(f"auxiliary.{TASK}.provider", provider)
        _write(f"auxiliary.{TASK}.model", model)
    return {"ok": True, "cleared": clear, **_read_task()}
