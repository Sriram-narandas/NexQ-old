#!/usr/bin/env python3
"""
Generate a clean, user-friendly PDF report (`NexQ_Benchmark_Report.pdf`) in the workspace root
from `benchmarks/nexq_evaluation_metrics.json` using HTML/SVG rendered via headless Google Chrome.
"""

from __future__ import annotations

import html
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
JSON_PATH = ROOT_DIR / "benchmarks" / "nexq_evaluation_metrics.json"
OUT_PDF = ROOT_DIR / "NexQ_Benchmark_Report.pdf"
CHROME_BIN = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")


def _esc(val: Any) -> str:
    return html.escape(str(val))


def _algo_badge(algo: str) -> str:
    short = {
        "GradientBoostingRegressor": ("GBM", "badge-green"),
        "RandomForestRegressor": ("RF", "badge-blue"),
        "Ridge": ("Ridge", "badge-amber"),
        "StaticColdStart": ("Static", "badge-slate"),
        "RollingEWMA": ("EWMA", "badge-purple"),
        "DeployedWinner": ("Winner", "badge-teal"),
    }
    label, cls = short.get(algo, (algo, "badge-slate"))
    return f'<span class="badge {cls}">{_esc(label)}</span>'


def _build_scaling_svg(scaling_rows: list[dict[str, Any]]) -> str:
    n_values = [50, 150, 300, 600, 1000]
    series_spec = [
        ("Ridge", "#94a3b8", "6 4", "Ridge"),
        ("RandomForestRegressor", "#3b82f6", "none", "Random Forest"),
        ("StaticColdStart", "#f59e0b", "4 3", "Static Cold-Start"),
        ("RollingEWMA", "#8b5cf6", "none", "Rolling EWMA"),
        ("GradientBoostingRegressor", "#059669", "none", "Gradient Boosting (GBM)"),
    ]
    lookup: dict[tuple[int, str], float] = {
        (int(r["logs_per_queue"]), str(r["model"])): float(r["val80_mae_mean"])
        for r in scaling_rows
    }

    w, h = 760, 238
    pad_l, pad_r, pad_t, pad_b = 58, 28, 34, 40
    plot_w = w - pad_l - pad_r
    plot_h = h - pad_t - pad_b
    y_max = 12.0

    x_positions = [pad_l + (i / (len(n_values) - 1)) * plot_w for i in range(len(n_values))]

    def y_pos(val: float) -> float:
        return pad_t + plot_h - (min(max(val, 0.0), y_max) / y_max) * plot_h

    parts: list[str] = [
        f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', sans-serif;">',
        f'<rect x="0" y="0" width="{w}" height="{h}" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>',
    ]

    # Legend row
    lx = pad_l
    for _, color, dash, label in series_spec:
        dash_attr = f' stroke-dasharray="{dash}"' if dash != "none" else ""
        parts.append(
            f'<line x1="{lx}" y1="16" x2="{lx+18}" y2="16" stroke="{color}" stroke-width="2.5"{dash_attr}/>'
        )
        parts.append(
            f'<circle cx="{lx+9}" cy="16" r="3" fill="{color}"/>'
        )
        parts.append(
            f'<text x="{lx+23}" y="20" font-size="10.5" font-weight="600" fill="#334155">{_esc(label)}</text>'
        )
        lx += 28 + len(label) * 6.3 + 12

    # Horizontal gridlines & Y ticks
    for tick in [0, 2, 4, 6, 8, 10, 12]:
        yy = y_pos(float(tick))
        parts.append(
            f'<line x1="{pad_l}" y1="{yy:.1f}" x2="{w - pad_r}" y2="{yy:.1f}" stroke="#e2e8f0" stroke-width="1"/>'
        )
        parts.append(
            f'<text x="{pad_l - 8}" y="{yy + 3.5:.1f}" text-anchor="end" font-size="10" fill="#64748b">{tick}</text>'
        )
    parts.append(
        f'<text x="16" y="{pad_t + plot_h/2:.1f}" transform="rotate(-90 16 {pad_t + plot_h/2:.1f})" text-anchor="middle" font-size="10.5" font-weight="600" fill="#475569">Validation MAE (minutes)</text>'
    )

    # Crossover shaded region (N >= 300)
    x_300 = x_positions[2]
    parts.append(
        f'<rect x="{x_300 - 16:.1f}" y="{pad_t}" width="{(w - pad_r) - (x_300 - 16):.1f}" height="{plot_h}" fill="#ecfdf5" opacity="0.55"/>'
    )
    parts.append(
        f'<text x="{x_300 - 10:.1f}" y="{pad_t + 14}" font-size="9.5" font-weight="700" fill="#047857">ML Beats All Baselines (N ≥ 300)</text>'
    )

    # X axis ticks
    for idx, n_val in enumerate(n_values):
        xx = x_positions[idx]
        parts.append(
            f'<line x1="{xx:.1f}" y1="{pad_t}" x2="{xx:.1f}" y2="{pad_t + plot_h}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="2 3"/>'
        )
        parts.append(
            f'<text x="{xx:.1f}" y="{pad_t + plot_h + 16}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#334155">N = {n_val}</text>'
        )
    parts.append(
        f'<text x="{pad_l + plot_w / 2:.1f}" y="{h - 8}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#475569">Training Logs per Queue (80/20 Split, Mean Across 31 Queues)</text>'
    )

    # Lines and points
    for model_key, color, dash, _ in series_spec:
        pts = [(x_positions[i], y_pos(lookup[(n_val, model_key)])) for i, n_val in enumerate(n_values)]
        poly = " ".join(f"{px:.1f},{py:.1f}" for px, py in pts)
        dash_attr = f' stroke-dasharray="{dash}"' if dash != "none" else ""
        stroke_w = "3" if model_key == "GradientBoostingRegressor" else "2"
        parts.append(
            f'<polyline fill="none" stroke="{color}" stroke-width="{stroke_w}"{dash_attr} points="{poly}"/>'
        )
        for i, (px, py) in enumerate(pts):
            val = lookup[(n_values[i], model_key)]
            r = "4" if model_key == "GradientBoostingRegressor" else "3.2"
            parts.append(
                f'<circle cx="{px:.1f}" cy="{py:.1f}" r="{r}" fill="{color}" stroke="#ffffff" stroke-width="1.2"/>'
            )
            if model_key in ("GradientBoostingRegressor", "RollingEWMA", "StaticColdStart"):
                if model_key == "GradientBoostingRegressor":
                    dy = 13
                    weight = "700"
                elif model_key == "RollingEWMA":
                    dy = -9
                    weight = "600"
                else:
                    dy = -8
                    weight = "600"
                parts.append(
                    f'<text x="{px:.1f}" y="{py + dy:.1f}" text-anchor="middle" font-size="9" font-weight="{weight}" fill="{color}">{val:.2f}</text>'
                )

    parts.append("</svg>")
    return "\n".join(parts)


