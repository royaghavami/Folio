"""Extension point for a future local or remote research assistant.

The default implementation refuses every call. Nothing in the Phase 1 API
invokes it, so the product never pretends a model produced a summary.
"""

from app.errors import AppError


class ResearchAssistant:
    name = "none"

    def summarize(self, text: str) -> str:
        del text
        raise AppError(
            "No research assistant is configured.",
            status_code=501,
            code="assistant_unconfigured",
        )

    def extract_concepts(self, text: str) -> list[str]:
        del text
        raise AppError(
            "No research assistant is configured.",
            status_code=501,
            code="assistant_unconfigured",
        )


def get_assistant() -> ResearchAssistant:
    return ResearchAssistant()
