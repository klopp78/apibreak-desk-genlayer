# Example API v1.2 Migration Notes (Synthetic Counter-Evidence)

## Breaking Changes in v1.2.0
- `POST /v1/orders` now requires `client_nonce` (UUIDv4) for idempotency protection. Existing callers omitting `client_nonce` must update before upgrading to v1.2.0.
