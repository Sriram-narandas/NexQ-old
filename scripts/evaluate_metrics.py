#!/usr/bin/env python3
"""
NexQ Empirical Evaluation & Benchmark Runner

Evaluates:
  1. Per-queue ML accuracy across all seeded queues (Ridge, RandomForestRegressor,
     GradientBoostingRegressor, Deployed Winner) vs. Static Cold-Start and Rolling-EWMA baselines
     under both:
       - Production 80/20 validation split (matching ml_engine.retrain_queue_model)
       - 5-fold cross-validation across all non-outlier logs per queue
  2. CPU inference latency (cold-start formula & cached .joblib per algorithm)
  3. Noisy-log no-regression rollback guard verification
  4. PostGIS ST_DWithin geospatial discovery query latency (5 km, 15 km, 30 km, filtered)
  5. HMAC-SHA256 QR token signing & verification latency

Outputs standard research-ready files in `benchmarks/`:
  - benchmarks/model_comparison_summary.csv
  - benchmarks/per_queue_ml_metrics.csv
  - benchmarks/system_latency_benchmarks.csv
  - benchmarks/nexq_evaluation_metrics.json
  - benchmarks/BENCHMARK_REPORT.md
"""

from __future__ import annotations

import asyncio
import csv
import hashlib
import json
import os
import platform
import random
import statistics
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from uuid import UUID

import numpy as np
import pandas as pd
import psycopg
import sklearn
from dotenv import load_dotenv
from psycopg.rows import dict_row
from sklearn.base import clone
from sklearn.metrics import (
    mean_absolute_error,
    mean_absolute_percentage_error,
    median_absolute_error,
    r2_score,
    root_mean_squared_error,
)
from sklearn.model_selection import KFold, train_test_split

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
BENCHMARKS_DIR = ROOT_DIR / "benchmarks"

