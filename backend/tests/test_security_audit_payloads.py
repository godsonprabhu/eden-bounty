"""Security tests for credential exclusion from persisted audit payloads."""

import uuid

import pytest

from app.services.audit import record_security_event


class FakeSession:
    def __init__(self):
        self.entries = []

    def add(self, entry):
        self.entries.append(entry)


@pytest.mark.parametrize(
    "payload",
    [
        {"password": "dummy-canary"},
        {"ACCESS_TOKEN": "dummy-canary"},
        {"refresh-token": "dummy-canary"},
        {"profile": {"nested": {"OTP": "123456"}}},
        {"events": [{"Authorization": "Bearer dummy-canary"}]},
        {"metadata": {"cookie": "dummy-canary"}},
        {"session_id": "dummy-canary"},
        {"credentials": {"client_secret": "dummy-canary"}},
    ],
)
def test_security_audit_rejects_credentials_recursively(payload):
    session = FakeSession()
    with pytest.raises(ValueError, match="must not contain credentials"):
        record_security_event(
            session,
            "TEST_SECURITY_EVENT",
            "portal_users",
            uuid.uuid4(),
            new_state=payload,
        )
    assert session.entries == []


def test_security_audit_allows_non_sensitive_nested_metadata():
    session = FakeSession()
    record_security_event(
        session,
        "PROFILE_UPDATED",
        "portal_users",
        uuid.uuid4(),
        new_state={"profile": {"display_name": "Test User", "company": "Example Ltd"}},
    )
    assert len(session.entries) == 1
