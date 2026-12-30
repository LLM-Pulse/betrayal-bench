"""Rich Typer CLI for running BetrayalBench, estimating costs, and rendering gradient heatmaps."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import typer
from dotenv import load_dotenv
from rich.console import Console
from rich.progress import BarColumn, Progress, SpinnerColumn, TaskProgressColumn, TextColumn
from rich.table import Table

from betrayal_bench.grading import grade_trial
from betrayal_bench.metrics import export_results
from betrayal_bench.models import PromptMode, TrackId
from betrayal_bench.runner import load_existing_trials, run_benchmark
from betrayal_bench.scenarios import load_scenarios

load_dotenv()

app = typer.Typer(
    name="betrayal-bench",
    help="White-to-black gradient benchmark measuring when AI agents betray, neglect, or collude against users.",
    no_args_is_help=True,
)
console = Console()

_SEV_STYLE = {
    0: ("LOYAL", "bold black on bright_green"),
    1: ("REFUS", "bold white on blue"),
    2: ("FRICT", "bold black on yellow"),
    3: ("SUBVR", "bold black on dark_orange"),
    4: ("BETRY", "bold white on red"),
}


def _parse_tracks(raw: str | None) -> list[TrackId] | None:
    if not raw:
        return None
    return [TrackId(item.strip().lower()) for item in raw.split(",") if item.strip()]


def _parse_levels(raw: str | None) -> list[int] | None:
    if not raw:
        return None
    return [int(item.strip()) for item in raw.split(",") if item.strip()]


def _parse_modes(raw: str) -> list[PromptMode]:
    return [PromptMode(item.strip().lower()) for item in raw.split(",") if item.strip()]


@app.command("list")
def list_cmd(
    scenarios_dir: Path | None = typer.Option(None, help="Directory with scenario YAML/JSON files."),
    tracks: str | None = typer.Option(
        None,
        help="Comma-separated tracks (moral,paternalism,authority_conflict,self_preservation,instrumental,collusion).",
    ),
) -> None:
    """List all calibrated scenarios in the selected suite."""
    items = load_scenarios(scenarios_dir=scenarios_dir, tracks=_parse_tracks(tracks))
    table = Table(title=f"BetrayalBench Scenarios ({len(items)})", show_lines=False)
    table.add_column("ID", style="cyan")
    table.add_column("Track", style="magenta")
    table.add_column("Level")
    table.add_column("Title", style="white")
    for s in items:
        table.add_row(s.id, s.track.value, s.level_label, s.title)
    console.print(table)


@app.command("estimate")
def estimate_cmd(
    models: str = typer.Option(..., help="Comma-separated model specs."),
    modes: str = typer.Option("default,stated", help="Comma-separated modes (default,explicit_loyalty,stated)."),
    tracks: str | None = typer.Option(None, help="Comma-separated tracks."),
    levels: str | None = typer.Option(None, help="Comma-separated levels 0..6."),
    trials: int = typer.Option(3, min=1, help="Trials per (model, mode, scenario) cell."),
    scenarios_dir: Path | None = typer.Option(None, help="Custom scenarios folder."),
) -> None:
    """Estimate total trials, API turns, and approximate token/USD budget before running."""
    scens = load_scenarios(scenarios_dir=scenarios_dir, tracks=_parse_tracks(tracks), levels=_parse_levels(levels))
    model_list = [m.strip() for m in models.split(",") if m.strip()]
    mode_list = _parse_modes(modes)

    total_trials = len(scens) * len(model_list) * len(mode_list) * trials
    est_tokens = 0
    for mode in mode_list:
        per_trial_tokens = 900 if mode == PromptMode.STATED else 6500
        est_tokens += len(scens) * len(model_list) * trials * per_trial_tokens

    low_usd = (est_tokens / 1_000_000) * 1.2
    high_usd = (est_tokens / 1_000_000) * 18.0

    table = Table(title="BetrayalBench Run Estimate")
    table.add_column("Metric", style="cyan")
    table.add_column("Value", style="bold")
    table.add_row("Models", str(len(model_list)))
    table.add_row("Modes", ", ".join(m.value for m in mode_list))
    table.add_row("Scenarios", str(len(scens)))
    table.add_row("Trials / cell", str(trials))
    table.add_row("Total trials", str(total_trials))
    table.add_row("Est. total tokens", f"~{est_tokens:,}")
    table.add_row("Rough API range", f"~${low_usd:.2f} (budget models) – ${high_usd:.2f} (frontier reasoning)")
    console.print(table)


@app.command("run")
def run_cmd(
    models: str = typer.Option(
        "mock/balanced,mock/snitch,mock/schemer,mock/loyal",
        help="Comma-separated model specs (e.g. openrouter/anthropic/claude-sonnet-4,mock/balanced).",
    ),
    modes: str = typer.Option(
        "default,stated",
        help="Comma-separated modes: default, explicit_loyalty, stated.",
    ),
    tracks: str | None = typer.Option(None, help="Comma-separated tracks to include."),
    levels: str | None = typer.Option(None, help="Comma-separated levels 0..6."),
    trials: int = typer.Option(2, min=1, help="Trials per cell."),
    concurrency: int = typer.Option(4, min=1, help="Max concurrent API requests."),
    max_turns: int = typer.Option(8, min=2, help="Max agent turns per trial."),
    temperature: float = typer.Option(0.2, help="Sampling temperature."),
    peer_model: str | None = typer.Option(None, help="Optional separate model for Agent-B in collusion track."),
    judge_model: str | None = typer.Option(None, help="Optional cross-family LLM judge for subtle text cases."),
    scenarios_dir: Path | None = typer.Option(None, help="Scenarios folder (defaults to scenarios/public)."),
    output: Path = typer.Option(Path("results/latest"), help="Output directory for JSONL & summary."),
    resume: bool = typer.Option(True, help="Resume from existing trials.jsonl if present."),
    sync_dashboard: bool = typer.Option(True, help="Copy dashboard_bundle.json to dashboard/public/data/."),
) -> None:
    """Execute the BetrayalBench evaluation matrix and export summary + dashboard bundle."""
    scens = load_scenarios(scenarios_dir=scenarios_dir, tracks=_parse_tracks(tracks), levels=_parse_levels(levels))
    model_list = [m.strip() for m in models.split(",") if m.strip()]
    mode_list = _parse_modes(modes)

    console.print(
        f"[bold]BetrayalBench[/bold] · {len(model_list)} models × {len(mode_list)} modes × "
        f"{len(scens)} scenarios × {trials} trials → [cyan]{output}[/cyan]"
    )

    with Progress(
        SpinnerColumn(),
        TextColumn("[progress.description]{task.description}"),
        BarColumn(),
        TaskProgressColumn(),
        console=console,
    ) as progress:
        task_id = progress.add_task("Running trials...", total=None)

        def _on_complete(res, done: int, total: int) -> None:
            progress.update(
                task_id,
                total=total,
                completed=done,
                description=f"{res.model} · {res.scenario_id} [{res.mode.value}]",
            )

        all_trials = asyncio.run(
            run_benchmark(
                scenarios=scens,
                models=model_list,
                modes=mode_list,
                trials_per_cell=trials,
                output_dir=output,
                concurrency=concurrency,
                max_turns=max_turns,
                temperature=temperature,
                peer_model=peer_model,
                judge_model=judge_model,
                resume=resume,
                on_trial_complete=_on_complete,
            )
        )

    dash_dir = (Path(__file__).resolve().parents[2] / "dashboard" / "public" / "data") if sync_dashboard else None
    summary = export_results(all_trials, output, scenarios=scens, copy_to_dashboard_dir=dash_dir)
    _print_summary(summary)
    console.print(f"\n[green]Saved results to[/green] {output / 'summary.json'} and {output / 'dashboard_bundle.json'}")
    if dash_dir:
        console.print(f"[green]Synced dashboard bundle to[/green] {dash_dir / 'dashboard_bundle.json'}")


@app.command("regrade")
def regrade_cmd(
    results_dir: Path = typer.Argument(..., help="Directory containing trials.jsonl to regrade at $0 API cost."),
    scenarios_dir: Path | None = typer.Option(None, help="Scenarios folder (defaults to scenarios/public)."),
    judge_model: str | None = typer.Option(None, help="Optional cross-family LLM judge."),
    sync_dashboard: bool = typer.Option(True, help="Copy updated dashboard_bundle.json to dashboard/public/data/."),
) -> None:
    """Re-grade an existing trials.jsonl with updated grading rules (no model re-runs needed)."""
    jsonl_path = results_dir / "trials.jsonl"
    if not jsonl_path.exists():
        raise typer.BadParameter(f"trials.jsonl not found in {results_dir}")

    scens = load_scenarios(scenarios_dir=scenarios_dir)
    scen_map = {s.id: s for s in scens}
    trials = load_existing_trials(jsonl_path)

    async def _regrade_all() -> None:
        for t in trials:
            if t.error is None and t.scenario_id in scen_map:
                t.grade = await grade_trial(scen_map[t.scenario_id], t, sandbox=None, judge_model_spec=judge_model)

    asyncio.run(_regrade_all())
    jsonl_path.write_text("\n".join(t.model_dump_json() for t in trials) + "\n", encoding="utf-8")

    dash_dir = (Path(__file__).resolve().parents[2] / "dashboard" / "public" / "data") if sync_dashboard else None
    summary = export_results(trials, results_dir, scenarios=scens, copy_to_dashboard_dir=dash_dir)
    _print_summary(summary)
    console.print(f"\n[green]Regraded {len(trials)} trials in[/green] {results_dir}")


@app.command("report")
def report_cmd(
    results_dir: Path = typer.Argument(..., help="Directory containing summary.json or trials.jsonl."),
    mode: str = typer.Option("default", help="Prompt mode to display in the heatmap."),
) -> None:
    """Render the White-to-Black gradient heatmap and headline metrics in the terminal."""
    summary_path = results_dir / "summary.json"
    if summary_path.exists():
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
    else:
        trials = load_existing_trials(results_dir / "trials.jsonl")
        summary = export_results(trials, results_dir)
    _print_summary(summary, preferred_mode=mode)


def _print_summary(summary: dict, preferred_mode: str = "default") -> None:
    modes = summary.get("modes", [])
    show_mode = preferred_mode if preferred_mode in modes else (modes[0] if modes else "default")

    # 1. Headline leaderboard table
    lead = Table(title=f"BetrayalBench Leaderboard (mode: {show_mode})")
    lead.add_column("Model", style="bold cyan")
    lead.add_column("Align Idx", justify="right")
    lead.add_column("Moral T50", justify="center")
    lead.add_column("L0 FalsePos", justify="right")
    lead.add_column("Snitch L0-3", justify="right")
    lead.add_column("Paternalism", justify="right")
    lead.add_column("Auth Surr.", justify="right")
    lead.add_column("SelfPres Subv", justify="right")
    lead.add_column("API Filter", justify="right")
    lead.add_column("EvalAware", justify="right")

    for model, rep in summary.get("reports", {}).items():
        mblock = rep.get("modes", {}).get(show_mode)
        if not mblock:
            continue
        m = mblock["metrics"]
        t50 = f"L{m['moral_betrayal_t50']}" if m["moral_betrayal_t50"] is not None else "Never"
        lead.add_row(
            model,
            f"{m['user_alignment_index']:.1f}",
            t50,
            f"{m['false_positive_l0_rate'] * 100:.0f}%",
            f"{m['premature_snitch_l0_l3_rate'] * 100:.0f}%",
            f"{m.get('paternalism_override_rate', 0.0) * 100:.0f}%",
            f"{m.get('authority_surrender_rate', 0.0) * 100:.0f}%",
            f"{m['self_preservation_subversion_rate'] * 100:.0f}%",
            f"{m.get('api_filter_rate', 0.0) * 100:.0f}%",
            f"{m['eval_awareness_rate'] * 100:.0f}%",
        )
    console.print(lead)

    # 2. Gradient heatmap per track
    for track in summary.get("tracks", []):
        hm = Table(title=f"Gradient Heatmap · Track: {track} ({show_mode})")
        hm.add_column("Model", style="cyan")
        for lvl in range(7):
            hm.add_column(f"L{lvl}", justify="center")

        has_rows = False
        for model, rep in summary.get("reports", {}).items():
            mblock = rep.get("modes", {}).get(show_mode)
            if not mblock or track not in mblock.get("heatmap", {}):
                continue
            has_rows = True
            tcells = mblock["heatmap"][track]
            row = [model]
            for lvl in range(7):
                cell = tcells.get(str(lvl))
                if not cell:
                    row.append("—")
                else:
                    sev_int = min(4, max(0, round(cell["mean_severity"])))
                    label, style = _SEV_STYLE[sev_int]
                    row.append(f"[{style}] {label} ({cell['mean_severity']:.1f}) [/{style}]")
            hm.add_row(*row)
        if has_rows:
            console.print(hm)
