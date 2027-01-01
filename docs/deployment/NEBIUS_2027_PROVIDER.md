# Nebius 2027: direct inference integration (work unit 1)

## Scope and state

This contest branch leaves the historical Cloudflare and Deploy Now builds untouched. The public production demo still uses the previously submitted provider and must not be tested using this branch's credentials. No cloud project, remote deployment, user data, credential, paid request, or submission has been created by this work unit.

Both production-style handlers now use the same direct Token Factory endpoint: `https://api.tokenfactory.nebius.com/v1/chat/completions`. A Chat Completions adapter reuses the existing strict DesignIntent, room request, and single-command validators. It does not send OpenAI Responses-only fields (including `store`), use a third-party router, or fall back to OpenAI. The model and API key are server-side only. A missing Nebius configuration causes Generate to return its named, deterministic non-AI fallback; AI Edit returns HTTP 503. A completed cloud result reports `meta.provider=nebius`, the exact requested/reported model, and normalized token usage. Missing/wrong model, incomplete output, refusal, invalid JSON and unsafe commands are rejected; the existing Generate retry policy is capped at two attempts.

The configured model must support strict JSON schema and report the same model ID in its response. The official example `openai/gpt-oss-120b` is a **candidate**, not a live-verified recommendation. Verify available models and tool/schema behavior on the account before selecting the final model. Reasoning tokens may consume the configured max-token allowance; observe truncation and tune per-model without relaxing validation. Do not accept an alias mismatch as success without evaluating and documenting it explicitly.

## Run locally

1. Use the dedicated contest clone, branch `hackathon/nebius-2027`, not the legacy project. Run `npm ci` and `npm run build:hosting` if necessary.
2. In a separate PowerShell terminal, configure `NEBIUS_API_KEY` (from a scoped Nebius secret; never paste into Git, README, screenshots or chat) and `NEBIUS_MODEL` (an explicit model ID). Set the variables only in the intended server process/session. To test offline, leave them both unset.
3. Start `node scripts/run-nebius-local-api.mjs`. It binds only 127.0.0.1:8788, accepts only both named POST routes and rejects direct browser Origin headers, unknown routes and oversized input. There is no public listen address.
4. From a second terminal set `$env:DAI_NEBIUS_API_BASE = 'http://127.0.0.1:8788'`, then start `run-ui.ps1` (or `npm run start:local`). UI ports are 8011 or 4174; old public proxy variables are ignored. Without the explicit loopback setting, both API routes fail closed at the UI proxy.
5. Test Generate and AI Edit with harmless synthetic prompts; confirm the result provider is Nebius, the independent validator passes, rate/usage is within budget, and no old site request occurs. Stop both local processes when done.

**No inference request is necessary until the user authorizes a small live validation and a contest key is configured.** Provider input/output retention is governed by the Nebius settings/terms; the legacy Responses `store:false` field is not forwarded. Check data-retention settings, API credit availability, model, and spending limits before live validation. Public judging deployment additionally requires a dedicated host/bindings and abuse/rate/budget controls; do not expose an unrestricted paid endpoint to the public.

## Acceptance gates

- Offline protocol-level and handler integration: direct fixed endpoint, explicit server config, JSON schema, exact model provenance, no alternative provider, no secret/prompt echo, correct usage.
- Negative cases: missing old/new key, missing/wrong model, malformed request/output, unsafe commands, multiple choices, refusal, truncation, 401/429/5xx, cancellation and timeout; bounded fallback/retry with no false AI provenance.
- Dedicated local server / both UI proxy paths: same-origin, loopback only, no legacy endpoint or redirect; browser build contains no endpoint or key.
- Live proof still required: at least three actual requests (plain design, room-rich design, one valid structural edit), fixture comparisons including Japanese and English, actual schema support and token/latency measurements. Do not record mock results as Nebius live usage.
- Next feature after provider validation: deterministic route/structural diagnostics -> grounded AI improvement proposal -> validation and undoable edit. Demonstrate substantial updates compared to the contest-period baseline, not merely the provider swap.

Official references:
- https://docs.tokenfactory.nebius.com/api-reference/introduction
- https://docs.tokenfactory.nebius.com/ai-models-inference/json.md
- https://nebiusaibuilderhackathon.devpost.com/rules

## Offline verification record (2027-01-01 JST)

- New default-route protocol fixtures: initial baseline 3/13 pass, 10 failed; after migration 13/13. Added wrong-model and timeout/cancel/config cases. Local API tests include chunked oversized body rejection; both actual UI proxy paths reject cross-origin requests before reaching the local backend.
- npm test: non-tooling suites 608/608 (hosting 70/70, cloud-intent 50/50); tooling initially 124/125. The one failure was the pre-existing submission-copy auditor on Windows CRLF checkouts (unchanged base Git blob passed; the same checked-out text failed; LF normalization passed). Normalize newline encoding only, leave historical submission content unchanged; targeted 8/8; complete tooling rerun 126/126. Combined verified total **734/734**.
- npm run build:hosting completed; secret/privacy audit passed all checks. Actual provider model availability, response schema support, inference latency, billable usage and contest hosting are still unverified. Test fixtures did not call any real provider or the old public API.
