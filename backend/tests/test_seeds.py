from datetime import UTC, datetime

from app.seeds import daily_number, hash_string, seed_for


def test_fnv1a_matches_reference_vectors():
    # Standard FNV-1a 32-bit test vectors (also what frontend/src/game/rng.ts produces).
    assert hash_string("") == 0x811C9DC5
    assert hash_string("a") == 0xE40C292C
    assert hash_string("foobar") == 0xBF9CF968


def test_daily_number_epoch():
    assert daily_number(datetime(2026, 1, 1, 5, tzinfo=UTC)) == 1
    assert daily_number(datetime(2026, 12, 6, 23, tzinfo=UTC)) == 340


def test_daily_seed_is_shared():
    now = datetime(2026, 3, 1, tzinfo=UTC)
    a, n = seed_for("daily", now)
    b, _ = seed_for("daily", now)
    assert a == b == hash_string(f"daily:{n}")
    r1, d1 = seed_for("story", now)
    assert d1 is None and 0 < r1 < 2**32
