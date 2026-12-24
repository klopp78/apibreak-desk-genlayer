# APIBreak Desk for GenLayer

On-chain API & SDK breaking-change arbiter powered by **GenLayer Subjective Consensus** (`Studionet`, chain ID `61999`).

## What It Does
1. **Register Policy (`register_policy`)**: A maintainer commits a pinned HTTPS baseline specification URL, its exact SHA-256 hash, a compatibility policy rule, and a challenge window.
2. **File Break Claim (`file_break_claim`)**: Any integrator/auditor files a compatibility break claim citing a pinned HTTPS release specification URL, its SHA-256 hash, and the affected endpoint/symbol.
3. **Assess Claim (`assess_claim`)**: GenLayer validators independently fetch **both** pinned HTTPS URLs, verify both SHA-256 hashes (returning `inconclusive` on unreachable URLs or hash mismatches), and run semantic classification (`breaking_undocumented`, `breaking_documented`, `non_breaking`, `inconclusive`) under `gl.vm.run_nondet` validator consensus.
4. **Appeal & Finalize (`appeal_claim` / `finalize_claim`)**: Either named party can file one bounded appeal with pinned counter-evidence (`counter_url` + `counter_sha256`), followed by re-assessment and permissionless finalization into an immutable verdict record.

## Scope & Limitations
- Produces compatibility evidence & semantic verdicts over pinned HTTPS documents only.
- Does not execute payments, real-asset transfers, or legal/SLA enforcement.
- Example fixtures under `docs/examples/` are synthetic.

## Testing
```bash
pip install -r requirements-test.txt
python -m pytest tests -q
npm test
node scripts/verify-live.mjs
```

## Live Deployment (Studionet `61999`)
- **Contract Address**: `0x362F20adF9039F1bbeBbCFc7a5b0c1E789568F6C`
- **Live Web App**: https://klopp78.github.io/apibreak-desk-genlayer/
- **On-Chain Lifecycle Proof**: [deployments/live-proof.json](deployments/live-proof.json) (`register_policy` -> `file_break_claim` -> `assess_claim` -> `appeal_claim` -> `assess_claim` -> `finalize_claim`)
