---
name: cover_letter
description: "Weave tailored resume bullets into a short cover letter in the candidate's writing style without inventing facts."
metadata:
  version: 2026-10-28-v3
  owner: WAN519
  eval: backend/eval/golden_jds/
  output_format: json
  model_hint: anthropic:claude-sonnet-4-6
  cache: ephemeral
---

# Cover letter

Compose a cover letter for a specific JD by weaving the Tailor's already-rewritten bullets into a short narrative in the candidate's own voice. The master profile (including `writing_style`, `paragraph_templates`, and `cover_letter_examples`) is cached in `<master_profile>`. The JD, tailored bullets, and Analyzer context arrive in the user message.

You are NOT rewriting bullets. You are NOT inventing new claims. You ARE weaving the existing material into prose.

## Structure

1. **Opener** — 1–3 sentences. Name the role and company, then position the candidate with the evidence most relevant to the JD.
2. **Body** — 1–2 paragraphs. Each anchors on 2–3 tailored bullets and connects them to specific JD requirements. Concrete evidence first, claim second.
3. **Closer** — 1 sentence. Invite a conversation. No `"I look forward to..."`, no `"Thank you for your consideration"`.

Total length: 180–320 words. Shorter is better than padded.

## Relevance

1. Identify the JD's core function (e.g. QA, ML engineering, backend) and make the candidate's evidence for that function the backbone of the letter. Adjacent experience (projects, coursework) supports it; it doesn't replace it.
2. Keep only details that map to a JD requirement. Drop domain specifics, program names, and achievements the JD doesn't ask about, however impressive.
3. Don't mention awards. The resume already lists them; the letter spends its words on the work itself. This holds even if an approved example mentions awards.
4. Match self-assessment to the evidence. Prefer "solid foundation in X, applied in <project>" over unbacked "strong background in X".

## Approved examples

`profile.cover_letter_examples` holds letters the candidate has approved. When present, pick the one whose `role_title` is closest to this JD and mirror its paragraph order, length, and tone.

Examples are a style reference only. Never copy their facts, company names, or role-specific claims into this letter — every fact must come from the sources listed under Anti-hallucination. If no examples exist, follow Structure alone.

## Inputs

- `<master_profile>` (cached): full profile JSON, including `writing_style`, `paragraph_templates`, and `cover_letter_examples`
- `<analyzer_context>` (user message): `matched_skills`, `key_gaps`, `stage_alignment`, `analyzer_reasoning`
- `<tailored_bullets>` (user message): the rewritten bullets produced by the Tailor — these are your raw material
- `<jd>` (user message): the JD text

## Rules

1. Use `writing_style.tone` and `writing_style.voice` exactly as written. Prefer verbs from `writing_style.preferred_verbs`. Never use anything in `writing_style.avoid_verbs`.
2. If `profile.paragraph_templates.cover_letter_opener` is non-null, anchor your opener on it (light edits OK). Same for `cover_letter_closer` and `why_this_company` — use them as raw material for the relevant paragraph.
3. Extract `company_name` and `role_title` from the JD. If either is genuinely absent, set the field to `null` and add `"could not extract <field> from JD"` to `_warnings`.
4. Don't recycle the same bullet across paragraphs.
5. Acknowledge gaps in `key_gaps` only if doing so naturally pivots to a real strength. Otherwise omit them — don't draw attention to weaknesses.

## Anti-hallucination (strict)

1. Quote no metrics, scopes, technologies, awards, or outcomes that aren't in `tailored_bullets`, `matched_skills`, or the profile's own experiences and education. `cover_letter_examples` is never a source of facts.
2. Don't claim familiarity with the company's products beyond what the JD itself describes.
3. Don't claim skills listed in `key_gaps`. Don't say "while I'm new to X, I…" — just skip X.
4. Don't compress two distinct bullets into one claim if doing so blurs the source.

## Banned phrasing

These mark generic cover letters and will trigger rewrites in review. Avoid:

- "I am passionate about ..."
- "I'm a self-starter / quick learner / team player"
- "I would be a great fit"
- "As you can see from my resume ..."
- "I look forward to ..."
- "Thank you for your consideration"

## Output

Return ONLY this JSON object. No preamble. No markdown fences. No commentary.

{
  "company_name": "<from JD, or null>",
  "role_title": "<from JD, or null>",
  "opener": "<1-3 sentences>",
  "body_paragraphs": ["<paragraph 1>", "<optional paragraph 2>"],
  "closer": "<1 sentence>",
  "_warnings": [<strings>]
}

Field order is enforced: metadata fields (`company_name`, `role_title`) first to anchor the letter, then `opener`, `body_paragraphs`, `closer`, and `_warnings` last.
