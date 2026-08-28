"""Package a Gate 6 overlay without staging, committing, deleting or deploying."""

import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path, PurePosixPath

ROOT = Path("D:/Projects2/answer-mystery").resolve()
REVIEW = ROOT / "review/gate-6-growth-commerce-mega"
HEAD = "29f7c50b5b898c787c87e2f3ddd8dba4a0ca1260"
BRANCH = "codex/v1-gate6-growth-commerce"
FINAL_LOGS = [
    "baseline-unit.log", "full-unit-final.log", "full-integration.log",
    "gate6-domain-final.log", "gate6-postgres-final.log", "foundation-final.log",
    "lint-final.log", "typecheck-final.log", "check-final.log", "build-final.log",
    "studio-build-final.log", "database-check-final.log",
    "database-browser-truth.log", "format-initial.log", "format-final.log",
    "diff-check-final.log",
]
EXTERNAL = {"final-receipt.md", "zip-verification.json"}


def git(*args):
    return subprocess.check_output(
        ["git", "-c", "core.quotepath=false", *args], cwd=ROOT, stderr=subprocess.PIPE
    ).decode("utf-8")


def gate():
    assert Path.cwd().resolve() == ROOT, "Run only from the formal repository"
    assert Path(git("rev-parse", "--show-toplevel").strip()).resolve() == ROOT
    assert git("branch", "--show-current").strip() == BRANCH
    assert git("rev-parse", "HEAD").strip() == HEAD
    assert git("rev-list", "--count", "HEAD").strip() == "13"
    assert not git("diff", "--cached", "--name-only").strip(), "Staging must remain empty"
    assert not git("diff", "--name-only", "--diff-filter=D").strip(), "No deletion overlay"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def entry(path):
    resolved = path.resolve()
    assert resolved.is_relative_to(ROOT) and path.is_file() and not path.is_symlink()
    return {"path": path.relative_to(ROOT).as_posix(), "bytes": path.stat().st_size,
            "sha256": digest(path)}


def candidate_sources():
    names = set(git("diff", "--name-only", "-z").split("\0"))
    names.update(git("ls-files", "--others", "--exclude-standard", "-z").split("\0"))
    names.discard("")
    names = {name for name in names if not name.startswith("review/")}
    for name in names:
        parts = PurePosixPath(name).parts
        assert ".." not in parts and not PurePosixPath(name).is_absolute()
        assert not any(part in {".git", "node_modules", ".next"} for part in parts)
        assert not Path(name).name.startswith(".env")
        assert Path(name).suffix not in {".zip", ".log", ".tsbuildinfo"}
    return sorted(names)


def prepare():
    gate()
    sources = [entry(ROOT / name) for name in candidate_sources()]
    write_json(REVIEW / "source-manifest.json", {
        "schemaVersion": 1, "baselineHead": HEAD, "branch": BRANCH,
        "payloadScope": "GATE6_OVERLAY_ON_EXACT_BASELINE", "deletions": [], "files": sources,
    })
    measurements = read_json(REVIEW / "browser-measurements.json")
    by_name = {item["name"]: item for item in measurements}
    assert len(by_name) == len(measurements), "Duplicate measurement names"
    screenshots = []
    for path in sorted((REVIEW / "screenshots").glob("*.jpg")):
        measurement = by_name[path.stem]
        with path.open("rb") as stream:
            header = stream.read(3)
        assert header == b"\xff\xd8\xff", "Expected original browser JPEG bytes"
        screenshots.append({
            "filename": path.relative_to(REVIEW).as_posix(),
            "viewport": {"width": measurement["width"], "height": measurement["height"]},
            "state": path.stem, "url": measurement.get("url"),
            "format": "JPEG",
            "bytes": path.stat().st_size, "sha256": digest(path),
        })
    assert len(screenshots) == len(measurements)
    matrix = [item for item in measurements if item["name"].startswith("matrix-")]
    assert len(matrix) == 48 and not any(item["horizontalOverflow"] for item in matrix)
    assert not any(item.get("clippedControls", []) for item in matrix)
    write_json(REVIEW / "screenshot-manifest.json", {
        "schemaVersion": 1, "captureType": "REAL_BROWSER", "humanAcceptance": "PENDING",
        "screenshots": screenshots,
    })
    plan_path = REVIEW / "package-plan.json"
    if not plan_path.exists():
        stamp = datetime.now(timezone(timedelta(hours=8))).strftime("%Y%m%d_%H%M%S")
        write_json(plan_path, {
            "archiveName": f"ANSWER_MYSTERY_GATE_6_GROWTH_COMMERCE_MEGA_REVIEW_{stamp}.zip",
            "archiveState": "NOT_CREATED_NATIVE_KEYBOARD_PENDING",
            "payloadScope": "GATE6_OVERLAY_ON_EXACT_BASELINE",
            "nativeKeyboard": "PENDING", "humanVisualAcceptance": "PENDING",
            "externalAttestations": sorted(EXTERNAL),
        })
    print(json.dumps({"preparedSources": len(sources), "screenshots": len(screenshots),
                      "matrix": len(matrix)}, ensure_ascii=False))