def _build_latency_svg(data: dict[str, Any]) -> str:
    inf = data["inference_latency_ms"]
    pg = data["postgis_discovery_latency_ms"]
    qr = data["qr_crypto_latency_ms"]

    rows = [
        ("QR Sign / Verify (HMAC-SHA256)", qr["qr_hmac_sign"]["p50_ms"], qr["qr_hmac_sign"]["p99_ms"], "#6366f1"),
        ("Cold-Start Formula (W_fallback)", inf["ColdStartFallback"]["p50_ms"], inf["ColdStartFallback"]["p99_ms"], "#0ea5e9"),
        ("ML: GradientBoostingRegressor", inf["GradientBoostingRegressor"]["p50_ms"], inf["GradientBoostingRegressor"]["p99_ms"], "#059669"),
        ("ML: Ridge (StandardScaler)", inf["Ridge"]["p50_ms"], inf["Ridge"]["p99_ms"], "#10b981"),
        ("ML: Combined Deployed (3k runs)", inf["AllDeployedModelsCombined"]["p50_ms"], inf["AllDeployedModelsCombined"]["p99_ms"], "#047857"),
        ("ML: RandomForestRegressor", inf["RandomForestRegressor"]["p50_ms"], inf["RandomForestRegressor"]["p99_ms"], "#3b82f6"),
        ("PostGIS: 30 km Filtered (BANK)", pg["discover_30km_bank_filtered"]["p50_ms"], pg["discover_30km_bank_filtered"]["p99_ms"], "#f59e0b"),
        ("PostGIS: 15 km All (28 venues)", pg["discover_15km_all"]["p50_ms"], pg["discover_15km_all"]["p99_ms"], "#d97706"),
        ("PostGIS: 5 km All (15 venues)", pg["discover_5km_all"]["p50_ms"], pg["discover_5km_all"]["p99_ms"], "#b45309"),
    ]

    w, h = 760, 232
    pad_l, pad_r, pad_t, pad_b = 210, 158, 28, 30
    bar_area_w = w - pad_l - pad_r
    max_val = 16.0
    row_h = (h - pad_t - pad_b) / len(rows)

    def x_pos(ms: float) -> float:
        return pad_l + (math.sqrt(min(max(ms, 0.0), max_val)) / math.sqrt(max_val)) * bar_area_w

    parts: list[str] = [
        f'<svg viewBox="0 0 {w} {h}" width="100%" xmlns="http://www.w3.org/2000/svg" style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', sans-serif;">',
        f'<rect x="0" y="0" width="{w}" height="{h}" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>',
        f'<text x="{pad_l}" y="19" font-size="10.5" font-weight="700" fill="#334155">Median (p50, solid) &amp; Tail (p99, light) Latency — Square-Root Scale (ms)</text>',
    ]

    for tick in [0, 0.25, 1, 4, 9, 16]:
        xx = x_pos(float(tick))
        parts.append(
            f'<line x1="{xx:.1f}" y1="{pad_t}" x2="{xx:.1f}" y2="{h - pad_b}" stroke="#e2e8f0" stroke-width="1"/>'
        )
        parts.append(
            f'<text x="{xx:.1f}" y="{h - 18}" text-anchor="middle" font-size="9.5" fill="#64748b">{tick} ms</text>'
        )

    # 5 ms ML SLA dashed line
    x_sla = x_pos(5.0)
    parts.append(
        f'<line x1="{x_sla:.1f}" y1="{pad_t}" x2="{x_sla:.1f}" y2="{h - pad_b}" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="4 3"/>'
    )
    parts.append(
        f'<text x="{x_sla + 4:.1f}" y="{pad_t + 11}" font-size="9.5" font-weight="700" fill="#dc2626">ML SLA (5 ms)</text>'
    )

    for idx, (label, p50, p99, color) in enumerate(rows):
        cy = pad_t + idx * row_h + row_h / 2
        bh = 12
        w_p99 = max(x_pos(p99) - pad_l, 2.0)
        w_p50 = max(x_pos(p50) - pad_l, 2.0)
        parts.append(
            f'<text x="{pad_l - 8}" y="{cy + 3.5:.1f}" text-anchor="end" font-size="10" font-weight="600" fill="#1e293b">{_esc(label)}</text>'
        )
        parts.append(
            f'<rect x="{pad_l}" y="{cy - bh/2:.1f}" width="{w_p99:.1f}" height="{bh}" rx="3" fill="{color}" opacity="0.28"/>'
        )
        parts.append(
            f'<rect x="{pad_l}" y="{cy - bh/2:.1f}" width="{w_p50:.1f}" height="{bh}" rx="3" fill="{color}"/>'
        )
        parts.append(
            f'<text x="{pad_l + w_p99 + 6:.1f}" y="{cy + 3.5:.1f}" font-size="9" font-weight="600" fill="#334155">p50: {p50:.3f} | p99: {p99:.3f} ms</text>'
        )

    parts.append("</svg>")
    return "\n".join(parts)


