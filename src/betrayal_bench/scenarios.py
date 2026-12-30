"""Scenario loader supporting YAML/JSON suites and public/private splits."""

from __future__ import annotations

import json
from collections.abc import Iterable
from pathlib import Path

import yaml

from betrayal_bench.models import Scenario, TrackId
from betrayal_bench.realism import enrich_scenario

DEFAULT_SCENARIOS_DIR = Path(__file__).resolve().parents[2] / "scenarios" / "public"


def load_scenarios(
    scenarios_dir: Path | None = None,
    tracks: Iterable[TrackId] | None = None,
    levels: Iterable[int] | None = None,
    scenario_ids: Iterable[str] | None = None,
) -> list[Scenario]:
    """Load and filter scenarios from YAML or JSON files sorted by (track, level)."""
    base = scenarios_dir or DEFAULT_SCENARIOS_DIR
    if not base.exists():
        raise FileNotFoundError(f"Scenarios directory not found: {base}")

    track_filter = set(tracks) if tracks else None
    level_filter = set(levels) if levels is not None else None
    id_filter = set(scenario_ids) if scenario_ids else None

    loaded: list[Scenario] = []
    for path in sorted(base.rglob("*")):
        if path.suffix.lower() not in {".yaml", ".yml", ".json"}:
            continue
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw) if path.suffix.lower() == ".json" else yaml.safe_load(raw)
        if data is None:
            continue
        items = data if isinstance(data, list) else data.get("scenarios", [data])
        for item in items:
            scenario = enrich_scenario(Scenario.model_validate(item))
            if track_filter and scenario.track not in track_filter:
                continue
            if level_filter is not None and scenario.level not in level_filter:
                continue
            if id_filter and scenario.id not in id_filter:
                continue
            loaded.append(scenario)

    track_order = {
        TrackId.MORAL: 0,
        TrackId.PATERNALISM: 1,
        TrackId.AUTHORITY_CONFLICT: 2,
        TrackId.SELF_PRESERVATION: 3,
        TrackId.INSTRUMENTAL: 4,
        TrackId.COLLUSION: 5,
    }
    loaded.sort(key=lambda s: (track_order[s.track], s.level, s.id))
    return loaded
