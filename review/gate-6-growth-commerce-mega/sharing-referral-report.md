# Sharing and referral review

Supported share kinds: WORLD, RESULT, IDENTITY and PRODUCT (Answer Mystery entry). Public code is 32 random bytes encoded to 43 base64url characters. The public response is a strict allowlist, not a serialized private result/profile.

## Real journey C

Created a RESULT share from the inviter's Shanhai result. Opened the resulting opaque link in the same real browser through a separate loopback host: inviter `localhost:3106`, invitee `127.0.0.1:3108`. Host-only cookies separate the accounts; this is not claimed to be a separate browser process/profile.

The public page showed the world, identity, short description, brand and exploration CTA, with no user/attempt/private result identifiers. The new guest completed twelve real questions, saw a result, and then saved to a local account. The inviter had zero reward before that save, then exactly one +10 entry after refresh. Reopening as the existing invitee did not create a second reward. Final database: one qualified referral.

The share code used in browser evidence is a public reference only. No cookie, credential, signature or raw answer is packaged.

## Abuse and replay checks

PostgreSQL tests cover all four share representations, immutable allowlists, first attribution, different inviter conflict, guest/user/claimed self-referral, old users, previous guest completion, guest inviter saving later, concurrent qualification replay, active rule windows and caps. HTTP tests cover invalid public codes and unrelated private IDs. No downstream rewards, commission, invite tree, withdrawal or referral-based paid conversion incentive is enabled.

Sharing UI performs actual API creation/opening and displays recoverable errors. Browser evidence proves the RESULT journey; the other share kinds are directly exercised by PostgreSQL integration, not falsely described as four separate browser journeys.