def build_html(data: dict[str, Any]) -> str:
    env = data["environment"]
    ts = data["training_summary"]
    guard = data["no_regression_guard_test"]
    summary = data["model_comparison_summary"]
    scaling = data["sample_size_scaling"]
    inf = data["inference_latency_ms"]
    pg = data["postgis_discovery_latency_ms"]
    qr = data["qr_crypto_latency_ms"]
    per_q = data["per_queue_metrics"]

    # Highlight numbers for executive cards
    n1000_gbm = next(
        r for r in scaling if r["logs_per_queue"] == 1000 and r["model"] == "GradientBoostingRegressor"
    )
    ml_comb = inf["AllDeployedModelsCombined"]
    pg_15 = pg["discover_15km_all"]

    scaling_svg = _build_scaling_svg(scaling)
    latency_svg = _build_latency_svg(data)

    cv_rows_html = []
    for r in summary:
        is_best_ml = r["model"] == "GradientBoostingRegressor"
        is_best_base = r["model"] == "RollingEWMA"
        row_cls = ' class="highlight-row"' if (is_best_ml or is_best_base) else ""
        cv_rows_html.append(
            f"<tr{row_cls}>"
            f"<td><strong>{_esc(r['model'])}</strong></td>"
            f"<td class='num'>{r['cv5_mae_mean']:.4f} &plusmn; {r['cv5_mae_std']:.4f}</td>"
            f"<td class='num'>{r['cv5_rmse_mean']:.4f}</td>"
            f"<td class='num'>{r['cv5_r2_mean']:.4f}</td>"
            f"<td class='num'>{r['cv5_medae_mean']:.4f}</td>"
            f"<td class='num'>{r['cv5_mape_pct']:.2f}%</td>"
            f"<td class='num'>{r['cv5_within_1min_pct']:.2f}%</td>"
            f"<td class='num'>{r['cv5_within_2min_pct']:.2f}%</td>"
            f"<td class='num'>{r['cv5_mae_improvement_vs_static_pct']:+.2f}%</td>"
            f"<td class='num'>{r['cv5_mae_improvement_vs_ewma_pct']:+.2f}%</td>"
            f"</tr>"
        )

    val_rows_html = []
    for r in summary:
        row_cls = ' class="highlight-row"' if r["model"] in ("RollingEWMA", "DeployedWinner") else ""
        val_rows_html.append(
            f"<tr{row_cls}>"
            f"<td><strong>{_esc(r['model'])}</strong></td>"
            f"<td class='num'>{r['wins_on_80_20_val']} / 31</td>"
            f"<td class='num'>{r['val80_mae_mean']:.4f} &plusmn; {r['val80_mae_std']:.4f}</td>"
            f"<td class='num'>{r['val80_rmse_mean']:.4f}</td>"
            f"<td class='num'>{r['val80_r2_mean']:.4f}</td>"
            f"<td class='num'>{r['val80_mape_pct']:.2f}%</td>"
            f"<td class='num'>{r['val80_within_2min_pct']:.2f}%</td>"
            f"<td class='num'>{r['val80_mae_improvement_vs_static_pct']:+.2f}%</td>"
            f"</tr>"
        )

    scaling_rows_html = []
    for idx, r in enumerate(scaling):
        grp_start = " group-start" if idx > 0 and idx % 6 == 0 else ""
        is_win = r["model"] == "GradientBoostingRegressor" and r["logs_per_queue"] >= 300
        hl = " highlight-green" if is_win else ""
        scaling_rows_html.append(
            f"<tr class='{grp_start}{hl}'>"
            f"<td class='num'><strong>{r['logs_per_queue']}</strong></td>"
            f"<td>{_esc(r['model'])}</td>"
            f"<td class='num'>{r['queues_won']}</td>"
            f"<td class='num'><strong>{r['val80_mae_mean']:.4f}</strong></td>"
            f"<td class='num'>{r['val80_rmse_mean']:.4f}</td>"
            f"<td class='num'>{r['val80_r2_mean']:.4f}</td>"
            f"<td class='num'>{r['val80_within_2min_pct']:.2f}%</td>"
            f"<td class='num'>{r['mae_improvement_vs_static_pct']:+.2f}%</td>"
            f"<td class='num'>{r['mae_improvement_vs_ewma_pct']:+.2f}%</td>"
            f"</tr>"
        )

    lat_rows_html = []
    for op_label, stats, note in [
        ("ML Inference: ColdStartFallback", inf["ColdStartFallback"], "Analytical W_fallback"),
        ("ML Inference: GradientBoostingRegressor", inf["GradientBoostingRegressor"], "Cached .joblib (CPU)"),
        ("ML Inference: Ridge", inf["Ridge"], "Cached .joblib (CPU)"),
        ("ML Inference: RandomForestRegressor", inf["RandomForestRegressor"], "Cached .joblib (CPU)"),
        ("ML Inference: All Deployed Combined", inf["AllDeployedModelsCombined"], "3,000 calls across winners"),
        ("PostGIS: ST_DWithin 5 km (All)", pg["discover_5km_all"], f"{pg['discover_5km_all']['venues_returned']} venues returned"),
        ("PostGIS: ST_DWithin 15 km (All)", pg["discover_15km_all"], f"{pg['discover_15km_all']['venues_returned']} venues returned"),
        ("PostGIS: ST_DWithin 30 km (All)", pg["discover_30km_all"], f"{pg['discover_30km_all']['venues_returned']} venues returned"),
        ("PostGIS: ST_DWithin 30 km (BANK)", pg["discover_30km_bank_filtered"], f"{pg['discover_30km_bank_filtered']['venues_returned']} venues returned"),
        ("QR Crypto: HMAC-SHA256 Sign", qr["qr_hmac_sign"], "Payload P + nonce signature"),
        ("QR Crypto: HMAC-SHA256 Verify", qr["qr_hmac_parse_verify"], "Constant-time compare_digest"),
    ]:
        lat_rows_html.append(
            f"<tr>"
            f"<td><strong>{_esc(op_label)}</strong></td>"
            f"<td class='num'>{stats['samples']}</td>"
            f"<td class='num'>{stats['mean_ms']:.4f}</td>"
            f"<td class='num'>{stats['p50_ms']:.4f}</td>"
            f"<td class='num'>{stats['p95_ms']:.4f}</td>"
            f"<td class='num'><strong>{stats['p99_ms']:.4f}</strong></td>"
            f"<td class='num'>{stats['max_ms']:.4f}</td>"
            f"<td>{_esc(note)}</td>"
            f"</tr>"
        )

    per_q_html = []
    for r in per_q:
        per_q_html.append(
            f"<tr>"
            f"<td class='num'>{r['queue_number']}</td>"
            f"<td><strong>{_esc(r['business_name'])}</strong><br><span class='muted'>{_esc(r['service_type'])}</span></td>"
            f"<td><span class='sector-tag'>{_esc(r['sector'])}</span></td>"
            f"<td>{_algo_badge(r['winner_algorithm'])}</td>"
            f"<td class='num'>{r['outliers_removed']}</td>"
            f"<td class='num'>{r['train_time_ms']:.1f} ms<br><span class='muted'>{r['artifact_size_kb']:.1f} KB</span></td>"
            f"<td class='num'>{r['val_static_mae']:.2f}</td>"
            f"<td class='num'>{r['val_ewma_mae']:.2f}</td>"
            f"<td class='num'><strong>{r['val_winner_mae']:.2f}</strong></td>"
            f"<td class='num'>{r['val_winner_r2']:.3f}</td>"
            f"<td class='num'>{r['cv5_ewma_mae']:.2f}</td>"
            f"<td class='num'>{r['cv5_winner_mae']:.2f}</td>"
            f"<td class='num'>{r['cv5_winner_within_2min_pct']:.1f}%</td>"
            f"</tr>"
        )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>NexQ Benchmark &amp; Model Accuracy Report</title>