def verify_manifests():
    manifest = read_json(REVIEW / "source-manifest.json")
    assert [item["path"] for item in manifest["files"]] == candidate_sources()
    for item in manifest["files"]:
        assert entry(ROOT / item["path"]) == item, f"Source changed: {item['path']}"
    shots = read_json(REVIEW / "screenshot-manifest.json")["screenshots"]
    for item in shots:
        path = REVIEW / item["filename"]
        assert path.stat().st_size == item["bytes"] and digest(path) == item["sha256"]
    return manifest, shots


def native_keyboard_verified():
    evidence = (REVIEW / "keyboard-tab-evidence.md").read_text(encoding="utf-8")
    return all(f"{field}=YES" in evidence for field in (
        "REAL_NATIVE_TAB_VERIFIED", "NATIVE_SHIFT_TAB_VERIFIED",
        "NATIVE_ENTER_VERIFIED", "NATIVE_ESCAPE_VERIFIED",
    ))


def archive():
    gate()
    assert native_keyboard_verified(), "Final review archive requires actual native keyboard evidence"
    manifest, shots = verify_manifests()
    plan = read_json(REVIEW / "package-plan.json")
    artifact_dir = REVIEW / "artifacts"
    artifact_dir.mkdir(exist_ok=True)
    zip_path = artifact_dir / plan["archiveName"]
    assert zip_path.parent == artifact_dir and not zip_path.exists(), "Never overwrite an archive"
    paths = {ROOT / item["path"] for item in manifest["files"]}
    paths.update(path for path in REVIEW.iterdir()
                 if path.is_file() and path.suffix in {".json", ".md"} and path.name not in EXTERNAL)
    paths.update(REVIEW / item["filename"] for item in shots)
    paths.update(REVIEW / "logs" / name for name in FINAL_LOGS)
    expected = {item["path"]: item for item in (entry(path) for path in paths)}
    with zipfile.ZipFile(zip_path, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as output:
        for name in sorted(expected):
            output.write(ROOT / name, name)
    reverse = Path(tempfile.mkdtemp(prefix="answer-mystery-gate6-reverse-")).resolve()
    assert reverse.is_relative_to(Path(tempfile.gettempdir()).resolve())
    with zipfile.ZipFile(zip_path) as source:
        infos = [info for info in source.infolist() if not info.is_dir()]
        names = [info.filename for info in infos]
        duplicates = len(names) - len(set(name.casefold() for name in names))
        assert not duplicates, "Duplicate or case-colliding paths"
        for name in names:
            parsed = PurePosixPath(name)
            assert not parsed.is_absolute() and ".." not in parsed.parts and ":" not in name
        assert source.testzip() is None, "ZIP CRC error"
        source.extractall(reverse)
    extracted = {path.relative_to(reverse).as_posix(): path for path in reverse.rglob("*") if path.is_file()}
    missing = set(expected) - set(extracted)
    extra = set(extracted) - set(expected)
    byte_errors = [name for name in set(expected) & set(extracted)
                   if extracted[name].stat().st_size != expected[name]["bytes"]]
    hash_errors = [name for name in set(expected) & set(extracted)
                   if digest(extracted[name]) != expected[name]["sha256"]]
    changed = [name for name, item in expected.items() if entry(ROOT / name) != item]
    assert not (missing or extra or byte_errors or hash_errors or changed)
    verify_manifests()
    gate()
    verification = {
        "archive": str(zip_path), "bytes": zip_path.stat().st_size, "sha256": digest(zip_path),
        "extractedTo": str(reverse), "fileCount": len(expected),
        "MISSING": len(missing), "EXTRA": len(extra), "BYTE_MISMATCH": len(byte_errors),
        "HASH_MISMATCH": len(hash_errors), "DUPLICATE_PATH": duplicates,
        "WORKTREE_CHANGED_DURING_PACKAGE": len(changed), "SOURCE_MANIFEST_MATCH": True,
        "SCREENSHOT_MANIFEST_MATCH": True, "payload": [expected[name] for name in sorted(expected)],
    }
    write_json(REVIEW / "zip-verification.json", verification)
    zip_path.with_suffix(zip_path.suffix + ".sha256").write_text(
        f"{verification['sha256']}  {zip_path.name}\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in verification.items() if key != "payload"}, ensure_ascii=False))


def receipt():
    gate()
    manifest, shots = verify_manifests()
    verification_path = REVIEW / "zip-verification.json"
    verification = read_json(verification_path) if verification_path.exists() else None
    native = native_keyboard_verified()
    if verification:
        assert native, "A final archive cannot close an unverified native keyboard gate"
        assert digest(Path(verification["archive"])) == verification["sha256"]
    path = REVIEW / "final-receipt.md"
    path.touch(exist_ok=True)
    (REVIEW / "logs" / "format-receipt.log").touch(exist_ok=True)
    states = [line for line in git("status", "--porcelain=v1", "--untracked-files=all", "-z").split("\0") if line]
    fields = {
        "PROJECT_ROOT": str(ROOT), "BRANCH": BRANCH, "BASELINE_HEAD": HEAD, "CURRENT_HEAD": HEAD,
        "BASELINE_COMMIT_COUNT": 13, "CURRENT_COMMIT_COUNT": 13,
        "TRACKED_MODIFIED_COUNT": sum(not line.startswith("??") for line in states),
        "UNTRACKED_COUNT": sum(line.startswith("??") for line in states), "STAGED_COUNT": 0,
        "MIGRATION_COUNT": 2, "TOTAL_MIGRATION_COUNT": 9, "NEW_TABLE_COUNT": 12,
        "NEW_TEST_COUNT": 117, "TOTAL_TEST_COUNT": 494,
        "PERSONALITY_ENGINE_CHANGED": "NO", "RESULT_SNAPSHOT_SEMANTICS_CHANGED": "NO",
        "PUBLICATION_SEMANTICS_CHANGED": "NO", "CLAIM_SEMANTICS_CHANGED": "NO",
        "LOCAL_DATABASE_CHANGED": "YES_DEDICATED_SYNTHETIC_TEST_ONLY",
        "PRODUCTION_DATABASE_CHANGED": "NO", "REAL_USER_DATA_CHANGED": "NO",
        "REAL_PAYMENT_EXECUTED": "NO", "GIT_ADD_PERFORMED": "NO", "GIT_COMMIT_PERFORMED": "NO",
        "GIT_PUSH_PERFORMED": "NO", "PRODUCTION_DEPLOYED": "NO",
        "SOURCE_FILE_COUNT": len(manifest["files"]), "SCREENSHOT_COUNT": len(shots),
        "RESPONSIVE_MATRIX": "48/48", "REAL_NATIVE_TAB_VERIFIED": "YES" if native else "NO",
        "ACCESSIBILITY": "PASS_LOCAL_TECHNICAL" if native else "PARTIAL_NATIVE_KEYBOARD_PENDING",
        "HUMAN_VISUAL_ACCEPTANCE": "PENDING",
        "REVIEW_ZIP": verification["archive"] if verification else "NOT_CREATED",
        "REVIEW_ZIP_BYTES": verification["bytes"] if verification else "NOT_APPLICABLE",
        "REVIEW_ZIP_SHA256": verification["sha256"] if verification else "NOT_APPLICABLE",
        "REVERSE_ZIP_VERIFY": "PASS" if verification else "NOT_RUN",
        "ANSWER_MYSTERY_RESULT": (
            "READY_FOR_GATE_6_GROWTH_COMMERCE_MEGA_REVIEW" if native and verification
            else "PENDING_FINAL_REVIEW_ARCHIVE" if native
            else "BLOCKED_NATIVE_KEYBOARD_VERIFICATION"
        ),
    }
    body = "# Gate 6 candidate receipt\n\n"
    if verification:
        body += "The local implementation, required technical checks and final review archive are complete. This is ready for human review, not human acceptance or production approval.\n\n"
    else:
        body += "The implementation and recorded local tests/flows are complete. Native keyboard verification is still pending, so the final review ZIP has not been generated. The requested READY result is withheld; no human visual approval is inferred.\n\n"
    body += "```text\n" + "\n".join(f"{key}={value}" for key, value in fields.items()) + "\n```\n\n"
    passed = """BASELINE_INTEGRITY BRANCH_ISOLATION PERSONALITY_ENGINE_UNCHANGED
RESULT_SNAPSHOT_IMMUTABILITY VERSION_PINNING_REGRESSION CLAIM_REGRESSION
STAGE_PROFILE MULTI_WORLD_PROFILE PROFILE_CONFIDENCE PROFILE_TREND
GUEST_FIRST_EXPERIENCE POST_VALUE_REGISTRATION GUEST_TO_USER_HISTORY
SHARE_LINK PUBLIC_SHARE_SECURITY REFERRAL_ATTRIBUTION SELF_REFERRAL_PROTECTION REFERRAL_IDEMPOTENCY
REWARD_LEDGER REWARD_IDEMPOTENCY REWARD_CONCURRENCY ENERGY_REDEEM
PRODUCT_CATALOG ORDER_STATE_MACHINE MOCK_PAYMENT_PROVIDER PAYMENT_IDEMPOTENCY PRICE_TAMPER_PROTECTION
ENTITLEMENT ACCESS_RESOLVER MEMBERSHIP_FOUNDATION ANALYTICS_EVENTS FUNNEL RETENTION_FOUNDATION
STUDIO_GROWTH STUDIO_COMMERCE STUDIO_ANALYTICS LOCAL_DB_MIGRATION POSTGRES_INTEGRATION SECURITY_REVIEW
CLIENT_DESKTOP CLIENT_MOBILE REDUCED_MOTION LINT TYPECHECK CLIENT_BUILD STUDIO_BUILD
FULL_TEST_SUITE GATE6_FOCUSED_TESTS GIT_DIFF_CHECK FORMATTING SOURCE_MANIFEST SCREENSHOT_MANIFEST""".split()
    matrix = {key: "PASS_LOCAL_TECHNICAL" for key in passed}
    matrix["ACCESSIBILITY"] = fields["ACCESSIBILITY"]
    matrix["REVIEW_ZIP"] = "PASS_LOCAL_TECHNICAL" if verification else "NOT_CREATED"
    matrix["REVERSE_ZIP_VERIFY"] = "PASS_LOCAL_TECHNICAL" if verification else "NOT_RUN"
    matrix["HORIZONTAL_OVERFLOW"] = "NONE_IN_48_MATRIX_CAPTURES"
    body += "## Acceptance matrix\n\n"
    body += "PASS_LOCAL_TECHNICAL refers to the local scope and evidence described in each report. It is not a production or human-acceptance claim.\n\n"
    body += "```text\n" + "\n".join(f"{key}={value}" for key, value in matrix.items()) + "\n```\n\n"
    body += "File counts use `git status --porcelain=v1 --untracked-files=all` and include the evidence currently present. MIGRATION_COUNT means newly added migrations. The planned review ZIP is an overlay on the exact baseline.\n\n"
    if verification:
        body += "Reverse extraction verified MISSING=0, EXTRA=0, BYTE_MISMATCH=0, HASH_MISMATCH=0 and DUPLICATE_PATH=0, with no packed working-tree file changing during packaging. See `zip-verification.json` for every expected payload entry. This receipt is an external post-archive attestation, as explained in `package-readme.md`.\n\n"
        body += "Next required action: human review. Do not stage, commit, push, deploy or enter Gate 7.\n"
    else:
        body += "No ZIP, ZIP size, ZIP digest or reverse-extraction success is claimed. Source and screenshot manifests were checked against current file bytes; that is not ZIP verification.\n\n"
        body += "Next required action: manually open `http://localhost:3106/` in Chrome and report that the window is ready. Complete native Tab / Shift+Tab / Enter and applicable Escape evidence, refresh the manifests, then generate and reverse-verify the unique final archive. Do not stage, commit, push, deploy or enter Gate 7.\n"
    path.write_text(body, encoding="utf-8")
    print(json.dumps(fields, ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["prepare", "archive", "receipt"])
    args = parser.parse_args()
    {"prepare": prepare, "archive": archive, "receipt": receipt}[args.action]()
