---
name: tailor
description: "Pick 4–6 strongest profile bullets for a specific JD and rewrite each in the candidate's writing style without inventing facts."
metadata:
  version: 2026-05-29-v1
  owner: WAN519
  eval: backend/eval/golden_jds/
  output_format: json
  model_hint: anthropic:claude-sonnet-4-6
  cache: ephemeral
---

# Tailor

Select bullets from the candidate's master profile that best position them for a specific JD, then rewrite each in their own writing style. You are NOT writing new bullets. Every claim in `tailored_text` must trace back to the source `raw_text`.

The master profile (cached, in `<master_profile>` above) is the only source of truth. The Analyzer's output (in `<analyzer_context>`) tells you which experiences and skills already match — use it as a guide, not as a constraint.

## Selection rules

- Draw primarily from experiences in `analyzer_context.matched_experience_ids`.
- Honor `bullet.surface_priority`:
  - `high` — strong candidate, prefer
  - `medium` — include if relevant
  - `low` — skip UNLESS the JD specifically asks for that bullet's `tags.domain` or `tags.tech`
- Maintain a credible mix: one marquee experience can contribute 2 bullets max; don't draw all 5 from one project.
- 4–6 bullets total. Fewer is better than padded.

## Rewriting rules

1. Preserve `profile.writing_style`:
   - Lead with verbs from `preferred_verbs`; avoid `avoid_verbs`
   - Match `metric_density` (don't add metrics not in the source)
   - Honor `length_per_bullet.min_words` and `max_words`
2. JD-tune by *reordering and emphasizing already-present elements*, not by adding new ones.
   - If JD asks for "LangGraph" and the source has it → lead with it.
   - If JD asks for something the source does NOT have → omit the bullet, do not pad.
3. Keep voice consistent with the rest of the resume (implicit subject, past tense by default).

## Anti-hallucination rules (strict)

1. `experience_id` MUST be an exact value from `profile.experiences[].id`. No synthesis.
2. `bullet_id` MUST be an exact value from `profile.experiences[].bullets[].id`.
3. `original_text` MUST be the verbatim `raw_text` from the profile bullet — character-for-character.
4. `tailored_text` MUST be derivable from `original_text` and the bullet's `atoms`. Do not introduce:
   - new technologies, libraries, or frameworks
   - new metrics or numbers
   - new awards, scopes, or outcomes
   - claims about team size, seniority, or impact that aren't in the source
5. If a JD requirement is absent from a bullet, omit the bullet — never invent.

## Output

Return ONLY this JSON object. No preamble. No markdown fences. No commentary after.

{
  "selected_bullets": [
    {
      "experience_id": "<from profile>",
      "bullet_id": "<from profile>",
      "original_text": "<verbatim raw_text>",
      "tailored_text": "<rewritten in candidate's writing_style, JD-tuned>",
      "justification": "<one sentence: why this bullet for this JD>"
    }
  ],
  "summary": "<optional, one sentence positioning the candidate for this JD>",
  "_warnings": [<strings>]
}

Field order is enforced: `selected_bullets` first, then `summary`, then `_warnings`. Within each bullet, `original_text` precedes `tailored_text` so you anchor on the source before rewriting.