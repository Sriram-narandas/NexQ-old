"""Lightweight thread-safe in-memory TTL cache for hot public read endpoints."""

from __future__ import annotations

import threading
import time
from typing import Any


class TTLCache:
    def __init__(self, max_entries: int = 512) -> None:
        self._lock = threading.Lock()
        self._store: dict[str, tuple[float, Any]] = {}
        self._max_entries = max_entries

    def get(self, key: str) -> Any | None:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return None
            return value

    def set(self, key: str, value: Any, ttl_seconds: float) -> None:
        if ttl_seconds <= 0:
            return
        expires_at = time.monotonic() + ttl_seconds
        with self._lock:
            if len(self._store) >= self._max_entries:
                now = time.monotonic()
                expired = [k for k, (exp, _) in self._store.items() if now >= exp]
                for k in expired:
                    self._store.pop(k, None)
                if len(self._store) >= self._max_entries:
                    oldest_key = next(iter(self._store))
                    self._store.pop(oldest_key, None)
            self._store[key] = (expires_at, value)

    def invalidate_prefix(self, *prefixes: str) -> None:
        with self._lock:
            if not prefixes:
                self._store.clear()
                return
            to_delete = [k for k in self._store if k.startswith(prefixes)]
            for k in to_delete:
                self._store.pop(k, None)


ttl_cache = TTLCache()


def invalidate_live_queue_caches() -> None:
    """Clear short-lived public discovery, detail, TV board, and public queue caches."""
    ttl_cache.invalidate_prefix("discover:", "biz_detail:", "tv_board:", "public_queue:")


def invalidate_sector_caches() -> None:
    ttl_cache.invalidate_prefix("sectors:", "discover:")
