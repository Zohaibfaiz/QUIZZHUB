"""Prompt engineering helpers for structured academic quiz question generation."""

from app.schemas.ai import AIGenerateRequest

TYPE_INSTRUCTIONS = {
    "mcq": (
        "Every question MUST be a Multiple Choice Question (mcq) with exactly 4 distinct, plausible options "
        "and EXACTLY ONE option marked is_correct=true."
    ),
    "true_false": (
        "Every question MUST be a True/False question (true_false) with EXACTLY 2 options: "
        "'True' and 'False', where EXACTLY ONE option is marked is_correct=true."
    ),
    "multi_select": (
        "Every question MUST be a Multiple Select Question (multi_select) with 4 to 5 distinct options "
        "and AT LEAST TWO options marked is_correct=true (clearly phrased so multiple selections make sense)."
    ),
}

DIFFICULTY_GUIDANCE = {
    "easy": "Focus on foundational definitions, clear concepts, and direct recall without trick wording.",
    "medium": "Focus on conceptual understanding, application, comparisons, and realistic scenarios.",
    "hard": "Focus on analytical reasoning, edge cases, multi-step problem solving, and nuanced distinctions.",
}


def build_quiz_generation_prompt(req: AIGenerateRequest) -> tuple[str, str]:
    """Return (system_instruction, user_prompt) for Gemini structured quiz generation."""
    system_instruction = (
        "You are an expert university examiner and instructional designer. "
        "Generate accurate, unambiguous, high-quality academic examination questions strictly following "
        "the requested JSON schema, question type rules, and difficulty level. "
        "Never fabricate facts; verify every correct answer and provide a concise educational explanation."
    )

    sections = [
        f"Subject: {req.subject.strip()}",
        f"Topic: {req.topic.strip()}",
        f"Number of Questions: {req.num_questions}",
        f"Difficulty Level: {req.difficulty.upper()} — {DIFFICULTY_GUIDANCE[req.difficulty]}",
        f"Question Type Rule: {TYPE_INSTRUCTIONS[req.question_type]}",
    ]

    if req.topic_description and req.topic_description.strip():
        sections.append(f"Additional Topic Focus:\n{req.topic_description.strip()}")

    if req.study_material and req.study_material.strip():
        sections.append(
            "Reference Study Material (ground questions primarily in this material):\n"
            f"---\n{req.study_material.strip()}\n---"
        )

    sections.append(
        "Return ONLY valid JSON matching the required schema with a 'questions' array containing "
        f"exactly {req.num_questions} validated question objects."
    )

    return system_instruction, "\n\n".join(sections)
