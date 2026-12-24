# Example API v1.0 Baseline Specification (Synthetic Fixture)

## Public Endpoints
- `GET /v1/quotes?pair={symbol}&amount={uint}`
  - Returns `{ "pair": string, "price": string, "expires_at": number }`.
  - Requires header `X-API-Key`.
- `POST /v1/orders`
  - Request JSON: `{ "pair": string, "side": "buy" | "sell", "amount": string }`.
  - Returns `{ "order_id": string, "status": "accepted" }`.
