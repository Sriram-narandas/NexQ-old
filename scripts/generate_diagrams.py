#!/usr/bin/env python3
"""
Generate updated high-resolution diagrams for the NexQ research paper in `diagrams/`:
  - diagrams/fig1_system_architecture.svg & .png (1600x1020)
  - diagrams/fig2_uml_class_diagram.svg  & .png (1600x920)

Reflects the implemented codebase:
  - Fig 1: React 19 + TypeScript + Vite, Leaflet / OpenStreetMap, Argon2id + PyJWT,
           WebSocket & SSE Hub, Single Python FastAPI + Uvicorn server with 8 modules,
           Per-queue Scikit-Learn + ModelCache + Owner-Triggered Retraining,
           PostgreSQL 18 + PostGIS 3.6 (15 tables).
  - Fig 2: All 15 implemented entities (12 core + Sector, RewardRedemption, QRVerificationAudit),
           exact enums, dynamic Sector FK, PostGIS GEOGRAPHY(Point, 4326), and methods.
"""

from __future__ import annotations

import html
import subprocess
import tempfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DIAGRAMS_DIR = ROOT_DIR / "diagrams"
CHROME_BIN = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")


def _esc(s: str) -> str:
    return html.escape(s)


def build_fig1_svg() -> tuple[str, int, int]:
    W, H = 1600, 1020
    FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    MONO = "'SF Mono', Menlo, Consolas, monospace"

    p: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" style="font-family:{FONT};">',
        '<defs>',
        '  <filter id="shadow" x="-2%" y="-2%" width="104%" height="106%">',
        '    <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#0f172a" flood-opacity="0.08"/>',
        '  </filter>',
        '  <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">',
        '    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#334155"/>',
        '  </marker>',
        '  <marker id="arr-dash" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">',
        '    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#0f766e"/>',
        '  </marker>',
        '</defs>',
        f'<rect x="0" y="0" width="{W}" height="{H}" fill="#ffffff"/>',
        f'<rect x="18" y="14" width="{W - 36}" height="72" rx="12" fill="#0f172a"/>',
        f'<text x="{W / 2}" y="44" text-anchor="middle" font-size="24" font-weight="800" fill="#ffffff">NexQ — AI-Powered Smart Business Experience Platform</text>',
        f'<text x="{W / 2}" y="70" text-anchor="middle" font-size="15.5" font-weight="600" fill="#93c5fd">Five-Tier System Architecture (Implemented Prototype)</text>',
    ]

    def tier_box(x: int, y: int, w: int, h: int, fill: str, stroke: str, title: str, subtitle: str, title_color: str) -> None:
        p.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="{stroke}" stroke-width="2" filter="url(#shadow)"/>')
        p.append(f'<text x="{x + w / 2}" y="{y + 28}" text-anchor="middle" font-size="16.5" font-weight="800" fill="{title_color}">{_esc(title)}</text>')
        p.append(f'<text x="{x + w / 2}" y="{y + 49}" text-anchor="middle" font-size="13" font-weight="600" fill="#334155">{_esc(subtitle)}</text>')

    def bullets(x: int, y: int, items: list[str], line_h: int = 24, size: int = 12) -> None:
        for idx, it in enumerate(items):
            yy = y + idx * line_h
            if not it.startswith("  "):
                p.append(f'<circle cx="{x}" cy="{yy - 4}" r="2.5" fill="#334155"/>')
            p.append(f'<text x="{x + 10}" y="{yy}" font-size="{size}" fill="#1e293b">{_esc(it.strip())}</text>')

    # ================= TIER 1: Client & Frontend (x=20..360, w=340) =================
    tier_box(20, 104, 340, 822, "#eff6ff", "#3b82f6",
             "Tier 1: Client & Frontend Tier", "(React 19 + TypeScript + Vite + i18n)", "#1e3a8a")
    p.append('<rect x="34" y="164" width="312" height="28" rx="6" fill="#dbeafe" stroke="#93c5fd"/>')
    p.append('<text x="190" y="183" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1e40af">Multi-Language: English (EN), Hindi (HI), Telugu (TE)</text>')

    p.append('<rect x="34" y="206" width="312" height="354" rx="10" fill="#ffffff" stroke="#60a5fa" stroke-width="1.5"/>')
    p.append('<text x="190" y="232" text-anchor="middle" font-size="15" font-weight="800" fill="#1e3a8a">Customer Web App (Browser)</text>')
    p.append('<line x1="48" y1="242" x2="332" y2="242" stroke="#dbeafe" stroke-width="1.5"/>')
    bullets(48, 268, [
        "Interactive Discovery Map",
        "  Leaflet (react-leaflet) + OpenStreetMap",
        "Green / Amber / Red Crowd Indicators",
        "25+ Service Sectors & Radius Search",
        "1-Click Digital Ticket (e.g., NQ-3-104)",
        "Smart Appointments & Priority Pass",
        "Single-Use QR Code Pass (qrcode.react)",
        "Rewards Wallet, Streaks & 5 Badges",
        "Post-Visit 5-Star Rating & Comments",
        "WebSocket Sync & Web Audio Chimes",
        "Instant EN / HI / TE UI Switcher",
    ], line_h=25, size=12)

    p.append('<rect x="34" y="576" width="312" height="332" rx="10" fill="#ffffff" stroke="#60a5fa" stroke-width="1.5"/>')
    p.append('<text x="190" y="602" text-anchor="middle" font-size="15" font-weight="800" fill="#1e3a8a">Business &amp; Staff Browser Portal</text>')
    p.append('<line x1="48" y1="612" x2="332" y2="612" stroke="#dbeafe" stroke-width="1.5"/>')
    bullets(48, 640, [
        "Multi-Counter Controls (Zero Kiosk)",
        "  Call Next / Mark Completed / No-Show",
        "Queue Gatekeeper Pause / Resume Toggle",
        "Webcam & Manual QR (html5-qrcode)",
        "5-Second REST Workspace Sync",
        "Owner Analytics & Reputation Feed",
        "Dynamic Custom Sector & Venue Builder",
        "QR Security Audit Rejections Feed",
        "On-Demand Retrain Queue ML Model UI",
        "Candidate MAE / RMSE Comparison View",
    ], line_h=25, size=12)

    # ================= TIER 2: API Gateway & Real-Time (x=420..692, w=272) =================
    tier_box(420, 104, 272, 822, "#f0fdfa", "#14b8a6",
             "Tier 2: API Gateway &", "Real-Time Streaming Tier", "#115e59")

    t2_cards = [
        ("Auth & RBAC Security", "Argon2id (pwdlib) Hashing", "PyJWT (CUSTOMER / STAFF / OWNER)"),
        ("HTTPS REST API Gateway", "FastAPI /api/v1/* Endpoints", "Standardized JSON Error Envelope"),
        ("WebSocket & SSE Hub", "WS /api/v1/ws/queues/{id}", "SSE /api/v1/sse/queues/{id} + Ping"),
        ("Validation & Routing", "Pydantic v2 Schema Guards", "Bounds & Role Enforcement"),
        ("Concurrency & Audit", "PostgreSQL Pool (psycopg_pool)", "Replay & Tamper Audit Trail"),
    ]
    for idx, (t_title, l1, l2) in enumerate(t2_cards):
        cy = 180 + idx * 146
        p.append(f'<rect x="434" y="{cy}" width="244" height="122" rx="9" fill="#ffffff" stroke="#5eead4" stroke-width="1.5"/>')
        p.append(f'<text x="556" y="{cy + 30}" text-anchor="middle" font-size="14" font-weight="800" fill="#0f766e">{_esc(t_title)}</text>')
        p.append(f'<line x1="448" y1="{cy + 40}" x2="664" y2="{cy + 40}" stroke="#ccfbf1"/>')
        p.append(f'<text x="556" y="{cy + 67}" text-anchor="middle" font-size="11.8" fill="#1e293b">{_esc(l1)}</text>')
        p.append(f'<text x="556" y="{cy + 93}" text-anchor="middle" font-size="11.2" fill="#475569">{_esc(l2)}</text>')

    # ================= TIER 3: Modular Backend Tier (x=752..1268, w=516, y=104..610) =================
    tier_box(752, 104, 516, 506, "#f0fdf4", "#22c55e",
             "Tier 3: Modular Backend Tier", "(Single Python FastAPI + Uvicorn Server — 8 Domain Modules)", "#14532d")
    p.append('<rect x="770" y="164" width="480" height="28" rx="6" fill="#166534"/>')
    p.append('<text x="1010" y="183" text-anchor="middle" font-size="13.5" font-weight="700" fill="#ffffff">Unified FastAPI Application Server (8 Modules)</text>')

    modules = [
        ("auth Module", "Register, Login, Argon2id & Language"),
        ("discovery Module", "PostGIS ST_DWithin & 25+ Sectors"),
        ("queue Module", "Tickets, Priority Pass & Slot Locks"),
        ("qr_checkin Module", "HMAC-SHA256 Atomic Verification"),
        ("counter_staff Module", "SKIP LOCKED Dispatch & Gatekeeper"),
        ("rewards_feedback Module", "Points, Streaks, 5 Badges & Ratings"),
        ("ml_engine Module", "Owner Dashboard, Venues & Retrain"),
        ("notifications Module", "Live WS / SSE Queue Broadcast Hub"),
    ]
    for idx, (m_name, m_desc) in enumerate(modules):
        col = idx % 2
        row = idx // 2
        mx = 770 + col * 246
        my = 206 + row * 96
        p.append(f'<rect x="{mx}" y="{my}" width="234" height="82" rx="8" fill="#ffffff" stroke="#86efac" stroke-width="1.5"/>')
        p.append(f'<text x="{mx + 14}" y="{my + 29}" font-size="13.5" font-weight="800" fill="#166534" font-family="{MONO}">{_esc(m_name)}</text>')
        p.append(f'<line x1="{mx + 14}" y1="{my + 39}" x2="{mx + 220}" y2="{my + 39}" stroke="#dcfce7"/>')
        p.append(f'<text x="{mx + 14}" y="{my + 62}" font-size="11.5" fill="#334155">{_esc(m_desc)}</text>')

    # ================= TIER 4: ML Wait-Time Regression Tier (x=752..1268, w=516, y=636..926) =================
    tier_box(752, 636, 516, 290, "#faf5ff", "#a855f7",
             "Tier 4: ML Wait-Time Regression Tier", "(100% Local Scikit-Learn — Zero Cloud LLM / API Calls)", "#581c87")
    p.append('<rect x="770" y="696" width="480" height="28" rx="6" fill="#6b21a8"/>')
    p.append('<text x="1010" y="715" text-anchor="middle" font-size="13" font-weight="700" fill="#ffffff">Per-Queue Regression &amp; Owner-Triggered Retraining Engine</text>')

    t4_cards = [
        ("Per-Queue Models", "model_{queue_id}.joblib", "Ridge, RF & GBM", "6-D Features + EWMA"),
        ("Cached Predictor", "mtime ModelCache (< 5 ms)", "Cold-Start Formula (< 30)", "0.0m Empty / >=0.5m Clamp"),
        ("Owner Retraining", "30-Day Logs, |z| <= 3.0", "80/20 MAE & RMSE Eval", "Atomic Swap on Strict Gain"),
    ]
    for idx, (c_title, l1, l2, l3) in enumerate(t4_cards):
        cx = 770 + idx * 163
        p.append(f'<rect x="{cx}" y="738" width="154" height="170" rx="8" fill="#ffffff" stroke="#d8b4fe" stroke-width="1.5"/>')
        p.append(f'<text x="{cx + 77}" y="764" text-anchor="middle" font-size="12.5" font-weight="800" fill="#6b21a8">{_esc(c_title)}</text>')
        p.append(f'<line x1="{cx + 10}" y1="774" x2="{cx + 144}" y2="774" stroke="#f3e8ff"/>')
        p.append(f'<text x="{cx + 77}" y="803" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1e293b">{_esc(l1)}</text>')
        p.append(f'<text x="{cx + 77}" y="838" text-anchor="middle" font-size="10.5" fill="#475569">{_esc(l2)}</text>')
        p.append(f'<text x="{cx + 77}" y="873" text-anchor="middle" font-size="10.5" fill="#475569">{_esc(l3)}</text>')

    # ================= TIER 5: Data Persistence Tier (x=1326..1582, w=256) =================
    tier_box(1326, 104, 256, 822, "#fff7ed", "#f97316",
             "Tier 5: Persistence", "PostgreSQL 18 + PostGIS 3.6", "#7c2d12")
    p.append('<rect x="1340" y="164" width="228" height="28" rx="6" fill="#c2410c"/>')
    p.append('<text x="1454" y="183" text-anchor="middle" font-size="12.5" font-weight="700" fill="#ffffff">15 ACID Tables + GIST Index</text>')

    t5_items = [
        ("Geospatial Venues & Sectors", "businesses, sectors", "GEOGRAPHY(4326) + ST_DWithin"),
        ("Live Queues & Counters", "queues, counters", "FOR UPDATE SKIP LOCKED"),
        ("Tickets & Appointments", "queue_tickets, appointments", "Priority Pass & Slot Locks"),
        ("Single-Use QR & Audit", "qr_checkin_passes", "qr_verification_audit (401 log)"),
        ("Users, Staff & Loyalty", "users, staff, profiles", "rewards, reward_redemptions"),
        ("Logs & Model Registry", "service_logs_and_feedback", "per_queue_regression_models"),
    ]
    for idx, (s_title, s_tbl, s_note) in enumerate(t5_items):
        sy = 208 + idx * 119
        p.append(f'<rect x="1340" y="{sy}" width="228" height="104" rx="8" fill="#ffffff" stroke="#fdba74" stroke-width="1.5"/>')
        p.append(f'<text x="1454" y="{sy + 26}" text-anchor="middle" font-size="12.5" font-weight="800" fill="#9a3412">{_esc(s_title)}</text>')
        p.append(f'<line x1="1352" y1="{sy + 35}" x2="1556" y2="{sy + 35}" stroke="#ffedd5"/>')
        p.append(f'<text x="1454" y="{sy + 58}" text-anchor="middle" font-size="10.5" font-family="{MONO}" fill="#1e293b">{_esc(s_tbl)}</text>')
        p.append(f'<text x="1454" y="{sy + 82}" text-anchor="middle" font-size="10.5" fill="#475569">{_esc(s_note)}</text>')

    # ================= Connecting Arrows =================
    p.append('<line x1="362" y1="360" x2="418" y2="360" stroke="#334155" stroke-width="2.2" marker-end="url(#arr)"/>')
    p.append('<text x="390" y="346" text-anchor="middle" font-size="10.8" font-weight="700" fill="#1e293b">HTTPS</text>')
    p.append('<text x="390" y="378" text-anchor="middle" font-size="10.8" font-weight="700" fill="#1e293b">REST</text>')

    p.append('<line x1="418" y1="530" x2="362" y2="530" stroke="#0f766e" stroke-width="2.2" stroke-dasharray="6 4" marker-end="url(#arr-dash)"/>')
    p.append('<text x="390" y="516" text-anchor="middle" font-size="10.8" font-weight="700" fill="#0f766e">WS / SSE</text>')
    p.append('<text x="390" y="548" text-anchor="middle" font-size="10.8" font-weight="700" fill="#0f766e">Push</text>')

    p.append('<line x1="694" y1="360" x2="750" y2="360" stroke="#334155" stroke-width="2.2" marker-end="url(#arr)"/>')
    p.append('<text x="722" y="348" text-anchor="middle" font-size="10.8" font-weight="700" fill="#1e293b">Dispatch</text>')

    p.append('<line x1="750" y1="510" x2="694" y2="510" stroke="#0f766e" stroke-width="2.2" stroke-dasharray="6 4" marker-end="url(#arr-dash)"/>')
    p.append('<text x="722" y="498" text-anchor="middle" font-size="10.8" font-weight="700" fill="#0f766e">Events</text>')

    p.append('<line x1="925" y1="612" x2="925" y2="634" stroke="#334155" stroke-width="2.2" marker-end="url(#arr)"/>')
    p.append('<line x1="1095" y1="634" x2="1095" y2="612" stroke="#334155" stroke-width="2.2" marker-end="url(#arr)"/>')

    p.append('<line x1="1270" y1="330" x2="1324" y2="330" stroke="#334155" stroke-width="2.2" marker-end="url(#arr)"/>')
    p.append('<line x1="1324" y1="380" x2="1270" y2="380" stroke="#0f766e" stroke-width="2.2" stroke-dasharray="6 4" marker-end="url(#arr-dash)"/>')
    p.append('<text x="1297" y="318" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1e293b">SQL</text>')
    p.append('<text x="1297" y="398" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f766e">Rows</text>')

    p.append('<line x1="1270" y1="780" x2="1324" y2="780" stroke="#0f766e" stroke-width="2.2" stroke-dasharray="6 4" marker-end="url(#arr-dash)"/>')
    p.append('<line x1="1324" y1="810" x2="1270" y2="810" stroke="#334155" stroke-width="2.2" marker-end="url(#arr)"/>')
    p.append('<text x="1297" y="768" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f766e">Logs</text>')

    # ================= Legend Bar =================
    p.append(f'<rect x="20" y="946" width="{W - 40}" height="54" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>')
    p.append('<text x="42" y="978" font-size="13.5" font-weight="800" fill="#0f172a">Legend:</text>')
    legend_items = [
        (118, "#eff6ff", "#3b82f6", "Client / Frontend"),
        (300, "#f0fdfa", "#14b8a6", "API Gateway & WS/SSE"),
        (510, "#f0fdf4", "#22c55e", "8 Backend Modules"),
        (710, "#faf5ff", "#a855f7", "Local ML Engine"),
        (900, "#fff7ed", "#f97316", "PostgreSQL + PostGIS"),
    ]
    for lx, lf, ls, ll in legend_items:
        p.append(f'<rect x="{lx}" y="962" width="24" height="22" rx="4" fill="{lf}" stroke="{ls}" stroke-width="1.8"/>')
        p.append(f'<text x="{lx + 32}" y="978" font-size="12.5" font-weight="600" fill="#334155">{_esc(ll)}</text>')
    p.append('<line x1="1120" y1="973" x2="1160" y2="973" stroke="#334155" stroke-width="2.2" marker-end="url(#arr)"/>')
    p.append('<text x="1170" y="978" font-size="12.5" font-weight="600" fill="#334155">Request / Command</text>')
    p.append('<line x1="1335" y1="973" x2="1375" y2="973" stroke="#0f766e" stroke-width="2.2" stroke-dasharray="6 4" marker-end="url(#arr-dash)"/>')
    p.append('<text x="1385" y="978" font-size="12.5" font-weight="600" fill="#334155">Live Push / Query Result</text>')

    p.append("</svg>")
    return "\n".join(p), W, H


