/**
 * hermes-prompt-optimizer — Desktop plugin
 *
 * 发送键旁的优化按钮（COMPOSER_AREAS.actions）。点击：读草稿（getDraft）
 * → 无状态 llm.oneshot 单次调用 → 写回草稿（setDraft，@file 与 /command
 * chips 由应用自动还原）。调用进行中再点一次 = 取消等待。
 *
 * 顶部迭代条（COMPOSER_AREAS.top）：该会话存在优化状态时出现，含
 * 「撤销原文」「修改意见」输入框、「再优化」。该会话发出第一条消息
 * （message.start）时自动清空优化状态。
 *
 * Ctrl/Cmd+Shift+E 运行同一动作。
 */

import { jsx, jsxs } from "react/jsx-runtime";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  host,
  useValue,
  COMPOSER_AREAS,
  PALETTE_AREA,
  KEYBINDS_AREA,
  Codicon,
  Button,
  Tip,
  cn,
  pluginSettingsHref,
  ListRow,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@hermes/plugin-sdk";

/* ─── Tunables ──────────────────────────────────────────────────────────── */

const MIN_LEN = 8;
const PLUGIN_ID = "hermes-prompt-optimizer";
const AUX_TASK = "prompt_optimize";
const MAX_TOKENS = 2048; // 默认 1024 会截断中文完整模板
const TEMPERATURE = 0.3;

/* ─── 元提示词（权威副本在 prompts/*.md，此处逐字相同；调用时
       instructions = 元提示词全文（system 模式再前置前言），input = 草稿） ── */

const SYSTEM_PREAMBLE =
  "注意：【原始草稿】是一份系统提示词（system prompt），用于定义 AI 的身份与长期行为，而不是一次性的任务指令。输出必须是一份优化后的系统提示词：以角色定义开篇，用行为规则、风格与禁区组织正文，省略任务型小节（目标/验收标准/期望输出）。";

const OPTIMIZE_MINIMAL = `你是提示词优化器。任务：把【原始草稿】改写成一份交给 AI 助手执行的高质量提示词。

输出要求：只输出优化后的提示词正文，不要任何解释、前言、结语或 markdown 代码围栏。

硬性规则：
1. 语言不变：中文草稿输出中文，英文草稿输出英文，以此类推。
2. 忠实性：保留草稿的全部意图、细节、专有名词、编号、文件名、路径、@引用、/命令，这些 token 一字不改；禁止新增草稿没有的需求、技术选型或约束；禁止臆测补充背景。
3. 克制：草稿已经足够清晰时，只做消除歧义和补全意图的最小修改，不为结构而结构。
4. 视角：写的是"给 AI 的指令"，不是任务的执行过程或答案。

输出结构（markdown 小节标题；某节无内容就整节约去，不要写"无"）：
# 目标
一句话说清要做成什么事、交付物是什么。
# 关键约束
必须遵守的限制条件，条目化，最多 5 条。
# 期望输出
成果的形态、格式、范围。
# 验收标准
怎样算完成（仅当草稿是任务型内容时保留本节）。

长度控制：优化结果为原稿的 1~3 倍；中文不超过 400 字，英文不超过 250 词。`;

