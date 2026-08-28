# Guest-first identity conversion

Full discovery precedes registration. Guest can enter a world, answer, resume, and see the actual identity, match and explanation before deciding to save. Save copy explains preserved results, cross-world profile and archive value; no pre-result account wall was introduced.

Browser journey A used the real Three Kingdoms questions, resumed after six answers, completed all twelve, saw 刘备 at 81.9%, then used the existing local mock account/claim adapter. The saved state survived refresh and My Mystery showed the owned result. Journey B completed Shanhai on the same account; the first identity remained and the profile accumulated both worlds.

The independent invitee also saw its full Shanhai result (玄龟镇渊者, 86%) before saving. Its saved result and one-world archive survived refresh. The inviter did not receive energy merely on the invitee's result display; qualification followed the saved account.

Expired/invalid credentials remain explicit errors. An explicit local session recovery action can discard an unusable local session and start a new guest; it does not overwrite archived server history or silently downgrade a 401. Production does not pretend that WeChat/SMS registration is connected. Mock account controls remain local/test-only.

PostgreSQL/HTTP regression covers multiple guest histories merged once, old account history preserved, replay idempotency, cross-user claim rejection, credential expiry, private caching and unchanged canonical result IDs. Growth reconciliation runs after the existing core claim transaction; a growth failure remains retryable and preserves the credential needed for that retry.

Evidence: journey A/B/C in `browser-journey.json`, result/save/expired-session screenshots and `logs/full-integration.log`.