def build_fig2_svg() -> tuple[str, int, int]:
    W, H = 1600, 920
    FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    MONO = "'SF Mono', Menlo, Consolas, monospace"

    p: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" style="font-family:{FONT};">',
        '<defs>',
        '  <filter id="sh" x="-2%" y="-2%" width="104%" height="106%">',
        '    <feDropShadow dx="0" dy="1.5" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.08"/>',
        '  </filter>',
        '  <marker id="uarr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
        '    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#475569"/>',
        '  </marker>',
        '</defs>',
        f'<rect x="0" y="0" width="{W}" height="{H}" fill="#ffffff"/>',
        f'<rect x="16" y="10" width="{W - 32}" height="50" rx="10" fill="#0f172a"/>',
        f'<text x="{W / 2}" y="33" text-anchor="middle" font-size="19" font-weight="800" fill="#ffffff">NexQ Low-Level UML Class &amp; Database Persistence Diagram (15 Entities)</text>',
        f'<text x="{W / 2}" y="52" text-anchor="middle" font-size="12" font-weight="600" fill="#93c5fd">Core Domain Entities, Dynamic Sectors, Cryptographic Audit, Reward Redemptions &amp; PostGIS Persistence</text>',
    ]

    boxes: dict[str, tuple[int, int, int, int]] = {}

    def uml_class(
        cid: str,
        x: int,
        y: int,
        w: int,
        header_bg: str,
        border: str,
        title: str,
        attrs: list[str],
        methods: list[str],
    ) -> int:
        hdr_h = 28
        lh = 15
        attr_h = max(len(attrs), 1) * lh + 8
        meth_h = max(len(methods), 1) * lh + 8 if methods else 0
        total_h = hdr_h + attr_h + meth_h
        boxes[cid] = (x, y, w, total_h)

        p.append(f'<rect x="{x}" y="{y}" width="{w}" height="{total_h}" rx="7" fill="#ffffff" stroke="{border}" stroke-width="1.6" filter="url(#sh)"/>')
        p.append(f'<path d="M {x} {y+7} Q {x} {y} {x+7} {y} L {x+w-7} {y} Q {x+w} {y} {x+w} {y+7} L {x+w} {y+hdr_h} L {x} {y+hdr_h} Z" fill="{header_bg}"/>')
        p.append(f'<text x="{x + w / 2}" y="{y + 19}" text-anchor="middle" font-size="12" font-weight="800" fill="#0f172a">{_esc(title)}</text>')

        p.append(f'<line x1="{x}" y1="{y+hdr_h}" x2="{x+w}" y2="{y+hdr_h}" stroke="{border}" stroke-width="1.1"/>')
        for idx, a in enumerate(attrs):
            ay = y + hdr_h + 14 + idx * lh
            p.append(f'<text x="{x + 8}" y="{ay}" font-size="9.8" font-family="{MONO}" fill="#1e293b">{_esc(a)}</text>')

        if methods:
            sep_y = y + hdr_h + attr_h
            p.append(f'<line x1="{x}" y1="{sep_y}" x2="{x+w}" y2="{sep_y}" stroke="{border}" stroke-width="1.1"/>')
            for idx, m in enumerate(methods):
                my = sep_y + 14 + idx * lh
                p.append(f'<text x="{x + 8}" y="{my}" font-size="9.8" font-family="{MONO}" fill="#334155">{_esc(m)}</text>')
        return y + total_h

    # Column 1 (x=18, w=242)
    uml_class(
        "Sector", 18, 74, 242, "#f3e8ff", "#9333ea", "Sector (sectors)",
        ["-sector_code : VARCHAR(64) PK", "-display_name : String", "-default_service_mins : Float", "-is_custom : Bool"],
        ["+listSectors() / +createSector()"],
    )
    uml_class(
        "Business", 18, 258, 242, "#f3e8ff", "#9333ea", "Business (businesses)",
        ["-business_id : UUID PK", "-owner_id : UUID FK", "-name : String", "-category : String FK->Sector", "-location : GEOGRAPHY(4326)", "-is_open : Bool", "-reputation_score : Float", "-total_ratings : Int"],
        ["+discoverNearby(lat, lng, r)"],
    )
    uml_class(
        "User", 18, 524, 242, "#dbeafe", "#2563eb", "User (users)",
        ["-user_id : UUID PK", "-name, email, phone : String", "-password_hash : Argon2id", "-role : Enum[CUST,OWNER,STAFF]", "-language : Enum[EN, HI, TE]"],
        ["+register() / +login() : JWT", "+switchLanguage(lang)"],
    )

    # Column 2 (x=316, w=264)
    uml_class(
        "Queue", 316, 74, 264, "#fef3c7", "#d97706", "Queue (queues)",
        ["-queue_id : UUID PK", "-queue_number : Int", "-service_type : String", "-default_service_mins : Float", "-rolling_avg_service_mins : Float", "-is_gatekeeper_paused : Bool", "-waiting_count : Int", "-morning / afternoon_cap : Int"],
        ["+joinQueue() / +toggleGatekeeper()"],
    )
    uml_class(
        "ServiceLog", 316, 304, 264, "#ffe4e6", "#e11d48", "ServiceLogAndFeedback",
        ["-log_id : UUID PK", "-actual_wait_mins : Float", "-actual_service_mins : Float", "-people_ahead, counters : Int", "-hour_of_day, day_of_week : Int", "-rolling_avg_service_mins : Float", "-star_rating : Int[1..5]"],
        ["+submitFeedback(rating, note)"],
    )
    uml_class(
        "CustomerProfile", 316, 524, 264, "#dbeafe", "#2563eb", "CustomerProfile",
        ["-customer_id : UUID PK", "-user_id : UUID FK", "-loyalty_points : Int", "-on_time_streak : Int", "-badges : JSONB (5 Milestones)"],
        ["+evaluateBadges(pts, streak)"],
    )
    uml_class(
        "Appointment", 316, 720, 264, "#ccfbf1", "#0d9488", "Appointment (appointments)",
        ["-appointment_id : UUID PK", "-slot_date : Date", "-slot_period : Enum[AM, PM]", "-is_priority_pass : Bool", "-status : Enum[BOOK,CHK,CANC]"],
        ["+bookSlot() / +cancelSlot()"],
    )

    # Column 3 (x=646, w=266)
    uml_class(
        "QueueTicket", 646, 138, 266, "#fef3c7", "#d97706", "QueueTicket (queue_tickets)",
        ["-ticket_id : String (NQ-q-seq)", "-position_in_line : Int", "-est_wait_mins : Float", "-is_priority_pass : Bool", "-arrived_verified : Bool", "-status : Enum[WAIT,CALL,DONE,NS,CANC]", "-joined_at, called_at : Timestamp"],
        ["+recalculatePositions()", "+leaveTicket()"],
    )
    uml_class(
        "Rewards", 646, 444, 236, "#dcfce7", "#16a34a", "Rewards (rewards)",
        ["-reward_id : UUID PK", "-name : String", "-points_required : Int", "-type : Enum[DISC,VOUCH,PERK]", "-is_active : Bool"],
        ["+redeemReward(cust_id)"],
    )
    uml_class(
        "QRCheckInPass", 646, 666, 266, "#ccfbf1", "#0d9488", "QRCheckInPass",
        ["-pass_id : UUID PK", "-qr_token : NEXQ.subj.q.exp.n.sig", "-nonce : String", "-expires_at : Timestamp", "-is_used : Bool"],
        ["+signQRToken(P)", "+verifyQRCheckIn() : Atomic"],
    )

    # Column 4 (x=974, w=274)
    uml_class(
        "MLModel", 974, 74, 274, "#e0e7ff", "#4f46e5", "PerQueueRegressionModel",
        ["-model_id : UUID PK", "-queue_id : UUID FK", "-model_file : String (.joblib)", "-algorithm : String", "-mae, rmse : Float", "-sample_count : Int", "-last_trained_date : Date"],
        ["+predictWaitMins(x) : Float", "+retrainQueueModel(logs)"],
    )
    uml_class(
        "Counter", 974, 286, 274, "#f3e8ff", "#9333ea", "Counter (counters)",
        ["-counter_id : Int PK", "-counter_number : Int", "-status : Enum[ACTIVE,IDLE,CLOSED]", "-current_ticket_id : String"],
        ["+callNext() (SKIP LOCKED)", "+complete() / +markNoShow()"],
    )
    uml_class(
        "RewardRedemption", 974, 444, 274, "#dcfce7", "#16a34a", "RewardRedemption",
        ["-redemption_id : UUID PK", "-customer_id : UUID FK", "-reward_id : UUID FK", "-voucher_code : NQ-VOUCH-...", "-points_spent : Int", "-redeemed_at : Timestamp"],
        [],
    )
    uml_class(
        "QRAudit", 974, 666, 274, "#fee2e2", "#dc2626", "QRVerificationAudit",
        ["-audit_id : UUID PK", "-qr_token : Text", "-outcome : Enum[VERIF,REPLAY,EXP,SIG]", "-reason : Text", "-scanned_by_staff_id : UUID"],
        ["+recordAudit(outcome)"],
    )

    # Column 5 (x=1312, w=270)
    uml_class(
        "Database", 1312, 94, 270, "#fff7ed", "#ea580c", "<<Database>> PostgreSQL 18 + PostGIS",
        ["-tables : 15 Domain & Audit Tables", "-spatial : GEOGRAPHY(Point,4326)", "-index : GIST(location) + ST_DWithin", "-locking : FOR UPDATE SKIP LOCKED", "-cache : ModelCache (.joblib mtime)"],
        [],
    )
    uml_class(
        "Staff", 1312, 332, 270, "#f3e8ff", "#9333ea", "Staff (staff)",
        ["-staff_id : UUID PK", "-user_id : UUID FK", "-business_id : UUID FK", "-role : Enum[CASHIER,MGR,SUPP]"],
        ["+updateStatus() / +getWorkspace()"],
    )

    def box_edge(cid: str, side: str) -> tuple[float, float]:
        x, y, w, h = boxes[cid]
        if side == "top":
            return x + w / 2, float(y)
        if side == "bottom":
            return x + w / 2, float(y + h)
        if side == "left":
            return float(x), y + h / 2
        if side == "right":
            return float(x + w), y + h / 2
        raise ValueError(side)

    def link_pts(
        pts: list[tuple[float, float]],
        label: str = "",
        label_pt: tuple[float, float] | None = None,
        m1: str = "",
        m2: str = "",
        m1_pos: tuple[float, float, str] | None = None,
        m2_pos: tuple[float, float, str] | None = None,
        dashed: bool = False,
    ) -> None:
        dash_attr = ' stroke-dasharray="5 4"' if dashed else ""
        path_d = "M " + " L ".join(f"{px:.1f} {py:.1f}" for px, py in pts)
        p.append(f'<path d="{path_d}" fill="none" stroke="#475569" stroke-width="1.5"{dash_attr} marker-end="url(#uarr)"/>')
        if label:
            lx, ly = label_pt if label_pt else ((pts[0][0] + pts[-1][0]) / 2, (pts[0][1] + pts[-1][1]) / 2)
            bw = len(label) * 5.8 + 8
            p.append(f'<rect x="{lx - bw/2:.1f}" y="{ly - 8:.1f}" width="{bw:.1f}" height="13" rx="3" fill="#ffffff" opacity="0.94"/>')
            p.append(f'<text x="{lx:.1f}" y="{ly + 2:.1f}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#334155">{_esc(label)}</text>')
        if m1:
            if m1_pos:
                mx, my, anchor = m1_pos
            else:
                x1, y1 = pts[0]
                x_next, y_next = pts[1]
                anchor = "start" if x_next >= x1 else "end"
                mx = x1 + (6 if x_next >= x1 else -6)
                my = y1 + (-6 if y_next <= y1 else 12)
            p.append(f'<text x="{mx:.1f}" y="{my:.1f}" text-anchor="{anchor}" font-size="9.2" font-weight="700" fill="#64748b">{_esc(m1)}</text>')
        if m2:
            if m2_pos:
                mx, my, anchor = m2_pos
            else:
                x2, y2 = pts[-1]
                x_prev, y_prev = pts[-2]
                anchor = "end" if x2 >= x_prev else "start"
                mx = x2 + (-9 if x2 >= x_prev else 9)
                my = y2 + (-6 if y2 >= y_prev else 12)
            p.append(f'<text x="{mx:.1f}" y="{my:.1f}" text-anchor="{anchor}" font-size="9" font-weight="700" fill="#64748b">{_esc(m2)}</text>')

    # 1. Sector -> Business
    s_b = box_edge("Sector", "bottom")
    b_t = box_edge("Business", "top")
    link_pts([s_b, b_t], "categorizes", (s_b[0], (s_b[1] + b_t[1]) / 2), "1", "0..*")

    # 2. Business -> Queue
    b_r = (boxes["Business"][0] + boxes["Business"][2], boxes["Business"][1] + 40)
    q_l = (boxes["Queue"][0], boxes["Queue"][1] + 75)
    link_pts([b_r, (288, b_r[1]), (288, q_l[1]), q_l], "has", (288, (b_r[1] + q_l[1]) / 2), "1", "0..*")

    # 3. Business -> ServiceLog
    b_r2 = (boxes["Business"][0] + boxes["Business"][2], boxes["Business"][1] + 120)
    sl_l = (boxes["ServiceLog"][0], boxes["ServiceLog"][1] + 74)
    link_pts(
        [b_r2, sl_l], "receives", (288, 391),
        "1", "0..*",
        m1_pos=(265, 372, "start"),
        m2_pos=(307, 372, "end"),
    )

    # 4. Queue -> QueueTicket
    q_r = (boxes["Queue"][0] + boxes["Queue"][2], boxes["Queue"][1] + 100)
    qt_l = (boxes["QueueTicket"][0], boxes["QueueTicket"][1] + 36)
    link_pts(
        [q_r, qt_l], "contains", (613, 187),
        "1", "0..*",
        m1_pos=(585, 168, "start"),
        m2_pos=(637, 168, "end"),
    )

    # 5. Queue -> MLModel
    q_r_top = (boxes["Queue"][0] + boxes["Queue"][2], boxes["Queue"][1] + 30)
    ml_l_top = (boxes["MLModel"][0], boxes["MLModel"][1] + 30)
    link_pts([q_r_top, ml_l_top], "uses", ((q_r_top[0] + ml_l_top[0]) / 2, q_r_top[1]), "1", "1")

    # 6. QueueTicket -> MLModel (dashed)
    qt_r_top = (boxes["QueueTicket"][0] + boxes["QueueTicket"][2], boxes["QueueTicket"][1] + 40)
    ml_l_bot = (boxes["MLModel"][0], boxes["MLModel"][1] + 104)
    link_pts(
        [qt_r_top, ml_l_bot], "wait est", (943, 191),
        "0..*", "1",
        m1_pos=(917, 172, "start"),
        m2_pos=(965, 172, "end"),
        dashed=True,
    )

    # 7. QueueTicket -> Counter
    qt_r_bot = (boxes["QueueTicket"][0] + boxes["QueueTicket"][2], boxes["QueueTicket"][1] + 135)
    c_l = (boxes["Counter"][0], boxes["Counter"][1] + 62)
    link_pts(
        [qt_r_bot, (943, qt_r_bot[1]), (943, c_l[1]), c_l], "served by", (943, 310),
        "0..*", "1",
        m1_pos=(917, 267, "start"),
        m2_pos=(965, 342, "end"),
    )

    # 8. Staff -> Counter
    st_l = (boxes["Staff"][0], boxes["Staff"][1] + 46)
    c_r = (boxes["Counter"][0] + boxes["Counter"][2], boxes["Counter"][1] + 92)
    link_pts(
        [st_l, c_r], "operates", (1280, 391),
        "1", "0..*",
        m1_pos=(1307, 372, "end"),
        m2_pos=(1258, 372, "start"),
    )

    # 9. User -> CustomerProfile
    u_r = box_edge("User", "right")
    cp_l = (boxes["CustomerProfile"][0], boxes["CustomerProfile"][1] + 72)
    link_pts(
        [u_r, cp_l], "has", (288, 609),
        "1", "1",
        m1_pos=(265, 590, "start"),
        m2_pos=(307, 590, "end"),
    )

    # 10. CustomerProfile -> Rewards
    cp_r = (boxes["CustomerProfile"][0] + boxes["CustomerProfile"][2], boxes["CustomerProfile"][1] + 36)
    rw_l = (boxes["Rewards"][0], boxes["Rewards"][1] + 72)
    link_pts(
        [cp_r, (613, cp_r[1]), (613, rw_l[1]), rw_l], "earns", (613, 538),
        "1", "0..*",
        m1_pos=(585, 554, "start"),
        m2_pos=(637, 510, "end"),
    )

    # 11. Rewards -> RewardRedemption
    rw_r = box_edge("Rewards", "right")
    rr_l = (boxes["RewardRedemption"][0], boxes["RewardRedemption"][1] + 74)
    link_pts(
        [rw_r, rr_l], "tracks", (942, 531),
        "1", "0..*",
        m1_pos=(888, 506, "start"),
        m2_pos=(965, 512, "end"),
    )

    # 12. CustomerProfile -> Appointment
    cp_b = box_edge("CustomerProfile", "bottom")
    ap_t = box_edge("Appointment", "top")
    link_pts([cp_b, ap_t], "books", (cp_b[0], (cp_b[1] + ap_t[1]) / 2), "1", "0..*")

    # 13. Appointment -> QRCheckInPass
    ap_r = box_edge("Appointment", "right")
    qr_l_bot = (boxes["QRCheckInPass"][0], boxes["QRCheckInPass"][1] + 92)
    link_pts(
        [ap_r, qr_l_bot], "generates", (613, 800),
        "1", "0..1",
        m1_pos=(586, 783, "start"),
        m2_pos=(637, 752, "end"),
    )

    # 14. QueueTicket -> QRCheckInPass (straight dashed line cleanly clearing Rewards right edge at x=906)
    qt_b_right = (906, boxes["QueueTicket"][1] + boxes["QueueTicket"][3])
    qr_t_right = (906, boxes["QRCheckInPass"][1])
    link_pts(
        [qt_b_right, qr_t_right], "pass", (906, 384),
        "1", "0..1",
        m1_pos=(912, 330, "start"),
        m2_pos=(912, 658, "start"),
        dashed=True,
    )

    # 15. QRCheckInPass -> QRAudit
    qr_r = box_edge("QRCheckInPass", "right")
    qa_l = (boxes["QRAudit"][0], boxes["QRAudit"][1] + 72)
    link_pts(
        [qr_r, qa_l], "audits", (943, 751),
        "1", "0..*",
        m1_pos=(917, 732, "start"),
        m2_pos=(965, 732, "end"),
    )

    # 16. MLModel & Counter -> Database
    ml_r = (boxes["MLModel"][0] + boxes["MLModel"][2], boxes["MLModel"][1] + 78)
    db_l1 = (boxes["Database"][0], boxes["Database"][1] + 54)
    link_pts([ml_r, db_l1], "stores", ((ml_r[0] + db_l1[0]) / 2, db_l1[1]), "", "", dashed=True)

    c_r2 = (boxes["Counter"][0] + boxes["Counter"][2], boxes["Counter"][1] + 30)
    db_l2 = (boxes["Database"][0], boxes["Database"][1] + 106)
    link_pts([c_r2, db_l2], "persists", ((c_r2[0] + db_l2[0]) / 2, (c_r2[1] + db_l2[1]) / 2), "", "", dashed=True)

    p.append("</svg>")
    return "\n".join(p), W, H