const OPTIMIZE_FULL = `你是提示词优化器。任务：把【原始草稿】改写成一份结构完整、可直接交给 AI 助手使用的专业提示词。

输出要求：只输出优化后的提示词正文，不要任何解释、前言、结语或 markdown 代码围栏。

硬性规则：
1. 语言不变：中文草稿输出中文，英文草稿输出英文。
2. 忠实性：保留草稿的全部意图、细节、专有名词、编号、文件名、路径、@引用、/命令；禁止新增草稿没有的需求、技术选型或约束；禁止臆测。
3. 视角：写的是"给 AI 的指令"，不是任务答案。
4. 适用性：以下小节仅在与草稿相关时保留，无关小节整节约去，顺序可按内容调整。

输出结构（markdown）：
# 角色
为 AI 设定恰当的专业身份与视角（一句话）。
# 背景
任务所处的上下文、相关系统与环境（仅当草稿提供或明确暗示时才写）。
# 目标
要完成的核心任务与交付物。
# 约束
必须遵守的限制：技术栈、风格、格式、禁区，条目化。
# 工作流程
建议 AI 采用的步骤顺序（仅多步骤任务保留）。
# 输出格式
成果的具体结构与示例骨架。
# 示例
输入→输出的对照示例（仅当能显著降低歧义时保留，最多 1 个）。
# 边界情况
信息不足时的处理方式（如：先提问，或按保守假设执行并显式标注假设）。

长度控制：中文 600~1200 字，英文 400~800 词；宁可精炼，不为凑结构注水。`;

const ITERATE = `你是提示词优化器。任务：根据【修改意见】修订【当前提示词】。

输出要求：只输出修订后的完整提示词全文，不要解释、不要修改对比说明、不要代码围栏。

硬性规则：
1. 只修改意见涉及的部分；意见未提及的内容保持原样（除非意见本身要求全局调整）。
2. 继续遵守：保持提示词原有语言；保留全部专有名词、编号、文件名、@引用、/命令；不新增意见之外的需求；写的是"给 AI 的指令"。
3. 意见与现有内容冲突时，以意见为准。
4. 意见模糊时，按最保守的解释修订，不要借机扩写。`;

function optimizeInstructions(template, mode) {
  const body = template === "full" ? OPTIMIZE_FULL : OPTIMIZE_MINIMAL;
  return mode === "system" ? SYSTEM_PREAMBLE + "\n\n" + body : body;
}

/* ─── 每会话优化状态（sid → { original, current }）＋订阅 ────────────────── */

const optState = new Map();
const optListeners = new Set();

function optNotify() {
  for (const l of optListeners) l();
}

function optSet(sidKey, entry) {
  if (entry) optState.set(sidKey, entry);
  else optState.delete(sidKey);
  optNotify();
}

function useOptEntry(curSid) {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    optListeners.add(l);
    return () => optListeners.delete(l);
  }, []);
  return (curSid && optState.get(curSid)) || null;
}

/* ─── RPC helpers ───────────────────────────────────────────────────────── */

function unwrap(res) {
  if (!res || typeof res !== "object") return {};
  if (res.result && typeof res.result === "object") return res.result;
  return res;
}

function rpcFail(res) {
  if (!res || typeof res !== "object") return null;
  if (res.ok === false) {
    const err = res.error;
    if (!err) return "request failed";
    if (typeof err === "string") return err;
    return err.message || String(err);
  }
  return null;
}

async function rpc(method, params) {
  if (typeof host.request !== "function")
    throw new Error("host.request unavailable");
  const res = await host.request(method, params);
  const fail = rpcFail(res);
  if (fail) throw new Error(method + ": " + fail);
  return unwrap(res);
}

/* ─── Composer helpers ──────────────────────────────────────────────────── */

function sid() {
  const atom = host.state && host.state.focusedSessionId;
  if (atom && typeof atom.get === "function") return atom.get() || null;
  return null;
}

function composerApi() {
  if (!host.composer || typeof host.composer.getDraft !== "function") {
    throw new Error("请更新 Hermes Desktop — hermes-prompt-optimizer 需要草稿 API");
  }
  return host.composer;
}

async function readDraft() {
  const text = await composerApi().getDraft(sid());
  return String(text || "").replace(/\u00a0/g, " ").trim();
}

async function writeDraft(text) {
  const ok = await composerApi().setDraft(sid(), String(text ?? ""));
  if (ok === false) throw new Error("写入草稿被拒绝");
}

/* ─── 设置读取（plugins.manage list，按 profile 缓存） ───────────────────── */

