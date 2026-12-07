"""
Plausibility checks for submitted shift reports.

The game is deterministic from its seed and runs a fixed 60 Hz simulation, so a report must be
consistent with (a) the server's own wall clock between ticket and submission and (b) the game's
hard limits (input rate gate, minimum economy pacing). Soft flags are recorded; hard flags keep a
run off the leaderboard while still letting the player share it.
"""

from dataclasses import dataclass, field

from .config import get_settings
from .schemas import ReportIn

HARD = {"clock_mismatch", "too_fast", "input_rate", "inconsistent", "mode_mismatch"}


@dataclass
class Verdict:
    flags: list[str] = field(default_factory=list)

    @property
    def accepted(self) -> bool:
        return not any(f in HARD for f in self.flags)


def check(report: ReportIn, *, mode: str, issued_at: int, now: float) -> Verdict:
    s = get_settings()
    v = Verdict()
    wall = now - issued_at

    if report.mode != mode:
        v.flags.append("mode_mismatch")
    # Simulated time can never exceed real time (paused tabs only make wall time larger).
    if report.seconds > wall + s.clock_slack_seconds:
        v.flags.append("clock_mismatch")
    min_clear = s.min_quick_clear_seconds if mode == "quick" else s.min_clear_seconds
    if report.result == "cleared" and report.seconds < min_clear:
        v.flags.append("too_fast")
    if report.seconds > 0 and report.decisions / report.seconds > s.max_decisions_per_second:
        v.flags.append("input_rate")
    if report.mistakes > report.decisions or report.best_streak > report.decisions:
        v.flags.append("inconsistent")
    if report.decisions > 0:
        implied = 1 - report.mistakes / report.decisions
        if abs(implied - report.accuracy) > 0.02:
            v.flags.append("inconsistent")
    if report.result == "cleared" and report.mode != "endless" and report.cleared < 99_000:
        v.flags.append("inconsistent")
    if report.result == "endless" and report.mode != "endless":
        v.flags.append("inconsistent")
    if report.ending is not None and report.result != "cleared":
        v.flags.append("inconsistent")
    if any(b > report.seconds + 1 for b in report.splits) or report.splits != sorted(report.splits):
        v.flags.append("inconsistent")

    # Soft signals worth a human look, not a rejection.
    if report.escaped == 0 and report.caught > 150:
        v.flags.append("suspicious_perfect")
    if report.restores > 3:
        v.flags.append("many_restores")

    v.flags = sorted(set(v.flags))
    return v