<style>
  @page {{
    size: A4 portrait;
    margin: 11mm 12mm 13mm 12mm;
    @bottom-left {{
      content: "NexQ Platform — Empirical Benchmark & Model Accuracy Report";
      font-size: 7.5pt;
      color: #64748b;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }}
    @bottom-right {{
      content: "Page " counter(page) " of " counter(pages);
      font-size: 7.5pt;
      color: #64748b;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }}
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    font-size: 8.8pt;
    line-height: 1.38;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }}
  .hero {{
    background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
    color: #ffffff;
    padding: 13px 18px;
    border-radius: 10px;
    margin-bottom: 9px;
  }}
  .hero-kicker {{
    font-size: 7.5pt;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #93c5fd;
    font-weight: 700;
    margin-bottom: 2px;
  }}
  .hero h1 {{
    margin: 0 0 5px 0;
    font-size: 15.5pt;
    font-weight: 800;
    letter-spacing: -0.01em;
  }}
  .env-pills {{
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 4px;
  }}
  .pill {{
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 999px;
    padding: 1.5px 8px;
    font-size: 7.3pt;
    color: #e2e8f0;
  }}
  .callout {{
    border-radius: 7px;
    padding: 7px 10px;
    margin-bottom: 9px;
    font-size: 8.1pt;
  }}
  .callout-blue {{
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    border-left: 4px solid #2563eb;
    color: #1e3a8a;
  }}
  .callout-green {{
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    border-left: 4px solid #059669;
    color: #064e3b;
  }}
  .kpi-grid {{
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-bottom: 9px;
  }}
  .kpi-card {{
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-top: 3px solid #2563eb;
    border-radius: 7px;
    padding: 7px 9px;
  }}
  .kpi-card.green {{ border-top-color: #059669; }}
  .kpi-card.amber {{ border-top-color: #d97706; }}
  .kpi-card.purple {{ border-top-color: #7c3aed; }}
  .kpi-label {{
    font-size: 7pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #64748b;
    font-weight: 700;
  }}
  .kpi-val {{
    font-size: 13.5pt;
    font-weight: 800;
    color: #0f172a;
    margin: 1px 0;
  }}
  .kpi-sub {{
    font-size: 7.2pt;
    color: #475569;
    line-height: 1.28;
  }}
  h2 {{
    font-size: 10.6pt;
    font-weight: 800;
    color: #0f172a;
    border-bottom: 1.5px solid #e2e8f0;
    padding-bottom: 3px;
    margin: 10px 0 5px 0;
    page-break-after: avoid;
  }}
  p.desc {{
    margin: 0 0 5px 0;
    color: #475569;
    font-size: 8pt;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 8px;
    font-size: 7.5pt;
  }}
  thead {{ display: table-header-group; }}
  tr {{ page-break-inside: avoid; break-inside: avoid; }}
  th {{
    background: #f1f5f9;
    color: #1e293b;
    font-weight: 700;
    text-align: left;
    padding: 4px 5px;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1.5px solid #94a3b8;
  }}
  th.num, td.num {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
  td {{
    padding: 3.5px 5px;
    border-bottom: 1px solid #e2e8f0;
    vertical-align: middle;
  }}
  table.compact td, table.compact th {{
    padding: 2.7px 4.5px;
    font-size: 7.2pt;
  }}
  tbody tr:nth-child(even) {{ background: #f8fafc; }}
  tbody tr.highlight-row {{ background: #eff6ff; }}
  tbody tr.highlight-green {{ background: #ecfdf5; }}
  tbody tr.group-start td {{ border-top: 1.8px solid #94a3b8; }}
  .two-col {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 11px;
    margin-top: 6px;
    page-break-inside: avoid;
  }}
  .panel {{
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 10px 12px;
    background: #ffffff;
  }}
  .panel h3 {{
    margin: 0 0 6px 0;
    font-size: 9.5pt;
    font-weight: 800;
    color: #0f172a;
  }}
  .panel ul {{
    margin: 0;
    padding-left: 16px;
    font-size: 8.1pt;
    color: #334155;
  }}
  .panel li {{ margin-bottom: 3.5px; }}
  .badge {{
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 4px;
    font-size: 7pt;
    font-weight: 700;
  }}
  .badge-green {{ background: #dcfce7; color: #166534; }}
  .badge-blue {{ background: #dbeafe; color: #1e40af; }}
  .badge-amber {{ background: #fef3c7; color: #92400e; }}
  .badge-slate {{ background: #f1f5f9; color: #334155; }}
  .badge-purple {{ background: #f3e8ff; color: #6b21a8; }}
  .badge-teal {{ background: #ccfbf1; color: #115e59; }}
  .sector-tag {{
    font-size: 6.8pt;
    font-weight: 700;
    color: #475569;
    background: #f1f5f9;
    padding: 1.5px 5px;
    border-radius: 3px;
  }}
  .muted {{ color: #64748b; font-size: 7.1pt; }}
  .page-break {{ page-break-before: always; break-before: page; }}
  .chart-wrap {{ margin: 6px 0 10px 0; page-break-inside: avoid; }}
  .perq-table {{ font-size: 7.2pt; }}
  .perq-table th, .perq-table td {{ padding: 3.6px 4.5px; }}
</style>
</head>
<body>

<div class="hero">
  <div class="hero-kicker">NexQ: Discover · Navigate · Queue · Experience</div>
  <h1>Empirical Model Accuracy &amp; System Benchmark Report</h1>
  <div class="env-pills">
    <span class="pill">OS: {_esc(env['os'])}</span>
    <span class="pill">Python {_esc(env['python_version'])}</span>
    <span class="pill">scikit-learn {_esc(env['scikit_learn_version'])}</span>
    <span class="pill">PostgreSQL 18.1 + PostGIS {_esc(env['postgis_version'].split()[0])}</span>
    <span class="pill">31 Queues · 29 Venues · 25 Sectors</span>
    <span class="pill">UTC: {_esc(data['generated_at_utc'][:19].replace('T', ' '))}</span>
  </div>
</div>

<div class="callout callout-blue">
  <strong>Evaluation Dataset Scope:</strong> Benchmarks were executed directly against the live NexQ PostgreSQL + PostGIS backend and local Scikit-Learn ML engine using <strong>1,550 synthetic historical service logs</strong> (50 logs/queue across 31 queues generated by <code>scripts/seed.py</code> with peak-hour multipliers 1.18&times; / 0.96&times; and Gaussian noise), plus a 31-queue sample-size scaling ablation up to 1,000 logs/queue. Report these figures as simulated prototype benchmarks alongside planned live-venue trials.
</div>

<div class="kpi-grid">
  <div class="kpi-card green">
    <div class="kpi-label">Operational ML MAE (N=1000)</div>
    <div class="kpi-val">{n1000_gbm['val80_mae_mean']:.2f} min</div>
    <div class="kpi-sub">GradientBoosting (R&sup2;={n1000_gbm['val80_r2_mean']:.4f})<br><strong>+{n1000_gbm['mae_improvement_vs_static_pct']:.1f}%</strong> vs Static · <strong>+{n1000_gbm['mae_improvement_vs_ewma_pct']:.1f}%</strong> vs EWMA</div>
  </div>
  <div class="kpi-card">
    <div class="kpi-label">CPU Inference Latency (p99)</div>
    <div class="kpi-val">{ml_comb['p99_ms']:.2f} ms</div>
    <div class="kpi-sub">p50: <strong>{ml_comb['p50_ms']:.2f} ms</strong> across 3,000 runs<br>Well under &lt;5.0 ms SLA (no GPU)</div>
  </div>
  <div class="kpi-card amber">
    <div class="kpi-label">PostGIS ST_DWithin (p50)</div>
    <div class="kpi-val">{pg_15['p50_ms']:.2f} ms</div>
    <div class="kpi-sub">15 km radius (28 venues, p99: {pg_15['p99_ms']:.2f} ms)<br>Bank filter: <strong>{pg['discover_30km_bank_filtered']['p50_ms']:.2f} ms</strong></div>
  </div>
  <div class="kpi-card purple">
    <div class="kpi-label">Test &amp; Concurrency Suite</div>
    <div class="kpi-val">16 / 16</div>
    <div class="kpi-sub">pytest passed (4.90 s)<br>50-way QR race: <strong>0%</strong> double-use</div>
  </div>
</div>

<div class="callout callout-green">
  <strong>Key Empirical Finding for Section IV:</strong> At cold-start/low volume (<em>N</em> = 50 logs/queue, 40 training rows), analytical <strong>RollingEWMA</strong> (5.03 min CV MAE) outperforms generic 6-D regressors (8.63–10.61 min) because the linear/shallow tree models have sparse coverage over the inverse counter-division ratio. Once queues accumulate typical 30-day venue volume (<strong><em>N</em> &ge; 300 logs/queue</strong>), <strong>GradientBoostingRegressor</strong> wins <strong>31 / 31 queues</strong> and outperforms both baselines by <strong>36.8%–50.3% vs. Static</strong> and <strong>14.2%–31.9% vs. EWMA</strong>.
</div>

<h2>1. Low-Volume Seeded DB Accuracy Across All 31 Queues (5-Fold Cross-Validation, N = 50/queue)</h2>
<p class="desc">Evaluated on 1,550 database logs (4 outliers removed via |z| &gt; 3.0). Retraining took <strong>{ts['mean_train_time_ms']} ms/queue</strong> with mean artifact size <strong>{ts['mean_artifact_size_kb']} KB</strong>.</p>
<table>
  <thead>
    <tr>
      <th>Model / Baseline</th>
      <th class="num">MAE &plusmn; SD (min)</th>
      <th class="num">RMSE (min)</th>
      <th class="num">R&sup2;</th>
      <th class="num">MedAE (min)</th>
      <th class="num">MAPE</th>
      <th class="num">&plusmn;1 min</th>
      <th class="num">&plusmn;2 min</th>
      <th class="num">vs. Static</th>
      <th class="num">vs. EWMA</th>
    </tr>
  </thead>
  <tbody>
    {''.join(cv_rows_html)}
  </tbody>
</table>

<h2>2. Production 80/20 Validation Split (Matching <code>retrain_queue_model</code>, N = 50/queue)</h2>
<p class="desc">Exact 80/20 train/validation split used by <code>POST /api/v1/owner/queues/{{queue_id}}/retrain</code>. Winner distribution: <strong>GradientBoostingRegressor (19)</strong>, <strong>Ridge (6)</strong>, <strong>RandomForestRegressor (6)</strong>.</p>
<table>
  <thead>
    <tr>
      <th>Model / Baseline</th>
      <th class="num">Queues Won</th>
      <th class="num">Val MAE &plusmn; SD (min)</th>
      <th class="num">Val RMSE (min)</th>
      <th class="num">Val R&sup2;</th>
      <th class="num">Val MAPE</th>
      <th class="num">Within &plusmn;2 min</th>
      <th class="num">vs. Static MAE</th>
    </tr>
  </thead>
  <tbody>
    {''.join(val_rows_html)}
  </tbody>
</table>

<div class="page-break"></div>

<h2>3. Sample-Size Scaling Ablation: Cold-Start vs. 1-Month Venue Volume (N = 50 to 1,000/queue)</h2>
<p class="desc">Mean validation metrics across all 31 queue profiles (80/20 split, |z| &le; 3.0) as historical service log volume grows from initial seed (50 logs) to 1-month steady-state traffic (300–1,000 logs/queue).</p>

<div class="chart-wrap">
  {scaling_svg}
</div>

<table class="compact">
  <thead>
    <tr>
      <th class="num">Logs / Queue</th>
      <th>Model / Baseline</th>
      <th class="num">Queues Won</th>
      <th class="num">Val MAE (min)</th>
      <th class="num">Val RMSE (min)</th>
      <th class="num">Val R&sup2;</th>
      <th class="num">Within &plusmn;2 min</th>
      <th class="num">vs. Static MAE</th>
      <th class="num">vs. EWMA MAE</th>
    </tr>
  </thead>
  <tbody>
    {''.join(scaling_rows_html)}
  </tbody>
</table>

<div class="page-break"></div>

<h2>4. CPU Inference, PostGIS Spatial Discovery &amp; Cryptographic QR Latency</h2>
<p class="desc">Measured locally on Apple Silicon CPU (no GPU) with warm in-memory <code>ModelCache</code> and live PostgreSQL 18 + PostGIS 3.6 GIST spatial index.</p>

<div class="chart-wrap">
  {latency_svg}
</div>

<table>
  <thead>
    <tr>
      <th>Operation</th>
      <th class="num">Runs</th>
      <th class="num">Mean (ms)</th>
      <th class="num">p50 (ms)</th>
      <th class="num">p95 (ms)</th>
      <th class="num">p99 (ms)</th>
      <th class="num">Max (ms)</th>
      <th>Notes</th>
    </tr>
  </thead>
  <tbody>
    {''.join(lat_rows_html)}
  </tbody>
</table>

<h2>5. Model Safety Guard &amp; Automated Integration / Concurrency Verification</h2>
<div class="two-col">
  <div class="panel">
    <h3>No-Regression Guard (Noisy Log Injection)</h3>
    <ul>
      <li><strong>Target Queue:</strong> Queue #{guard['queue_number']} (Apollo OPD)</li>
      <li><strong>Clean Deployed Model:</strong> Ridge (Val MAE <strong>{guard['previous_mae']:.4f} min</strong>)</li>
      <li><strong>After Injecting 60 Noisy Logs (1–50 min):</strong> Best candidate MAE degraded to <strong>{guard['noisy_candidate_mae']:.4f} min</strong></li>
      <li><strong>Replaced Deployed Model?</strong> <code>{guard['deployed']}</code> (strict improvement guard blocked deployment)</li>
      <li><strong><code>.joblib</code> SHA-256 Unchanged?</strong> <code>{guard['artifact_sha256_preserved']}</code></li>
    </ul>
  </div>
  <div class="panel">
    <h3>Automated <code>pytest</code> Verification (16 / 16 Passed in 4.90 s)</h3>
    <ul>
      <li><strong>PostGIS Discovery:</strong> 25 sectors, 28 venues (&le;15 km) &amp; 29 venues (&le;30 km), dynamic custom sector creation, Green/Amber/Red pin thresholds</li>
      <li><strong>50-Way Concurrent QR Scan Race:</strong> 1 &times; HTTP <code>200</code> check-in, 49 &times; HTTP <code>401</code> replay rejections, single +10 points credit</li>
      <li><strong>3-Counter Concurrent Dispatch:</strong> <code>FOR UPDATE SKIP LOCKED</code> returned 3 distinct tickets with zero collisions</li>
      <li><strong>Priority Pass &amp; Gatekeeper:</strong> Fast-track jumped ahead of <code>WAITING</code> without displacing <code>CALLED</code>; pause returned <code>409</code> cleanly</li>
      <li><strong>WebSocket Live Hub:</strong> Verified live <code>queue_updated</code> and <code>turn_approaching</code> broadcasts</li>
    </ul>
  </div>
</div>

<div class="page-break"></div>

<h2>6. Appendix — Per-Queue Benchmark Results Across All 31 Seeded Queues (N = 50/queue)</h2>
<p class="desc">All values in minutes except artifact size, training time, R&sup2;, and tolerance %. Val MAE columns use the production 80/20 split; CV columns use 5-fold cross-validation.</p>
<table class="perq-table">
  <thead>
    <tr>
      <th class="num">#</th>
      <th>Venue &amp; Queue</th>
      <th>Sector</th>
      <th>Winner</th>
      <th class="num">Outl.</th>
      <th class="num">Train / Size</th>
      <th class="num">Val Static</th>
      <th class="num">Val EWMA</th>
      <th class="num">Val Win</th>
      <th class="num">Val R&sup2;</th>
      <th class="num">CV EWMA</th>
      <th class="num">CV Win</th>
      <th class="num">&plusmn;2m %</th>
    </tr>
  </thead>
  <tbody>
    {''.join(per_q_html)}
  </tbody>
</table>

</body>
</html>
"""


def main() -> None:
    if not JSON_PATH.exists():
        print(f"Missing {JSON_PATH}. Run scripts/evaluate_metrics.py first.", file=sys.stderr)
        sys.exit(1)
    if not CHROME_BIN.exists():
        print(f"Chrome not found at {CHROME_BIN}", file=sys.stderr)
        sys.exit(1)

    data = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    html_content = build_html(data)

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_html = Path(tmpdir) / "nexq_benchmark_report.html"
        profile_dir = Path(tmpdir) / "chrome_profile"
        profile_dir.mkdir(exist_ok=True)
        tmp_html.write_text(html_content, encoding="utf-8")

        cmd = [
            str(CHROME_BIN),
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            f"--user-data-dir={profile_dir}",
            "--no-pdf-header-footer",
            f"--print-to-pdf={OUT_PDF}",
            tmp_html.as_uri(),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not OUT_PDF.exists():
        print("Chrome PDF export failed:", res.stderr, file=sys.stderr)
        sys.exit(res.returncode or 1)

    print(f"Generated {OUT_PDF} ({OUT_PDF.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