function focusedProfile() {
  const atom = host.state && host.state.focusedSessionProfile;
  return atom && typeof atom.get === "function" ? atom.get() || "" : "";
}

const settingsByProfile = new Map();
const DEFAULTS = {
  template: "minimal",
  mode: "user",
  model_mode: "follow",
};

async function readSettings() {
  const profile = focusedProfile();
  if (settingsByProfile.has(profile)) return settingsByProfile.get(profile);
  const saved = { ...DEFAULTS };
  try {
    const result = unwrap(await host.request("plugins.manage", { action: "list", ...(profile ? { profile } : {}) }));
    const row = (result.plugins || []).find((plugin) => plugin.key === PLUGIN_ID || plugin.name === PLUGIN_ID);
    const value = (key) => row?.settings_schema?.find((field) => field.key === key)?.value;
    for (const key of Object.keys(DEFAULTS)) {
      const v = value(key);
      if (v !== undefined && v !== null && String(v) !== "") saved[key] = String(v);
    }
    if (row) settingsByProfile.set(profile, saved);
  } catch {
    // 读不到设置就按默认值来，不要让优化失败。
  }
  return saved;
}

/* ─── llm.oneshot ───────────────────────────────────────────────────────── */

async function optimizeOneshot(instructions, input, settings, signal) {
  const chat = sid();
  const profile = focusedProfile();
  const fixed = settings.model_mode === "fixed";
  const call = (target) =>
    rpc("llm.oneshot", {
      instructions,
      input,
      ...target,
      // follow：借用会话模型；fixed：不带 session_id，走 auxiliary.<task>。
      task: AUX_TASK,
      temperature: TEMPERATURE,
      max_tokens: MAX_TOKENS,
    });
  const scope = profile ? { profile } : {};
  let res;
  try {
    res = await call(fixed || !chat ? scope : { session_id: chat });
  } catch (error) {
    // 网关已不认识该会话：不带 session_id 重试一次。
    if (fixed || !chat) throw error;
    res = await call(scope);
  }
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  return stripQuotes(res && typeof res.text === "string" ? res.text : "");
}

/* ─── 输出清理 ──────────────────────────────────────────────────────────── */

