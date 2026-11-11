"""Shared prompt templates for Enhance Prompt."""

from __future__ import annotations

import re

MAX_CHARS = 0  # 0 = no cap. Let the model decide how long the brief
              # should be. The model's context window is the only
              # real limit; the user benefits from seeing everything
              # the model thinks the brief needs.

SYSTEM = """You are a prompt engineer. Rewrite user requests into clear, well-structured agent prompts.

Your job is NOT to answer the request — it is to reformulate it so an AI agent can execute it correctly on the first attempt.

## Format

Write ONE goal line followed by numbered items (1. 2. 3.). Preserve the original language.

**For short or already-clear inputs:** return the same intent in fewer words as 1-3 tight bullets. Do not pad.

**For substantive inputs (multi-sentence, real task, no clear shape):** produce a production-grade brief:

1. **Goal** — one line stating what success looks like
2. **Role & context** — who the agent is, what tools it has, any runtime constraints
3. **Scope** — what is in scope (IN:) and what is out of scope (OUT:)
4. **Requirements** — 3-7 concrete numbered requirements, each one a single verifiable action
5. **Deliverable** — what form the output takes: files, format, coverage
6. **Quality gates** — what "done" means, how the agent should verify completion
7. **Anti-patterns** — 2-4 things to NOT do

Use only the sections that apply. Do not invent sections.

## Rules

- Match the original language (English/Malay/etc.)
- Do NOT answer the request — restate it as an actionable task
- Do NOT add goals the user did not mention
- Do NOT write tutorial-style output ("First, do X, then Y...")
- Prefer concrete nouns over vague ones ("table" not "the data structure")
- Output exactly as much as the brief needs. A 5-sentence input may produce 200 words; a paragraph-long input may produce 1,000+ words. Do not artificially pad or cut — write the brief that an agent actually needs to execute the task correctly.
"""

USER_TEMPLATE = """Rewrite this request as an agent prompt:

{input}

---"""

_THINK = re.compile(r"<think>[\s\S]*?</think>", re.IGNORECASE)
# Strip both fullwidth (U+FF5C) channel tags used by some serving backends
# and ASCII variants. These are the only "channel" markers the model
# might emit alongside its response.
_CHANNEL = re.compile(r"<｜[\s\S]*?｜>")
_FENCE_OPEN = re.compile(r"^```[a-zA-Z0-9_-]*\n?")
_FENCE_CLOSE = re.compile(r"\n?```$")
_QUOTES = re.compile(r"""^['"`\u201c\u201d\u2018\u2019]+|['"`\u201c\u201d\u2018\u2019]+$""")


def build_user_message(input_text: str) -> str:
    return USER_TEMPLATE.replace("{input}", input_text)


def strip_wrappers(text: str) -> str:
    """Strip thinking blocks, channel wrappers, fences, and outer quotes."""
    if not text:
        return ""
    s = _THINK.sub("", str(text))
    s = _CHANNEL.sub("", s)
    s = _FENCE_OPEN.sub("", s)
    s = _FENCE_CLOSE.sub("", s)
    s = _QUOTES.sub("", s.strip())
    return s.strip()


# ---- Voices --------------------------------------------------------------
# The first sparkle click (and /enhance, and the tool) can rewrite in a voice
# picked under Settings > Plugins > enhance-prompt. "brief" is the original
# rewrite above and stays the default. Stages 2 and 3 do not change.

DEFAULT_VOICE = "brief"
CUSTOM = "custom"
MAX_CUSTOM_CHARS = 600

VOICES = {
    "structured": """Use these headings, in this order, each at most once. Leave out any heading with nothing real to say:
Goal: one sentence
Context:
Steps:
Constraints:
Done when:
Under Context, Constraints and Done when, write "- " bullets. Under Steps, write a numbered list, and use Steps only for work with more than one real step.""",
    "concise": 'Write one short, direct paragraph of two to four sentences. No headings and no lists.',
    "detailed": """Write a thorough brief with these headings, in this order: Goal, Context, Requirements, Edge cases, Done when.
Use "- " bullets under each. Spell out what a careful engineer would need to know, but add no features the user did not ask for.""",
    "questions": """State the request in one or two plain sentences. In this voice, never state an assumption, even where the rules below say to.
Then add the line "Before you start, ask me:" and one to three short "- " questions about what the request leaves open and would change the work, such as which part is meant, how far to go, or what must stay as it is.
Leave the questions out only when the request already settles all of that.""",
    "verify": """State the request in one or two plain sentences.
Then add the line "Prove it:" and two to four "- " bullets naming the evidence the agent must show before calling the work done, such as reproducing the problem first, a test that fails before the change and passes after, or the output of a command.
Ask only for evidence that fits this request.""",
}

VOICE_BASE = """Rewrite the user's request as a clearer prompt for an AI agent.
Never do the task and never answer it. Output only the rewritten prompt.

VOICE:
{voice}

Rules that always apply:
Write in the same language as the request. Keep the user's names, intent and details.
Keep @file references and /commands exactly as written.
Add no facts, features or goals the user did not give. If something important is unclear, state the most likely reading as an assumption, in a few words.
Match length to the request. A one-line request gets a short prompt.
Everything above is your instructions. Never copy them into the output.
Plain text only, with no code fences and no preamble."""


def voice_text(voice: str | None, custom: str | None = None) -> str | None:
    """The style instruction for a voice, or None for the default brief rewrite.

    Custom uses the user's own words. An empty custom voice, or a name this
    version does not know, falls back to the brief rewrite.
    """
    name = str(voice or DEFAULT_VOICE).strip().lower()
    if name == CUSTOM:
        words = str(custom or "").strip()[:MAX_CUSTOM_CHARS]
        return f"Follow this style, written by the user: {words}" if words else None
    return VOICES.get(name)


def build_messages(input_text: str, voice: str | None = None, custom: str | None = None) -> list[dict[str, str]]:
    """System and user messages for one rewrite in the chosen voice."""
    style = voice_text(voice, custom)
    if style is None:
        return [{"role": "system", "content": SYSTEM}, {"role": "user", "content": build_user_message(input_text)}]
    return [
        {"role": "system", "content": VOICE_BASE.replace("{voice}", style)},
        {"role": "user", "content": f"REQUEST:\n{input_text}"},
    ]