for path in (str(ROOT_DIR), str(BACKEND_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

load_dotenv(ROOT_DIR / ".env")

from app.config import get_settings  # noqa: E402
from app.db import close_pool, get_pool, init_pool  # noqa: E402
from app.ml_predictor import (  # noqa: E402
    compute_fallback_wait,
    model_cache,
    predict_wait_mins,
)
from app.modules.discovery.service import discover_businesses  # noqa: E402
from app.modules.ml_engine.service import (  # noqa: E402
    _build_candidates,
    retrain_queue_model,
)
from app.security import parse_and_verify_qr_token, sign_qr_token  # noqa: E402
from scripts.seed import seed_database  # noqa: E402

FEATURE_COLS = [
    "people_ahead_at_join",
    "active_counters_at_join",
    "service_type_code",
    "hour_of_day",
    "day_of_week",
    "rolling_avg_service_mins",
]


def _clean_model_artifacts() -> None:
    models_dir = ROOT_DIR / "models"
    for p in models_dir.glob("model_*.joblib"):
        p.unlink(missing_ok=True)
    model_cache.clear()


def _compute_regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    y_true_arr = np.asarray(y_true, dtype=np.float64)
    y_pred_arr = np.maximum(0.5, np.asarray(y_pred, dtype=np.float64))
    abs_err = np.abs(y_true_arr - y_pred_arr)
    safe_denom = np.maximum(np.abs(y_true_arr), 1e-6)
    mape = float(np.mean(abs_err / safe_denom) * 100.0)
    return {
        "mae": float(mean_absolute_error(y_true_arr, y_pred_arr)),
        "rmse": float(root_mean_squared_error(y_true_arr, y_pred_arr)),
        "medae": float(median_absolute_error(y_true_arr, y_pred_arr)),
        "r2": float(r2_score(y_true_arr, y_pred_arr)) if len(y_true_arr) > 1 else 0.0,
        "mape_pct": mape,
        "within_1min_pct": float(np.mean(abs_err <= 1.0) * 100.0),
        "within_2min_pct": float(np.mean(abs_err <= 2.0) * 100.0),
    }


def _summarize_latencies(latencies_ms: list[float]) -> dict[str, float]:
    arr = np.asarray(latencies_ms, dtype=np.float64)
    return {
        "samples": int(len(arr)),
        "mean_ms": round(float(np.mean(arr)), 4),
        "std_ms": round(float(np.std(arr)), 4),
        "min_ms": round(float(np.min(arr)), 4),
        "p50_ms": round(float(np.percentile(arr, 50)), 4),
        "p95_ms": round(float(np.percentile(arr, 95)), 4),
        "p99_ms": round(float(np.percentile(arr, 99)), 4),
        "max_ms": round(float(np.max(arr)), 4),
    }


def _evaluate_queue_splits(
    df: pd.DataFrame,
    default_service_mins: float,
) -> dict[str, Any]:
    total_samples = len(df)
    wait_series = df["actual_wait_mins"].astype(float)
    std_val = float(wait_series.std(ddof=0))
    if std_val > 1e-9:
        z_scores = (wait_series - float(wait_series.mean())) / std_val
        clean_df = df[z_scores.abs() <= 3.0].copy().reset_index(drop=True)
    else:
        clean_df = df.copy().reset_index(drop=True)

    outliers_removed = total_samples - len(clean_df)
    X = clean_df[FEATURE_COLS].to_numpy(dtype=np.float64)
    y = clean_df["actual_wait_mins"].to_numpy(dtype=np.float64)

    # Analytical baselines
    static_preds = np.array(
        [
            compute_fallback_wait(
                int(row["people_ahead_at_join"]),
                int(row["active_counters_at_join"]),
                default_service_mins,
            )
            for _, row in clean_df.iterrows()
        ],
        dtype=np.float64,
    )
    ewma_preds = np.array(
        [
            compute_fallback_wait(
                int(row["people_ahead_at_join"]),
                int(row["active_counters_at_join"]),
                float(row["rolling_avg_service_mins"]),
            )
            for _, row in clean_df.iterrows()
        ],
        dtype=np.float64,
    )

    # 1) Production 80/20 split (identical random_state=42 to ml_engine/service.py)
    idx_all = np.arange(len(clean_df))
    idx_train, idx_val = train_test_split(idx_all, test_size=0.2, random_state=42)
    X_train, X_val = X[idx_train], X[idx_val]
    y_train, y_val = y[idx_train], y[idx_val]

    val_metrics: dict[str, dict[str, float]] = {
        "StaticColdStart": _compute_regression_metrics(y_val, static_preds[idx_val]),
        "RollingEWMA": _compute_regression_metrics(y_val, ewma_preds[idx_val]),
    }
    best_name = ""
    best_mae = float("inf")
    for name, est in _build_candidates():
        est.fit(X_train, y_train)
        preds = est.predict(X_val)
        m = _compute_regression_metrics(y_val, preds)
        val_metrics[name] = m
        if m["mae"] < best_mae:
            best_mae = m["mae"]
            best_name = name
    val_metrics["DeployedWinner"] = dict(val_metrics[best_name])

    # 2) 5-Fold Cross-Validation across all non-outlier logs
    kf = KFold(n_splits=5, shuffle=True, random_state=42)
    oof_preds: dict[str, np.ndarray] = {
        name: np.zeros(len(clean_df), dtype=np.float64) for name, _ in _build_candidates()
    }
    for tr_idx, va_idx in kf.split(X):
        for name, base_est in _build_candidates():
            est = clone(base_est)
            est.fit(X[tr_idx], y[tr_idx])
            oof_preds[name][va_idx] = est.predict(X[va_idx])

    cv_metrics: dict[str, dict[str, float]] = {
        "StaticColdStart": _compute_regression_metrics(y, static_preds),
        "RollingEWMA": _compute_regression_metrics(y, ewma_preds),
    }
    cv_best_name = ""
    cv_best_mae = float("inf")
    for name in oof_preds:
        m = _compute_regression_metrics(y, oof_preds[name])
        cv_metrics[name] = m
        if m["mae"] < cv_best_mae:
            cv_best_mae = m["mae"]
            cv_best_name = name

    return {
        "total_samples": int(total_samples),
        "clean_samples": int(len(clean_df)),
        "outliers_removed": int(outliers_removed),
        "train_samples": int(len(idx_train)),
        "val_samples": int(len(idx_val)),
        "val_winner_algorithm": best_name,
        "cv_best_algorithm": cv_best_name,
        "val_metrics": val_metrics,
        "cv_metrics": cv_metrics,
        "oof_y_true": y,
        "oof_preds": {
            "StaticColdStart": static_preds,
            "RollingEWMA": ewma_preds,
            **oof_preds,
            "DeployedWinner": oof_preds[best_name],
        },
        "val_y_true": y_val,
    }


async def run_benchmarks() -> dict[str, Any]:
    _clean_model_artifacts()
    seed_database(reset=True)

    await init_pool()
    try:
        pool = get_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute("SELECT version() AS pg_ver, PostGIS_Version() AS postgis_ver;")
                ver_row = await cur.fetchone()
                await cur.execute(
                    """
                    SELECT
                        q.queue_id, q.queue_number, q.service_type, q.service_type_code,
                        q.default_service_mins, q.rolling_avg_service_mins,
                        COALESCE(ac.cnt, 2)::int AS active_counters,
                        b.business_id, b.name AS business_name, b.category::text AS sector,
                        b.owner_id
                    FROM queues q
                    JOIN businesses b ON b.business_id = q.business_id
                    LEFT JOIN (
                        SELECT queue_id, COUNT(*) AS cnt
                        FROM counters WHERE status = 'ACTIVE'
                        GROUP BY queue_id
                    ) ac ON ac.queue_id = q.queue_id
                    ORDER BY q.queue_number ASC;
                    """
                )
                queues = await cur.fetchall()

        per_queue_rows: list[dict[str, Any]] = []
        model_names = [
            "StaticColdStart",
            "RollingEWMA",
            "Ridge",
            "RandomForestRegressor",
            "GradientBoostingRegressor",
            "DeployedWinner",
        ]
        pooled_oof_y: list[np.ndarray] = []
        pooled_oof_preds: dict[str, list[np.ndarray]] = {m: [] for m in model_names}
        val_per_queue: dict[str, list[dict[str, float]]] = {m: [] for m in model_names}
        cv_per_queue: dict[str, list[dict[str, float]]] = {m: [] for m in model_names}

        winner_counts: dict[str, int] = {}
        queue_ids_by_algo: dict[str, list[tuple[UUID, int, float]]] = {}

        for q in queues:
            qid: UUID = q["queue_id"]
            owner_id: UUID = q["owner_id"]
            async with pool.connection() as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT
                            people_ahead_at_join, active_counters_at_join,
                            service_type_code, hour_of_day, day_of_week,
                            rolling_avg_service_mins, actual_wait_mins
                        FROM service_logs_and_feedback
                        WHERE queue_id = %s
                          AND created_at >= NOW() - INTERVAL '30 days'
                        ORDER BY created_at ASC;
                        """,
                        (qid,),
                    )
                    log_rows = await cur.fetchall()

                df = pd.DataFrame(log_rows)
                split_eval = _evaluate_queue_splits(df, float(q["default_service_mins"]))

                t0 = time.perf_counter()
                retrain_res = await retrain_queue_model(conn, qid, owner_id)
                train_ms = (time.perf_counter() - t0) * 1000.0

            model_path = model_cache.model_file_path(qid)
            artifact_kb = round(model_path.stat().st_size / 1024.0, 2) if model_path.exists() else 0.0
            winner = retrain_res["candidate_algorithm"]
            winner_counts[winner] = winner_counts.get(winner, 0) + 1
            queue_ids_by_algo.setdefault(winner, []).append(
                (qid, int(q["service_type_code"]), float(q["rolling_avg_service_mins"]))
            )

            pooled_oof_y.append(split_eval["oof_y_true"])
            for m in model_names:
                val_per_queue[m].append(split_eval["val_metrics"][m])
                if m in split_eval["cv_metrics"]:
                    cv_per_queue[m].append(split_eval["cv_metrics"][m])
                else:
                    cv_per_queue[m].append(split_eval["cv_metrics"][winner])
                pooled_oof_preds[m].append(split_eval["oof_preds"][m])

            val_m = split_eval["val_metrics"]
            cv_m = split_eval["cv_metrics"]
            per_queue_rows.append(
                {
                    "queue_number": int(q["queue_number"]),
                    "queue_id": str(qid),
                    "business_name": q["business_name"],
                    "sector": q["sector"],
                    "service_type": q["service_type"],
                    "total_samples": split_eval["total_samples"],
                    "outliers_removed": split_eval["outliers_removed"],
                    "clean_samples": split_eval["clean_samples"],
                    "deployed": bool(retrain_res["deployed"]),
                    "winner_algorithm": winner,
                    "train_time_ms": round(train_ms, 2),
                    "artifact_size_kb": artifact_kb,
                    "val_static_mae": round(val_m["StaticColdStart"]["mae"], 4),
                    "val_ewma_mae": round(val_m["RollingEWMA"]["mae"], 4),
                    "val_ridge_mae": round(val_m["Ridge"]["mae"], 4),
                    "val_rf_mae": round(val_m["RandomForestRegressor"]["mae"], 4),
                    "val_gbm_mae": round(val_m["GradientBoostingRegressor"]["mae"], 4),
                    "val_winner_mae": round(val_m["DeployedWinner"]["mae"], 4),
                    "val_winner_rmse": round(val_m["DeployedWinner"]["rmse"], 4),
                    "val_winner_r2": round(val_m["DeployedWinner"]["r2"], 4),
                    "cv5_static_mae": round(cv_m["StaticColdStart"]["mae"], 4),
                    "cv5_ewma_mae": round(cv_m["RollingEWMA"]["mae"], 4),
                    "cv5_ridge_mae": round(cv_m["Ridge"]["mae"], 4),
                    "cv5_rf_mae": round(cv_m["RandomForestRegressor"]["mae"], 4),
                    "cv5_gbm_mae": round(cv_m["GradientBoostingRegressor"]["mae"], 4),
                    "cv5_winner_mae": round(cv_m[winner]["mae"], 4),
                    "cv5_winner_rmse": round(cv_m[winner]["rmse"], 4),
                    "cv5_winner_r2": round(cv_m[winner]["r2"], 4),
                    "cv5_winner_within_2min_pct": round(cv_m[winner]["within_2min_pct"], 2),
                }
            )

        # Inference latency benchmarks (CPU, warm ModelCache)
        inference_benchmarks: dict[str, Any] = {}

        # Cold-start baseline latency (1000 iterations)
        cold_latencies = []
        for i in range(1000):
            t0 = time.perf_counter()
            predict_wait_mins(
                queue_id="00000000-0000-0000-0000-000000000999",
                people_ahead=(i % 15) + 1,
                active_counters=(i % 3) + 1,
                service_type_code=0,
                default_service_mins=6.0,
                rolling_avg_service_mins=6.0,
                completed_logs_count=10,
            )
            cold_latencies.append((time.perf_counter() - t0) * 1000.0)
        inference_benchmarks["ColdStartFallback"] = _summarize_latencies(cold_latencies)

        # Per-algorithm cached .joblib inference (1000 iterations per algorithm)
        all_ml_latencies: list[float] = []
        for algo_name, q_list in queue_ids_by_algo.items():
            sample_qid, s_code, s_roll = q_list[0]
            # Warm cache once
            predict_wait_mins(sample_qid, 5, 2, s_code, 6.0, s_roll, 50)
            lats = []
            for i in range(1000):
                t0 = time.perf_counter()
                predict_wait_mins(
                    sample_qid, (i % 15) + 1, (i % 3) + 1, s_code, 6.0, s_roll, 50
                )
                lats.append((time.perf_counter() - t0) * 1000.0)
            inference_benchmarks[algo_name] = _summarize_latencies(lats)
            all_ml_latencies.extend(lats)
        inference_benchmarks["AllDeployedModelsCombined"] = _summarize_latencies(all_ml_latencies)

        # PostGIS ST_DWithin discovery latency benchmark (20 runs per radius)
        postgis_benchmarks: dict[str, Any] = {}
        async with pool.connection() as conn:
            for label, radius, cat in [
                ("discover_5km_all", 5.0, None),
                ("discover_15km_all", 15.0, None),
                ("discover_30km_all", 30.0, None),
                ("discover_30km_bank_filtered", 30.0, "BANK"),
            ]:
                # Warmup
                warm = await discover_businesses(conn, 17.3850, 78.4867, radius_km=radius, category=cat)
                lats = []
                for _ in range(25):
                    t0 = time.perf_counter()
                    await discover_businesses(conn, 17.3850, 78.4867, radius_km=radius, category=cat)
                    lats.append((time.perf_counter() - t0) * 1000.0)
                summary = _summarize_latencies(lats)
                summary["venues_returned"] = warm["count"]
                postgis_benchmarks[label] = summary

        # Cryptographic QR sign + verify latency (1000 iterations)
        settings = get_settings()
        qr_sign_lats = []
        qr_verify_lats = []
        exp = datetime.now(timezone.utc) + timedelta(minutes=120)
        sample_qid_str = str(queues[0]["queue_id"])
        for i in range(1000):
            t0 = time.perf_counter()
            tok, _ = sign_qr_token(f"NQ-1-{100+i}", sample_qid_str, exp, settings.SECRET_KEY)
            qr_sign_lats.append((time.perf_counter() - t0) * 1000.0)

            t1 = time.perf_counter()
            ok, _, _ = parse_and_verify_qr_token(tok, settings.SECRET_KEY)
            assert ok
            qr_verify_lats.append((time.perf_counter() - t1) * 1000.0)

        crypto_benchmarks = {
            "qr_hmac_sign": _summarize_latencies(qr_sign_lats),
            "qr_hmac_parse_verify": _summarize_latencies(qr_verify_lats),
        }

        # Verify no-regression guard on noisy logs (and restore clean seed afterwards!)
        test_q = queues[0]
        test_qid = test_q["queue_id"]
        test_owner = test_q["owner_id"]
        test_biz = test_q["business_id"]
        test_model_path = model_cache.model_file_path(test_qid)
        sha_before = hashlib.sha256(test_model_path.read_bytes()).hexdigest()

        rng = random.Random(123)
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute("SELECT customer_id FROM customer_profiles LIMIT 1;")
                cust_id = (await cur.fetchone())["customer_id"]
                for _ in range(60):
                    await cur.execute(
                        """
                        INSERT INTO service_logs_and_feedback (
                            queue_id, customer_id, business_id,
                            actual_wait_mins, actual_service_mins,
                            people_ahead_at_join, active_counters_at_join,
                            service_type_code, hour_of_day, day_of_week,
                            rolling_avg_service_mins
                        ) VALUES (%s, %s, %s, %s, 6.0, %s, 2, 0, %s, %s, 6.0);
                        """,
                        (
                            test_qid,
                            cust_id,
                            test_biz,
                            rng.uniform(1.0, 50.0),
                            rng.randint(1, 15),
                            rng.randint(9, 19),
                            rng.randint(0, 6),
                        ),
                    )
            await conn.commit()
            noisy_res = await retrain_queue_model(conn, test_qid, test_owner)
        sha_after = hashlib.sha256(test_model_path.read_bytes()).hexdigest()
        no_regression_guard = {
            "queue_number": int(test_q["queue_number"]),
            "previous_mae": noisy_res["previous_mae"],
            "noisy_candidate_mae": noisy_res["candidate_mae"],
            "deployed": bool(noisy_res["deployed"]),
            "artifact_sha256_preserved": sha_before == sha_after,
            "reason": noisy_res["reason"],
        }

        # Aggregate summary table across all 31 queues
        y_all_oof = np.concatenate(pooled_oof_y)
        summary_rows: list[dict[str, Any]] = []
        static_val_mae = float(np.mean([x["mae"] for x in val_per_queue["StaticColdStart"]]))
        ewma_val_mae = float(np.mean([x["mae"] for x in val_per_queue["RollingEWMA"]]))
        static_cv_mae = float(np.mean([x["mae"] for x in cv_per_queue["StaticColdStart"]]))
        ewma_cv_mae = float(np.mean([x["mae"] for x in cv_per_queue["RollingEWMA"]]))

        for m in model_names:
            vm = val_per_queue[m]
            cm = cv_per_queue[m]
            pooled_m = _compute_regression_metrics(y_all_oof, np.concatenate(pooled_oof_preds[m]))

            val_mae_mean = float(np.mean([x["mae"] for x in vm]))
            cv_mae_mean = float(np.mean([x["mae"] for x in cm]))

            lat_key = (
                "ColdStartFallback"
                if m in ("StaticColdStart", "RollingEWMA")
                else ("AllDeployedModelsCombined" if m == "DeployedWinner" else m)
            )
            p50_lat = inference_benchmarks.get(lat_key, {}).get("p50_ms", None)
            p99_lat = inference_benchmarks.get(lat_key, {}).get("p99_ms", None)

            summary_rows.append(
                {
                    "model": m,
                    "queues_evaluated": len(queues),
                    "wins_on_80_20_val": winner_counts.get(m, 0) if m not in ("StaticColdStart", "RollingEWMA", "DeployedWinner") else (len(queues) if m == "DeployedWinner" else 0),
                    "val80_mae_mean": round(val_mae_mean, 4),
                    "val80_mae_std": round(float(np.std([x["mae"] for x in vm])), 4),
                    "val80_rmse_mean": round(float(np.mean([x["rmse"] for x in vm])), 4),
                    "val80_r2_mean": round(float(np.mean([x["r2"] for x in vm])), 4),
                    "val80_mape_pct": round(float(np.mean([x["mape_pct"] for x in vm])), 2),
                    "val80_within_1min_pct": round(float(np.mean([x["within_1min_pct"] for x in vm])), 2),
                    "val80_within_2min_pct": round(float(np.mean([x["within_2min_pct"] for x in vm])), 2),
                    "val80_mae_improvement_vs_static_pct": round((static_val_mae - val_mae_mean) / static_val_mae * 100.0, 2),
                    "val80_mae_improvement_vs_ewma_pct": round((ewma_val_mae - val_mae_mean) / ewma_val_mae * 100.0, 2),
                    "cv5_mae_mean": round(cv_mae_mean, 4),
                    "cv5_mae_std": round(float(np.std([x["mae"] for x in cm])), 4),
                    "cv5_rmse_mean": round(float(np.mean([x["rmse"] for x in cm])), 4),
                    "cv5_r2_mean": round(float(np.mean([x["r2"] for x in cm])), 4),
                    "cv5_medae_mean": round(float(np.mean([x["medae"] for x in cm])), 4),
                    "cv5_mape_pct": round(float(np.mean([x["mape_pct"] for x in cm])), 2),
                    "cv5_within_1min_pct": round(float(np.mean([x["within_1min_pct"] for x in cm])), 2),
                    "cv5_within_2min_pct": round(float(np.mean([x["within_2min_pct"] for x in cm])), 2),
                    "cv5_pooled_mae": round(pooled_m["mae"], 4),
                    "cv5_pooled_rmse": round(pooled_m["rmse"], 4),
                    "cv5_pooled_r2": round(pooled_m["r2"], 4),
                    "cv5_mae_improvement_vs_static_pct": round((static_cv_mae - cv_mae_mean) / static_cv_mae * 100.0, 2),
                    "cv5_mae_improvement_vs_ewma_pct": round((ewma_cv_mae - cv_mae_mean) / ewma_cv_mae * 100.0, 2),
                    "inference_p50_ms": p50_lat,
                    "inference_p99_ms": p99_lat,
                }
            )

        # Sample-size scaling ablation across all 31 queue profiles (N = 50..1000 logs/queue)
        scaling_rows: list[dict[str, Any]] = []
        scaling_models = [
            "StaticColdStart",
            "RollingEWMA",
            "Ridge",
            "RandomForestRegressor",
            "GradientBoostingRegressor",
            "DeployedWinner",
        ]
        for n_samples in [50, 150, 300, 600, 1000]:
            per_model_metrics: dict[str, list[dict[str, float]]] = {m: [] for m in scaling_models}
            algo_wins: dict[str, int] = {}
            for q in queues:
                rng_s = random.Random(42 + int(q["queue_number"]))
                s_default = float(q["default_service_mins"])
                s_roll = s_default
                code = int(q["service_type_code"])
                max_c = max(int(q["active_counters"]), 2)
                rows_s: list[dict[str, float]] = []
                for _ in range(n_samples):
                    hour = rng_s.choice([9, 10, 11, 12, 14, 15, 16, 17, 18, 19])
                    dow = rng_s.randint(0, 6)
                    people = rng_s.randint(1, 18)
                    counters = rng_s.randint(1, max_c)
                    peak = 1.18 if hour in (10, 11, 17, 18) else 0.96
                    s_act = max(1.5, rng_s.gauss(s_default * peak, max(0.5, s_default * 0.12)))
                    base_w = (people / counters) * s_roll * peak + code * 0.8
                    actual_w = max(0.5, base_w + rng_s.gauss(0.0, 0.9))
                    s_roll = 0.85 * s_roll + 0.15 * s_act
                    rows_s.append(
                        {
                            "people_ahead_at_join": float(people),
                            "active_counters_at_join": float(counters),
                            "service_type_code": float(code),
                            "hour_of_day": float(hour),
                            "day_of_week": float(dow),
                            "rolling_avg_service_mins": round(s_roll, 3),
                            "actual_wait_mins": round(actual_w, 2),
                        }
                    )
                df_s = pd.DataFrame(rows_s)
                ev_s = _evaluate_queue_splits(df_s, s_default)
                win_s = ev_s["val_winner_algorithm"]
                algo_wins[win_s] = algo_wins.get(win_s, 0) + 1
                for m in scaling_models:
                    per_model_metrics[m].append(ev_s["val_metrics"][m])

            static_mae_n = float(np.mean([x["mae"] for x in per_model_metrics["StaticColdStart"]]))
            ewma_mae_n = float(np.mean([x["mae"] for x in per_model_metrics["RollingEWMA"]]))
            for m in scaling_models:
                ms = per_model_metrics[m]
                mae_n = float(np.mean([x["mae"] for x in ms]))
                scaling_rows.append(
                    {
                        "logs_per_queue": n_samples,
                        "model": m,
                        "queues_won": algo_wins.get(m, 0) if m not in ("StaticColdStart", "RollingEWMA", "DeployedWinner") else (len(queues) if m == "DeployedWinner" else 0),
                        "val80_mae_mean": round(mae_n, 4),
                        "val80_rmse_mean": round(float(np.mean([x["rmse"] for x in ms])), 4),
                        "val80_r2_mean": round(float(np.mean([x["r2"] for x in ms])), 4),
                        "val80_within_2min_pct": round(float(np.mean([x["within_2min_pct"] for x in ms])), 2),
                        "mae_improvement_vs_static_pct": round((static_mae_n - mae_n) / static_mae_n * 100.0, 2),
                        "mae_improvement_vs_ewma_pct": round((ewma_mae_n - mae_n) / ewma_mae_n * 100.0, 2),
                    }
                )

        # Clean up noisy test injection & retrain clean models so workspace stays pristine
        _clean_model_artifacts()
        seed_database(reset=True)
        async with pool.connection() as conn:
            for q in queues:
                await retrain_queue_model(conn, q["queue_id"], q["owner_id"])

        return {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "dataset_note": (
                "Evaluated on 1,550 synthetic historical service logs (50 logs/queue across 31 queues "
                "and 29 Hyderabad venues spanning 25 sectors) generated by scripts/seed.py with "
                "time-of-day peak multipliers (1.18x peak, 0.96x off-peak) and Gaussian noise."
            ),
            "environment": {
                "os": f"{platform.system()} {platform.release()} ({platform.machine()})",
                "python_version": platform.python_version(),
                "scikit_learn_version": sklearn.__version__,
                "postgres_version": ver_row["pg_ver"],
                "postgis_version": ver_row["postgis_ver"],
            },
            "training_summary": {
                "total_queues": len(queues),
                "total_service_logs": sum(r["total_samples"] for r in per_queue_rows),
                "total_outliers_removed": sum(r["outliers_removed"] for r in per_queue_rows),
                "winner_algorithm_counts": winner_counts,
                "mean_train_time_ms": round(float(np.mean([r["train_time_ms"] for r in per_queue_rows])), 2),
                "mean_artifact_size_kb": round(float(np.mean([r["artifact_size_kb"] for r in per_queue_rows])), 2),
            },
            "model_comparison_summary": summary_rows,
            "sample_size_scaling": scaling_rows,
            "inference_latency_ms": inference_benchmarks,
            "postgis_discovery_latency_ms": postgis_benchmarks,
            "qr_crypto_latency_ms": crypto_benchmarks,
            "no_regression_guard_test": no_regression_guard,
            "per_queue_metrics": per_queue_rows,
        }
    finally:
        await close_pool()


def _write_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    fieldnames = list(dict.fromkeys(k for row in rows for k in row.keys()))
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def _write_markdown_report(path: Path, data: dict[str, Any]) -> None:
    env = data["environment"]
    ts = data["training_summary"]
    guard = data["no_regression_guard_test"]

    lines: list[str] = [
        "# NexQ Empirical Benchmark & Model Accuracy Report",
        "",
        f"- **Generated (UTC):** `{data['generated_at_utc']}`",
        f"- **Environment:** {env['os']} | Python `{env['python_version']}` | scikit-learn `{env['scikit_learn_version']}` | PostGIS `{env['postgis_version']}`",
        f"- **Dataset Scope:** {data['dataset_note']}",
        f"- **Trained Queues:** `{ts['total_queues']}` queues (`{ts['total_service_logs']}` total logs, `{ts['total_outliers_removed']}` `|z| > 3.0` outliers removed)",
        f"- **Winner Distribution (80/20 Validation MAE):** `{json.dumps(ts['winner_algorithm_counts'])}` | Mean retrain time: `{ts['mean_train_time_ms']} ms` | Mean `.joblib` size: `{ts['mean_artifact_size_kb']} KB`",
        "",
        "---",
        "",
        "## 1. Wait-Time Prediction Accuracy Across All 31 Queues (5-Fold Cross-Validation)",
        "",
        "| Model / Baseline | MAE ± SD (min) | RMSE (min) | $R^2$ | MedAE (min) | MAPE (%) | Within ±1 min (%) | Within ±2 min (%) | vs. Static MAE | vs. EWMA MAE |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for r in data["model_comparison_summary"]:
        lines.append(
            f"| **{r['model']}** | {r['cv5_mae_mean']:.4f} ± {r['cv5_mae_std']:.4f} | {r['cv5_rmse_mean']:.4f} | "
            f"{r['cv5_r2_mean']:.4f} | {r['cv5_medae_mean']:.4f} | {r['cv5_mape_pct']:.2f}% | "
            f"{r['cv5_within_1min_pct']:.2f}% | {r['cv5_within_2min_pct']:.2f}% | "
            f"{r['cv5_mae_improvement_vs_static_pct']:+.2f}% | {r['cv5_mae_improvement_vs_ewma_pct']:+.2f}% |"
        )

    lines.extend(
        [
            "",
            "## 2. Production 80/20 Validation Split Metrics (Matching `retrain_queue_model`)",
            "",
            "| Model / Baseline | Queues Won | Val MAE ± SD (min) | Val RMSE (min) | Val $R^2$ | Within ±2 min (%) | vs. Static MAE |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for r in data["model_comparison_summary"]:
        lines.append(
            f"| **{r['model']}** | {r['wins_on_80_20_val']} | {r['val80_mae_mean']:.4f} ± {r['val80_mae_std']:.4f} | "
            f"{r['val80_rmse_mean']:.4f} | {r['val80_r2_mean']:.4f} | {r['val80_within_2min_pct']:.2f}% | "
            f"{r['val80_mae_improvement_vs_static_pct']:+.2f}% |"
        )

    lines.extend(
        [
            "",
            "## 3. CPU Inference, PostGIS Spatial Discovery & Cryptographic QR Latency",
            "",
            "| Operation | Samples | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Notes |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
        ]
    )
    for name, s in data["inference_latency_ms"].items():
        lines.append(
            f"| ML Inference (`{name}`) | {s['samples']} | {s['mean_ms']:.4f} | {s['p50_ms']:.4f} | "
            f"{s['p95_ms']:.4f} | {s['p99_ms']:.4f} | {s['max_ms']:.4f} | Local CPU `ModelCache` |"
        )
    for name, s in data["postgis_discovery_latency_ms"].items():
        lines.append(
            f"| PostGIS `{name}` | {s['samples']} | {s['mean_ms']:.4f} | {s['p50_ms']:.4f} | "
            f"{s['p95_ms']:.4f} | {s['p99_ms']:.4f} | {s['max_ms']:.4f} | {s['venues_returned']} venues returned |"
        )
    for name, s in data["qr_crypto_latency_ms"].items():
        lines.append(
            f"| Crypto `{name}` | {s['samples']} | {s['mean_ms']:.4f} | {s['p50_ms']:.4f} | "
            f"{s['p95_ms']:.4f} | {s['p99_ms']:.4f} | {s['max_ms']:.4f} | HMAC-SHA256 |"
        )

    lines.extend(
        [
            "",
            "## 4. No-Regression Guard Verification (Noisy Log Injection)",
            "",
            f"- **Target Queue:** `#{guard['queue_number']}`",
            f"- **Deployed Clean MAE:** `{guard['previous_mae']}` min",
            f"- **Candidate MAE After 60 Noisy Logs:** `{guard['noisy_candidate_mae']}` min",
            f"- **Model Replaced (`deployed`):** `{guard['deployed']}`",
            f"- **Existing `.joblib` SHA-256 Unchanged:** `{guard['artifact_sha256_preserved']}`",
            f"- **Outcome:** {guard['reason']}",
        ]
    )
    lines.extend(
        [
            "",
            "## 5. Sample-Size Scaling Ablation Across All 31 Queues (80/20 Validation Split)",
            "",
            "| Logs / Queue | Model / Baseline | Queues Won | Val MAE (min) | Val RMSE (min) | Val $R^2$ | Within ±2 min (%) | vs. Static MAE | vs. EWMA MAE |",
            "| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for r in data["sample_size_scaling"]:
        lines.append(
            f"| {r['logs_per_queue']} | **{r['model']}** | {r['queues_won']} | {r['val80_mae_mean']:.4f} | "
            f"{r['val80_rmse_mean']:.4f} | {r['val80_r2_mean']:.4f} | {r['val80_within_2min_pct']:.2f}% | "
            f"{r['mae_improvement_vs_static_pct']:+.2f}% | {r['mae_improvement_vs_ewma_pct']:+.2f}% |"
        )

    lines.extend(
        [
            "",
            "## 6. Generated Standard Files",
            "",
            "- `benchmarks/model_comparison_summary.csv` — Aggregate model & baseline accuracy table (50 logs/queue seeded DB)",
            "- `benchmarks/sample_size_scaling.csv` — Sample-size scaling ablation (`N = 50..1000` logs/queue across all 31 queues)",
            "- `benchmarks/per_queue_ml_metrics.csv` — Per-queue breakdown across all 31 queues",
            "- `benchmarks/system_latency_benchmarks.csv` — ML inference, PostGIS `ST_DWithin`, and HMAC-SHA256 latency statistics",
            "- `benchmarks/nexq_evaluation_metrics.json` — Complete structured evaluation payload",
            "- `benchmarks/BENCHMARK_REPORT.md` — Formatted tables ready for paper insertion",
        ]
    )
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    BENCHMARKS_DIR.mkdir(parents=True, exist_ok=True)
    results = asyncio.run(run_benchmarks())

    _write_csv(BENCHMARKS_DIR / "model_comparison_summary.csv", results["model_comparison_summary"])
    _write_csv(BENCHMARKS_DIR / "sample_size_scaling.csv", results["sample_size_scaling"])
    _write_csv(BENCHMARKS_DIR / "per_queue_ml_metrics.csv", results["per_queue_metrics"])

    latency_rows: list[dict[str, Any]] = []
    for category, group in [
        ("ml_inference", results["inference_latency_ms"]),
        ("postgis_discovery", results["postgis_discovery_latency_ms"]),
        ("qr_crypto", results["qr_crypto_latency_ms"]),
    ]:
        for op_name, stats in group.items():
            latency_rows.append({"category": category, "operation": op_name, **stats})
    _write_csv(BENCHMARKS_DIR / "system_latency_benchmarks.csv", latency_rows)

    (BENCHMARKS_DIR / "nexq_evaluation_metrics.json").write_text(
        json.dumps(results, indent=2), encoding="utf-8"
    )
    _write_markdown_report(BENCHMARKS_DIR / "BENCHMARK_REPORT.md", results)

    print("Evaluation complete! Files written to benchmarks/:")
    for p in sorted(BENCHMARKS_DIR.iterdir()):
        print(f" - {p.relative_to(ROOT_DIR)} ({p.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