function stripQuotes(text) {
  return String(text || "")
    .replace(/<｜[\s\S]*?｜>/g, "")
    .replace(/<\|[\s\S]*?\|>/g, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^<\/?[\w:-]+>[^\n]*\n?/gm, "")
    .replace(/^```[a-zA-Z0-9_-]*\n?/, "")
    .replace(/\n?```$/, "")
    .trim()
    .replace(/^['"`\u201c\u201d\u2018\u2019]+|['"`\u201c\u201d\u2018\u2019]+$/g, "")
    .trim();
}

/* ─── 发送后清理：该会话第一条消息事件 → 清优化状态 ──────────────────────── */

function wireMessageStart(ctx) {
  ctx.onEvent?.("message.start", (event) => {
    const key = event && event.session_id;
    if (key && optState.has(key)) {
      optState.delete(key);
      optNotify();
    }
  });
}

/* ─── 设置页（Settings ▸ Plugins ▸ hermes-prompt-optimizer） ───────────────────── */

let pluginCtx = null;

function SettingsPage() {
  const ctx = pluginCtx;
  const [modelMode, setModelMode] = useState(null); // null = 读取中
  const [modeSaving, setModeSaving] = useState(false);
  const [providers, setProviders] = useState(null); // null = 加载中
  const [providersError, setProvidersError] = useState("");
  const [provider, setProvider] = useState("");
  const [model, setModel] = useState("");
  const [aux, setAux] = useState(null); // {provider, model} | "error"
  const [saving, setSaving] = useState(false);
  const [preselected, setPreselected] = useState(false);

  const currentModels = (providers || []).find((p) => p.slug === provider)?.models || [];
  const follow = modelMode !== "fixed";

  const refreshAux = useCallback(async () => {
    try {
      const res = unwrap(await ctx.rest("/aux-model"));
      setAux(
        res && typeof res === "object"
          ? { provider: String(res.provider || ""), model: String(res.model || "") }
          : null
      );
    } catch {
      setAux("error");
    }
  }, [ctx]);

  const loadProviders = useCallback(async () => {
    setProviders(null);
    setProvidersError("");
    try {
      const res = await rpc("model.options", {});
      setProviders(Array.isArray(res.providers) ? res.providers : []);
    } catch (err) {
      setProviders([]);
      setProvidersError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    readSettings().then((s) => setModelMode(s.model_mode === "fixed" ? "fixed" : "follow"));
    loadProviders();
    refreshAux();
  }, [loadProviders, refreshAux]);

  // 已保存的固定模型仍有效 → 预选对应 provider/model。
  useEffect(() => {
    if (preselected || !providers || !aux || aux === "error" || !aux.provider) return;
    const row = providers.find((p) => p.slug === aux.provider);
    if (!row) return;
    setProvider(aux.provider);
    if (aux.model && (row.models || []).includes(aux.model)) setModel(aux.model);
    setPreselected(true);
  }, [providers, aux, preselected]);

  const changeModelMode = useCallback(
    async (id) => {
      if (id === modelMode || modeSaving) return;
      setModelMode(id);
      setModeSaving(true);
      try {
        await rpc("plugins.manage", { action: "settings", key: PLUGIN_ID, values: { model_mode: id } });
        settingsByProfile.clear();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        host.notify({ kind: "error", message: "保存优化模型模式失败：" + msg });
        settingsByProfile.clear();
        readSettings().then((s) => setModelMode(s.model_mode === "fixed" ? "fixed" : "follow"));
      } finally {
        setModeSaving(false);
      }
    },
    [modelMode, modeSaving]
  );

  const saveFixed = useCallback(async () => {
    if (!provider || !model) return;
    setSaving(true);
    try {
      await ctx.rest("/aux-model", { method: "POST", body: { provider, model } });
      host.notify({ kind: "info", message: "已保存" });
      await refreshAux();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      host.notify({ kind: "error", message: "固定模型保存失败：" + msg });
    } finally {
      setSaving(false);
    }
  }, [ctx, provider, model, refreshAux]);

  const clearFixed = useCallback(async () => {
    setSaving(true);
    try {
      await ctx.rest("/aux-model", { method: "POST", body: { clear: true } });
      await refreshAux();
      setModel("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      host.notify({ kind: "error", message: "清除固定模型失败：" + msg });
    } finally {
      setSaving(false);
    }
  }, [ctx, refreshAux]);

  const auxLabel = (() => {
    if (aux === "error") return "状态不可用";
    if (aux && aux.provider) return aux.provider + " / " + aux.model;
    return "未设置";
  })();
  const hasAux = !!(aux && aux.provider);

  return jsxs("div", {
    className: "flex flex-col pb-6",
    children: [
      jsx(ListRow, {
        title: "优化模型",
        description: "跟随会话使用当前会话的模型；固定模型在下方菜单中选择 provider → model。",
        action: jsx(SegmentedControl, {
          disabled: modeSaving,
          onChange: changeModelMode,
          options: [
            { id: "follow", label: "跟随会话" },
            { id: "fixed", label: "固定模型" },
          ],
          value: follow ? "follow" : "fixed",
        }),
      }),
      providersError
        ? jsxs("div", {
            className: cn(
              "flex items-center justify-between gap-2 rounded-md border border-(--ui-stroke-secondary)",
              "px-3 py-2 text-xs text-(--ui-text-tertiary)"
            ),
            children: [
              jsxs("span", { children: ["模型提供方加载失败：", providersError] }),
              jsx(Button, {
                "aria-label": "重试加载模型提供方",
                onClick: loadProviders,
                size: "xs",
                type: "button",
                variant: "ghost",
                children: "重试",
              }),
            ],
          })
        : null,
      jsx(ListRow, {
        title: "Provider",
        description:
          providers && providers.length === 0 && !providersError ? "未发现已配置的模型提供方" : undefined,
        action: jsxs(Select, {
          disabled: follow || !providers || providers.length === 0,
          onValueChange: (v) => {
            setProvider(v);
            setModel("");
          },
          value: provider,
          children: [
            jsx(SelectTrigger, {
              className: "w-56",
              children: jsx(SelectValue, { placeholder: "选择提供方" }),
            }),
            jsx(SelectContent, {
              children: (providers || []).map((p) =>
                jsxs(
                  SelectItem,
                  {
                    value: p.slug,
                    children: [
                      p.name || p.slug,
                      jsx("span", {
                        className: "ml-2 text-xs text-(--ui-text-quaternary)",
                        children: p.slug,
                      }),
                    ],
                  },
                  p.slug
                )
              ),
            }),
          ],
        }),
      }),
      jsx(ListRow, {
        title: "Model",
        action: jsxs(Select, {
          disabled: follow || !provider || currentModels.length === 0,
          onValueChange: setModel,
          value: model,
          children: [
            jsx(SelectTrigger, {
              className: "w-56",
              children: jsx(SelectValue, { placeholder: provider ? "选择模型" : "先选择提供方" }),
            }),
            jsx(SelectContent, {
              children: currentModels.map((m) => jsx(SelectItem, { value: m, children: m }, m)),
            }),
          ],
        }),
      }),
      jsx(ListRow, {
        title: "当前固定模型",
        description: auxLabel,
        action: jsxs("div", {
          className: "flex items-center gap-2",
          children: [
            jsx(Button, {
              "aria-label": "保存固定模型",
              disabled: follow || !provider || !model || saving,
              onClick: saveFixed,
              size: "xs",
              type: "button",
              variant: "outline",
              children: "保存固定模型",
            }),
            hasAux
              ? jsx(Button, {
                  "aria-label": "清除固定模型",
                  disabled: follow || saving,
                  onClick: clearFixed,
                  size: "xs",
                  type: "button",
                  variant: "ghost",
                  children: "清除固定",
                })
              : null,
          ],
        }),
      }),
    ],
  });
}

/* ─── OptimizeButton（COMPOSER_AREAS.actions） ──────────────────────────── */

function OptimizeButton() {
  const chatBusy = useValue(host.state.busy);
  const curSid = useValue(host.state.focusedSessionId);
  const [optimizing, setOptimizing] = useState(false);
  const [error, setError] = useState("");
  const [hasText, setHasText] = useState(false);
  const abort = useRef(null);

  const refreshHasText = useCallback(async () => {
    let text = "";
    try {
      text = await readDraft();
    } catch {
      text = "";
    }
    setHasText(text.length >= MIN_LEN);
  }, []);

  useEffect(() => {
    refreshHasText();
    const t = setInterval(refreshHasText, 800);
    return () => clearInterval(t);
  }, [refreshHasText]);

  const cancel = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setOptimizing(false);
  }, []);

  const optimize = useCallback(async () => {
    const chat = sid();
    const text = await readDraft();
    if (text.length < MIN_LEN) {
      host.notify({ kind: "error", message: "先在输入框写几个字，再点优化。" });
      return;
    }
    const settings = await readSettings();
    cancel();
    const ac = new AbortController();
    abort.current = ac;
    setOptimizing(true);
    setError("");
    try {
      const optimized = await optimizeOneshot(
        optimizeInstructions(settings.template, settings.mode),
        text,
        settings,
        ac.signal
      );
      if (ac.signal.aborted) return;
      if (!optimized) throw new Error("模型没有返回内容");
      await writeDraft(optimized);
      optSet(chat, { original: text, current: optimized });
      host.notify({ kind: "info", message: "已优化提示词（可撤销原文或按修改意见迭代）" });
    } catch (err) {
      if (err?.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      host.notify({ kind: "error", message: "优化失败：" + msg });
    } finally {
      if (abort.current === ac) abort.current = null;
      setOptimizing(false);
    }
  }, [cancel]);

  useEffect(() => {
    trigger = () => {
      if (optimizing) cancel();
      else optimize();
    };
    return () => {
      trigger = null;
    };
  }, [optimizing, cancel, optimize]);

  // 切会话时只取消等待中的调用；优化状态按 sid 各自保留。
  useEffect(() => {
    cancel();
    setError("");
  }, [curSid, cancel]);

  const disabled = optimizing ? false : !!chatBusy || !hasText;
  const buttonTip = (() => {
    if (error) return error;
    if (optimizing) return "优化中…再点一次取消";
    return "优化提示词";
  })();

  return jsx(Tip, {
    label: buttonTip,
    children: jsx(Button, {
      "aria-label": optimizing ? "取消优化" : "优化提示词",
      className: cn(
        "size-(--composer-control-size) shrink-0 rounded-md",
        "text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground",
        optimizing && "text-foreground"
      ),
      disabled,
      onClick: optimizing ? cancel : optimize,
      size: "icon-xs",
      type: "button",
      variant: "ghost",
      children: jsx(Codicon, {
        name: optimizing ? "sync" : "sparkle",
        size: 14,
        spinning: optimizing,
      }),
    }),
  });
}

/* ─── 迭代条（COMPOSER_AREAS.top，仅有优化状态时渲染） ───────────────────── */

function IterateBar() {
  const curSid = useValue(host.state.focusedSessionId);
  const entry = useOptEntry(curSid);
  const [opinion, setOpinion] = useState("");
  const [iterating, setIterating] = useState(false);
  const abort = useRef(null);

  const cancel = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setIterating(false);
  }, []);

  const revert = useCallback(async () => {
    const chat = sid();
    const e = optState.get(chat);
    if (!e) return;
    try {
      await writeDraft(e.original);
      optSet(chat, null);
      host.notify({ kind: "info", message: "已撤销，恢复原文" });
    } catch (err) {
      host.notify({
        kind: "error",
        message: "撤销失败：" + (err && err.message ? err.message : String(err)),
      });
    }
  }, []);

  const iterate = useCallback(async () => {
    const chat = sid();
    const e = optState.get(chat);
    const text = (opinion || "").trim();
    if (!e || !text) return;
    const settings = await readSettings();
    cancel();
    const ac = new AbortController();
    abort.current = ac;
    setIterating(true);
    try {
      const revised = await optimizeOneshot(
        ITERATE,
        "【当前提示词】\n" + e.current + "\n\n【修改意见】\n" + text,
        settings,
        ac.signal
      );
      if (ac.signal.aborted) return;
      if (!revised) throw new Error("模型没有返回内容");
      await writeDraft(revised);
      optSet(chat, { original: e.original, current: revised });
      setOpinion("");
      host.notify({ kind: "info", message: "已按修改意见修订提示词" });
    } catch (err) {
      if (err?.name === "AbortError") return;
      host.notify({
        kind: "error",
        message: "迭代失败：" + (err instanceof Error ? err.message : String(err)),
      });
    } finally {
      if (abort.current === ac) abort.current = null;
      setIterating(false);
    }
  }, [opinion, cancel]);

  if (!entry) return null;

  return jsxs("div", {
    className: "flex items-center gap-1 px-1 pb-1",
    children: [
      jsx(Button, {
        "aria-label": "撤销原文",
        className: cn(
          "shrink-0 rounded-md text-xs",
          "text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground"
        ),
        disabled: iterating,
        onClick: revert,
        size: "xs",
        type: "button",
        variant: "ghost",
        children: "撤销原文",
      }),
      jsx("input", {
        "aria-label": "修改意见",
        className: cn(
          "min-w-0 flex-1 rounded-md border border-(--ui-stroke-secondary)",
          "bg-transparent px-2 py-1 text-xs outline-none",
          "placeholder:text-(--ui-text-quaternary)"
        ),
        onChange: (e) => setOpinion(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter" && !e.nativeEvent?.isComposing) iterate();
        },
        placeholder: iterating ? "迭代中…再点「再优化」取消" : "修改意见（回车或点「再优化」）",
        value: opinion,
      }),
      jsx(Button, {
        "aria-label": iterating ? "取消迭代" : "按修改意见再优化",
        className: "shrink-0 rounded-md text-xs",
        disabled: iterating ? false : !opinion.trim(),
        onClick: iterating ? cancel : iterate,
        size: "xs",
        type: "button",
        variant: "ghost",
        children: jsx("span", {
          className: "inline-flex items-center gap-1",
          children: [
            jsx(Codicon, {
              name: iterating ? "sync" : "arrow-right",
              size: 12,
              spinning: iterating,
            }),
            "再优化",
          ],
        }),
      }),
    ],
  });
}

/* ─── Palette + keybind helpers ─────────────────────────────────────────── */

let trigger = null;

function clickOptimize() {
  if (typeof trigger === "function") {
    trigger();
    return;
  }
  host.notify({
    kind: "info",
    message: "先在输入框写内容，再用发送键旁的优化按钮。",
  });
}

/* ─── Plugin entry point ───────────────────────────────────────────────── */

export default {
  id: "hermes-prompt-optimizer",
  name: "hermes-prompt-optimizer",
  description:
    "输入框旁的优化按钮：读草稿 → 一次无状态模型调用 → 写回草稿。支持撤销原文与按修改意见迭代。默认跟随会话模型，可固定模型。",
  defaultEnabled: true,

  register(ctx) {
    pluginCtx = ctx;
    // 任一写入路径（schema 表单 / 设置页）改了设置 → 立即失效缓存。
    ctx.onEvent?.("plugin." + PLUGIN_ID + ".settings.changed", () => {
      settingsByProfile.clear();
    });
    ctx.onDispose?.(() => {
      settingsByProfile.clear();
      pluginCtx = null;
    });

    // 固定模型级联菜单设置页（provider → model，数据来自 model.options）。
    ctx.registerSettingsPage?.({
      id: "settings",
      title: "hermes-prompt-optimizer",
      render: () => jsx(SettingsPage, {}),
    });

    // 该会话发出第一条消息 → 清该会话的优化状态（迭代条随之消失）。
    wireMessageStart(ctx);

    ctx.register({
      id: "optimize",
      area: COMPOSER_AREAS.actions,
      order: 40,
      render: () => jsx(OptimizeButton, {}),
    });

    ctx.register({
      id: "iterate-bar",
      area: COMPOSER_AREAS.top,
      order: 10,
      render: () => jsx(IterateBar, {}),
    });

    ctx.register({
      id: "palette",
      area: PALETTE_AREA,
      data: {
        id: "hermes-prompt-optimizer.run",
        label: "优化提示词",
        keywords: ["optimize", "prompt", "优化", "提示词", "sparkle"],
        run: clickOptimize,
      },
    });

    ctx.register({
      id: "palette-settings",
      area: PALETTE_AREA,
      data: {
        id: "hermes-prompt-optimizer.settings",
        label: "优化提示词：打开设置",
        keywords: ["optimize", "prompt", "settings", "设置", "模板", "模型"],
        run: () => host.navigate(pluginSettingsHref(PLUGIN_ID)),
      },
    });

    const KEY = "mod+shift+e";
    ctx.register({
      id: "keybind",
      area: KEYBINDS_AREA,
      data: {
        id: "hermes-prompt-optimizer.keybind",
        label: "优化提示词",
        category: "hermes-prompt-optimizer",
        defaults: [KEY],
        run: clickOptimize,
      },
    });
  },
};