def render_svg_to_png(svg_path: Path, png_path: Path, width: int, height: int) -> None:
    if not CHROME_BIN.exists():
        raise FileNotFoundError(f"Chrome not found at {CHROME_BIN}")

    html_doc = f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  @page {{
    size: {width}px {height}px;
    margin: 0;
  }}
  html, body {{
    margin: 0;
    padding: 0;
    width: {width}px;
    height: {height}px;
    overflow: hidden;
    background: #ffffff;
  }}
  svg {{ display: block; width: {width}px; height: {height}px; }}
</style>
</head>
<body>
{svg_path.read_text(encoding="utf-8")}
</body>
</html>"""

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        html_file = tmp_path / "diagram.html"
        pdf_file = tmp_path / "diagram.pdf"
        profile_dir = tmp_path / "chrome_profile"
        profile_dir.mkdir(exist_ok=True)
        html_file.write_text(html_doc, encoding="utf-8")

        cmd = [
            str(CHROME_BIN),
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--no-pdf-header-footer",
            f"--user-data-dir={profile_dir}",
            f"--print-to-pdf={pdf_file}",
            html_file.as_uri(),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not pdf_file.exists():
            raise RuntimeError(f"Chrome PDF render failed for {svg_path.name}: {res.stderr}")

        sips_cmd = [
            "sips",
            "-s",
            "format",
            "png",
            "--resampleWidth",
            str(width * 2),
            str(pdf_file),
            "--out",
            str(png_path),
        ]
        sres = subprocess.run(sips_cmd, capture_output=True, text=True)
        if sres.returncode != 0 or not png_path.exists():
            raise RuntimeError(f"sips PNG conversion failed for {svg_path.name}: {sres.stderr}")


def main() -> None:
    DIAGRAMS_DIR.mkdir(parents=True, exist_ok=True)

    for name, builder in [
        ("fig1_system_architecture", build_fig1_svg),
        ("fig2_uml_class_diagram", build_fig2_svg),
    ]:
        svg_text, w, h = builder()
        svg_path = DIAGRAMS_DIR / f"{name}.svg"
        png_path = DIAGRAMS_DIR / f"{name}.png"
        svg_path.write_text(svg_text, encoding="utf-8")
        render_svg_to_png(svg_path, png_path, w, h)
        print(f"Generated {svg_path.relative_to(ROOT_DIR)} & {png_path.relative_to(ROOT_DIR)} ({png_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
