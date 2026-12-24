import datetime
import hashlib
import json
from pathlib import Path
from types import SimpleNamespace
import pytest
from gltest.direct import VMContext, deploy_contract

ROOT = Path(__file__).resolve().parents[1]
PUBLISHER, CLAIMANT, OUTSIDER = ["0x" + c * 40 for c in "123"]
NOW = 1796256000

V1_TEXT = (ROOT / "docs/examples/v1_spec.md").read_text(encoding="utf-8")
V2_TEXT = (ROOT / "docs/examples/v2_spec.md").read_text(encoding="utf-8")
CTR_TEXT = (ROOT / "docs/examples/v2_migration_note.md").read_text(encoding="utf-8")

V1_URL = "https://klopp78.github.io/apibreak-desk-genlayer/examples/v1_spec.md"
V2_URL = "https://klopp78.github.io/apibreak-desk-genlayer/examples/v2_spec.md"
CTR_URL = "https://klopp78.github.io/apibreak-desk-genlayer/examples/v2_migration_note.md"


def sha(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def warp(vm, stamp):
    import genlayer as gl
    date = datetime.datetime.fromtimestamp(stamp, datetime.timezone.utc).isoformat()
    vm.warp(date)
    gl.message.datetime = date


@pytest.fixture
def env():
    vm = VMContext()
    with vm.activate():
        c = deploy_contract(ROOT / "contracts/apibreak_desk.py", vm)
        from genlayer import Address
        vm.sender = Address(PUBLISHER)
        warp(vm, NOW)
        yield vm, c


def mock_web(monkeypatch, mapping):
    import genlayer as gl

    def fake_get(url):
        if url not in mapping:
            raise RuntimeError("not_found")
        status, body = mapping[url]
        return SimpleNamespace(status=status, body=body.encode("utf-8"))

    monkeypatch.setattr(gl.nondet.web, "get", fake_get)


def setup_claim(vm, c):
    from genlayer import Address
    vm.sender = Address(PUBLISHER)
    pid = c.register_policy(
        "ExampleExchangeAPI",
        V1_URL,
        sha(V1_TEXT),
        "Minor releases must not add required request fields without migration notes.",
        3600,
    )
    vm.sender = Address(CLAIMANT)
    warp(vm, NOW + 10)
    cid = c.file_break_claim(
        pid,
        "POST /v1/orders",
        V2_URL,
        sha(V2_TEXT),
        "v1.2 adds required client_nonce field on POST /v1/orders.",
    )
    return pid, cid


def test_full_lifecycle_assess_appeal_reassess_finalize(env, monkeypatch):
    vm, c = env
    from genlayer import Address
    import genlayer as gl

    assert c.get_version() == "apibreak.v1"
    pid, cid = setup_claim(vm, c)

    mock_web(monkeypatch, {
        V1_URL: (200, V1_TEXT),
        V2_URL: (200, V2_TEXT),
        CTR_URL: (200, CTR_TEXT),
    })

    responses = iter([
        json.dumps({
            "classification": "breaking_undocumented",
            "affected_surface": "POST /v1/orders",
            "evidence_quote": "client_nonce is now required; requests without it return HTTP 400",
            "reason": "New required field breaks v1.0 callers without migration note.",
        }),
        json.dumps({
            "classification": "breaking_documented",
            "affected_surface": "POST /v1/orders",
            "evidence_quote": "POST /v1/orders now requires client_nonce (UUIDv4) for idempotency protection.",
            "reason": "Breaking change is explicitly documented in pinned migration notes.",
        }),
    ])
    monkeypatch.setattr(gl.nondet, "exec_prompt", lambda *a, **kw: next(responses))

    aid1 = c.assess_claim(cid)
    a1 = json.loads(c.get_assessment(aid1))
    assert a1["result"]["classification"] == "breaking_undocumented"
    assert a1["result"]["baseline_sha256"] == sha(V1_TEXT)
    assert a1["result"]["release_sha256"] == sha(V2_TEXT)

    # Cannot finalize while challenge window is open
    with pytest.raises(Exception, match="challenge_window_open"):
        c.finalize_claim(cid)

    # Outsider cannot appeal
    vm.sender = Address(OUTSIDER)
    with pytest.raises(Exception, match="unauthorized_party"):
        c.appeal_claim(cid, CTR_URL, sha(CTR_TEXT), "Outsider attempt")

    # Publisher appeals within window
    vm.sender = Address(PUBLISHER)
    warp(vm, NOW + 100)
    rid = c.appeal_claim(cid, CTR_URL, sha(CTR_TEXT), "Migration notes document client_nonce.")
    assert rid.startswith("abr_")

    # Re-assess with counter-evidence
    aid2 = c.assess_claim(cid)
    a2 = json.loads(c.get_assessment(aid2))
    assert a2["result"]["classification"] == "breaking_documented"
    assert a2["result"]["counter_sha256"] == sha(CTR_TEXT)

    # Permissionless finalize after reassessment
    vm.sender = Address(OUTSIDER)
    vid = c.finalize_claim(cid)
    verdict = json.loads(c.get_verdict(vid))
    assert verdict["classification"] == "breaking_documented"
    assert verdict["final_assessment_id"] == aid2

    claim = json.loads(c.get_claim(cid))
    assert claim["status"] == "finalized"
    assert len(claim["assessment_ids"]) == 2
    assert json.loads(c.list_verdicts(0, 10))["total"] == 1


def test_url_and_hash_validation(env):
    vm, c = env
    for bad_url in [
        "http://example.com/spec.md",
        "https://user:pass@example.com/spec.md",
        "https://localhost/spec.md",
        "https://127.0.0.1/spec.md",
        "https://192.168.1.10/spec.md",
        "https://example.com:8443/spec.md",
        "https://intranet/spec.md",
    ]:
        with pytest.raises(Exception):
            c.register_policy("Bad", bad_url, sha(V1_TEXT), "Rule", 3600)

    with pytest.raises(Exception, match="invalid_sha256"):
        c.register_policy("BadHash", V1_URL, "not_a_hash", "Rule", 3600)


def test_hash_mismatch_yields_inconclusive(env, monkeypatch):
    vm, c = env
    import genlayer as gl
    _, cid = setup_claim(vm, c)
    mock_web(monkeypatch, {
        V1_URL: (200, V1_TEXT),
        V2_URL: (200, "tampered release body"),
    })
    monkeypatch.setattr(gl.nondet, "exec_prompt", lambda *a, **kw: (_ for _ in ()).throw(AssertionError("should not call LLM")))
    aid = c.assess_claim(cid)
    a = json.loads(c.get_assessment(aid))
    assert a["result"]["classification"] == "inconclusive"
    assert "hash_mismatch" in a["result"]["evidence_quote"]


def test_malformed_model_output_rejected(env, monkeypatch):
    vm, c = env
    import genlayer as gl
    _, cid = setup_claim(vm, c)
    mock_web(monkeypatch, {V1_URL: (200, V1_TEXT), V2_URL: (200, V2_TEXT)})
    monkeypatch.setattr(gl.nondet, "exec_prompt", lambda *a, **kw: json.dumps({
        "classification": "invented_label",
        "affected_surface": "x",
        "evidence_quote": "y",
        "reason": "z",
    }))
    with pytest.raises(Exception, match="unsupported_classification"):
        c.assess_claim(cid)


def test_window_expiry_blocks_appeal_and_allows_finalize(env, monkeypatch):
    vm, c = env
    from genlayer import Address
    import genlayer as gl
    _, cid = setup_claim(vm, c)
    mock_web(monkeypatch, {V1_URL: (200, V1_TEXT), V2_URL: (200, V2_TEXT)})
    monkeypatch.setattr(gl.nondet, "exec_prompt", lambda *a, **kw: json.dumps({
        "classification": "non_breaking",
        "affected_surface": "POST /v1/orders",
        "evidence_quote": "additive",
        "reason": "Backwards compatible.",
    }))
    c.assess_claim(cid)
    warp(vm, NOW + 3700)
    vm.sender = Address(PUBLISHER)
    with pytest.raises(Exception, match="challenge_window_expired"):
        c.appeal_claim(cid, CTR_URL, sha(CTR_TEXT), "Too late")
    vid = c.finalize_claim(cid)
    assert json.loads(c.get_verdict(vid))["classification"] == "non_breaking"


def test_duplicate_policy_and_pagination(env):
    vm, c = env
    pid = c.register_policy("DupTest", V1_URL, sha(V1_TEXT), "Rule", 3600)
    with pytest.raises(Exception, match="duplicate_policy"):
        c.register_policy("DupTest", V1_URL, sha(V1_TEXT), "Rule", 3600)
    page = json.loads(c.list_policies(0, 10))
    assert page["total"] == 1
    assert page["items"] == [pid]
    with pytest.raises(Exception, match="invalid_page"):
        c.list_policies(0, 0)
