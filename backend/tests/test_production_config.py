"""Production configuration guard tests (deployment readiness)."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings

SAFE = {
    "APP_ENV": "production",
    "DEBUG": False,
    "CORS_ORIGINS": [
        "https://edenbounty.org",
        "https://www.edenbounty.org",
        "https://eden-bounty-client.vercel.app",
    ],
    "DATABASE_URL": "postgresql+asyncpg://eb_app:strong-unique-secret@db.example.internal:5432/postgres",
    "PUBLIC_SITE_URL": "https://edenbounty.org",
}


def build(**overrides):
    return Settings(_env_file=None, **{**SAFE, **overrides})


def test_safe_production_settings_load():
    s = build()
    assert s.is_production
    assert s.session_cookie_secure is True
    assert "https://eden-bounty-client.vercel.app" in s.all_allowed_origins
    assert s.SESSION_COOKIE_SAMESITE.lower() == "lax"


@pytest.mark.parametrize(
    "overrides, fragment",
    [
        ({"DEBUG": True}, "DEBUG must be false"),
        ({"CORS_ORIGINS": ["*"]}, "wildcards"),
        ({"CORS_ORIGINS": ["http://edenbounty.org"]}, "https://"),
        ({"CORS_ORIGINS": ["https://localhost:3000"]}, "local addresses"),
        ({"CORS_ORIGINS": []}, "must list"),
        ({"SESSION_COOKIE_SECURE_OVERRIDE": False}, "Secure cookie"),
        ({"SESSION_COOKIE_SAMESITE": "none"}, "SAMESITE"),
        ({"DATABASE_URL": None}, "development defaults"),
        ({"DATABASE_URL": "postgresql://u:CHANGE_ME_LOCAL_DEVELOPMENT_PASSWORD@h/db"}, "placeholder"),
        ({"WORKERS": 2}, "WORKERS must be 1"),
        ({"PUBLIC_SITE_URL": "http://localhost:3000"}, "PUBLIC_SITE_URL"),
        ({"PUBLIC_SITE_URL": "http://edenbounty.org"}, "PUBLIC_SITE_URL"),
        ({"DOCUMENT_SCAN_MODE": "maybe"}, "DOCUMENT_SCAN_MODE"),
    ],
)
def test_unsafe_production_settings_rejected(overrides, fragment):
    with pytest.raises(ValidationError) as exc:
        build(**overrides)
    assert fragment in str(exc.value)


def test_development_is_not_restricted():
    s = Settings(_env_file=None, APP_ENV="development", DEBUG=True, CORS_ORIGINS=["http://localhost:3001"])
    assert not s.is_production
    assert s.session_cookie_secure is False


def test_prod_alias_enables_secure_cookie():
    assert build(APP_ENV="prod").session_cookie_secure is True


def test_default_cors_origins_include_official_and_vercel_domains():
    s = Settings(_env_file=None, APP_ENV="development")
    assert "https://www.edenbounty.org" in s.all_allowed_origins
    assert "https://edenbounty.org" in s.all_allowed_origins
    assert "https://eden-bounty-client.vercel.app" in s.all_allowed_origins


def build_without_cors(**overrides):
    base = {k: v for k, v in SAFE.items() if k != "CORS_ORIGINS"}
    return Settings(_env_file=None, **{**base, **overrides})


def test_cors_origins_env_accepts_json_and_comma_separated_strings(monkeypatch):
    monkeypatch.setenv(
        "CORS_ORIGINS",
        '["https://www.edenbounty.org/","https://edenbounty.org","https://eden-bounty-client.vercel.app"]',
    )
    s_json = build_without_cors()
    assert s_json.all_allowed_origins == [
        "https://www.edenbounty.org",
        "https://edenbounty.org",
        "https://eden-bounty-client.vercel.app",
    ]

    monkeypatch.setenv(
        "CORS_ORIGINS",
        "https://www.edenbounty.org, https://edenbounty.org/, https://eden-bounty-client.vercel.app",
    )
    s_csv = build_without_cors()
    assert s_csv.all_allowed_origins == [
        "https://www.edenbounty.org",
        "https://edenbounty.org",
        "https://eden-bounty-client.vercel.app",
    ]


@pytest.mark.parametrize(
    "raw_value",
    [
        "*",
        "https://*.edenbounty.org",
        '["https://www.edenbounty.org","https://*.edenbounty.org"]',
    ],
)
def test_cors_origins_env_rejects_wildcards(monkeypatch, raw_value):
    monkeypatch.setenv("CORS_ORIGINS", raw_value)
    with pytest.raises(ValidationError, match="wildcards"):
        build_without_cors()
