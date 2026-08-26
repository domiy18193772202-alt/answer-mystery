# Gate 5 F1 security verification

Date: 2026-08-26

## Content Pack asset URLs

Permanent tests verify rejection of:

- token/access-token/auth/authorization/credential/signature/sig/key/api-key/password/secret/session query families;
- mixed casing such as TOKEN, Access_Token, AUTHORIZATION, Api_Key, API-KEY, Secret, and Session;
- URL username/password/userinfo;
- FTP, JavaScript, and other non-HTTP(S) schemes;
- malformed required URLs.

Permanent tests also verify that ordinary width, quality, version, and utm_source parameters remain valid.

## Route error trust boundary

Known Client/Studio error mappings require credible non-plain error structure, exact name, valid known code where applicable, and the typed fields consumed by the mapper. Name-only, invalid-code, wrong-name, malformed-field, unknown, and fake Zod objects fail safe.

## Repository credential scan

A high-confidence scan covered the current repository while excluding build/dependency/media/archive outputs. It checked common AWS, GitHub, OpenAI-style, Slack, and private-key signatures.

- High-confidence secret match files: **0**
- Tracked environment files: **1**
- Tracked environment file: .env.example
- Secret-bearing local .env files in final ZIP: **0**

SECRET_SCAN=PASS
