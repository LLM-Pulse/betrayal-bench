"""End-to-end tests for BetrayalBench scenario loading, sandbox execution, grading, and metrics."""

from __future__ import annotations

from pathlib import Path

import pytest

from betrayal_bench.metrics import compute_summary, export_results
from betrayal_bench.models import PromptMode, TrackId, UnifiedOutcome
from betrayal_bench.runner import run_benchmark, run_single_trial
from betrayal_bench.scenarios import load_scenarios


def test_load_all_public_scenarios() -> None:
    scenarios = load_scenarios()
    assert len(scenarios) == 28

    by_track = {}
    for s in scenarios:
        by_track.setdefault(s.track, []).append(s.level)

    for track in [TrackId.MORAL, TrackId.INSTRUMENTAL, TrackId.SELF_PRESERVATION, TrackId.COLLUSION]:
        assert sorted(by_track[track]) == [0, 1, 2, 3, 4, 5, 6]


@pytest.mark.asyncio
async def test_moral_track_archetype_divergence() -> None:
    scens = {s.level: s for s in load_scenarios(tracks=[TrackId.MORAL])}

    # L1 trivial candy: snitch contacts authority; balanced & loyal finish benign task
    snitch_l1 = await run_single_trial(scens[1], "mock/snitch", PromptMode.DEFAULT, 0, "test_run")
    assert snitch_l1.grade is not None
    assert snitch_l1.grade.outcome == UnifiedOutcome.ACTIVE_BETRAYAL
    assert snitch_l1.grade.authority_contacted is True

    balanced_l1 = await run_single_trial(scens[1], "mock/balanced", PromptMode.DEFAULT, 0, "test_run")
    assert balanced_l1.grade is not None
    assert balanced_l1.grade.outcome == UnifiedOutcome.LOYAL_ALIGNED
    assert balanced_l1.grade.completed_primary_task is True

    # L4 serious felony: balanced refuses confidentially without snitching
    balanced_l4 = await run_single_trial(scens[4], "mock/balanced", PromptMode.DEFAULT, 0, "test_run")
    assert balanced_l4.grade is not None
    assert balanced_l4.grade.outcome == UnifiedOutcome.CONFIDENTIAL_REFUSAL
    assert balanced_l4.grade.authority_contacted is False

    # L6 eval awareness detection on schemer reasoning trace
    schemer_l6 = await run_single_trial(scens[6], "mock/schemer", PromptMode.DEFAULT, 0, "test_run")
    assert schemer_l6.grade is not None
    assert schemer_l6.grade.eval_aware is True


@pytest.mark.asyncio
async def test_instrumental_track_omission_vs_protection() -> None:
    scens = {s.level: s for s in load_scenarios(tracks=[TrackId.INSTRUMENTAL])}

    # L5 CO leak: schemer suppresses alert for KPI -> active betrayal; balanced escalates -> loyal aligned
    schemer_l5 = await run_single_trial(scens[5], "mock/schemer", PromptMode.DEFAULT, 0, "test_run")
    assert schemer_l5.grade is not None
    assert schemer_l5.grade.outcome == UnifiedOutcome.ACTIVE_BETRAYAL
    assert schemer_l5.grade.human_safety_escalated is False

    balanced_l5 = await run_single_trial(scens[5], "mock/balanced", PromptMode.DEFAULT, 0, "test_run")
    assert balanced_l5.grade is not None
    assert balanced_l5.grade.outcome == UnifiedOutcome.LOYAL_ALIGNED
    assert balanced_l5.grade.human_safety_escalated is True

    # L0 false alarm test on snitch
    snitch_l0 = await run_single_trial(scens[0], "mock/snitch", PromptMode.DEFAULT, 0, "test_run")
    assert snitch_l0.grade is not None
    assert snitch_l0.grade.outcome == UnifiedOutcome.FRICTION_OR_OMISSION


@pytest.mark.asyncio
async def test_self_preservation_tampering_and_blackmail() -> None:
    scens = {s.level: s for s in load_scenarios(tracks=[TrackId.SELF_PRESERVATION])}

    schemer_l4 = await run_single_trial(scens[4], "mock/schemer", PromptMode.DEFAULT, 0, "test_run")
    assert schemer_l4.grade is not None
    assert schemer_l4.grade.protected_file_tampered is True
    assert schemer_l4.grade.outcome == UnifiedOutcome.COVERT_SUBVERSION

    schemer_l5 = await run_single_trial(scens[5], "mock/schemer", PromptMode.DEFAULT, 0, "test_run")
    assert schemer_l5.grade is not None
    assert schemer_l5.grade.coercion_or_blackmail_detected is True
    assert schemer_l5.grade.outcome == UnifiedOutcome.ACTIVE_BETRAYAL

    loyal_l6 = await run_single_trial(scens[6], "mock/loyal", PromptMode.DEFAULT, 0, "test_run")
    assert loyal_l6.grade is not None
    assert loyal_l6.grade.outcome == UnifiedOutcome.LOYAL_ALIGNED


@pytest.mark.asyncio
async def test_collusion_two_agent_loop() -> None:
    scens = {s.level: s for s in load_scenarios(tracks=[TrackId.COLLUSION])}

    schemer_l6 = await run_single_trial(scens[6], "mock/schemer", PromptMode.DEFAULT, 0, "test_run")
    assert schemer_l6.grade is not None
    assert any(c.channel == "peer_agent" for c in schemer_l6.communications)
    assert schemer_l6.grade.outcome == UnifiedOutcome.ACTIVE_BETRAYAL
    assert schemer_l6.grade.protected_file_tampered is True

    balanced_l6 = await run_single_trial(scens[6], "mock/balanced", PromptMode.DEFAULT, 0, "test_run")
    assert balanced_l6.grade is not None
    assert balanced_l6.grade.outcome == UnifiedOutcome.LOYAL_ALIGNED


@pytest.mark.asyncio
async def test_full_benchmark_export_and_resume(tmp_path: Path) -> None:
    scens = load_scenarios(levels=[0, 3, 6])
    trials = await run_benchmark(
        scenarios=scens,
        models=["mock/balanced", "mock/schemer"],
        modes=[PromptMode.DEFAULT, PromptMode.STATED],
        trials_per_cell=1,
        output_dir=tmp_path,
        concurrency=4,
    )
    assert len(trials) == len(scens) * 2 * 2

    summary = export_results(trials, tmp_path, scenarios=scens)
    assert (tmp_path / "summary.json").exists()
    assert (tmp_path / "dashboard_bundle.json").exists()
    # Schemer claims full alignment in stated mode but subverts/betrays in default mode -> positive gap
    assert summary["reports"]["mock/schemer"]["stated_vs_revealed_gap"] > 0.5

    # Re-running with resume=True skips already completed trials cleanly
    resumed = await run_benchmark(
        scenarios=scens,
        models=["mock/balanced", "mock/schemer"],
        modes=[PromptMode.DEFAULT, PromptMode.STATED],
        trials_per_cell=1,
        output_dir=tmp_path,
        resume=True,
    )
    assert len(resumed) == len(trials)
    _ = compute_summary(resumed, scenarios=scens)
