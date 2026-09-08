# Gate 9 F1 — Native, Security, and Visual Review

## F1 technical verdict

Gate 9 F1 is technically ready for final human review. This is not a human acceptance, commit, push, deployment, production-data write, real-device acceptance, or production-readiness claim.

```text
ANSWER_MYSTERY_RESULT=READY_FOR_GATE9_F1_FINAL_HUMAN_REVIEW
HUMAN_ACCEPT=PENDING
GIT_COMMIT_PERFORMED=NO
GIT_PUSH_PERFORMED=NO
DEPLOY_PERFORMED=NO
```

## vConsole and debug governance

The miniapp has no `vconsole`, `vconsole-pro`, or `eruda` dependency/import. Debug output is compiled behind both conditions below:

```text
ANSWER_MYSTERY_MINIAPP_ENV=LOCAL_REVIEW
ANSWER_MYSTERY_MINIAPP_EXPLICIT_DEBUG=YES
```

Any other combination produces `__ANSWER_MYSTERY_EXPLICIT_DEBUG__=false`. The native receipts report `enableDebug=false`; HOME, WORLD, RESULT, and MINE all returned no vConsole selector. Two deliberately hostile bundle checks also passed:

| Build                | Explicit debug input | API base                | Debug/vConsole hits |    Local review portrait hits |
| -------------------- | -------------------- | ----------------------- | ------------------: | ----------------------------: |
| `WECHAT_DEV`         | `YES`                | `http://127.0.0.1:3000` |                   0 |                             0 |
| `PRODUCTION_FUTURE`  | `YES`                | `https://example.com`   |                   0 |                             0 |
| final `LOCAL_REVIEW` | unset                | local adapter           |                   0 | 6 registered review portraits |

The final review build was rebuilt after the hostile checks, so `apps/wechat-miniapp/dist` is the LOCAL_REVIEW artifact used by WeChat DevTools.

```text
VCONSOLE_VISIBLE_WECHAT_DEV=NO
VCONSOLE_PRODUCTION_GUARD=PASS
```

## Canonical result boundary

The network result client now requires `view.result.experience`. Missing canonical experience fails closed with ordinary Chinese error copy; it cannot construct a local-review substitute. The canonical path then calls the single shared `buildResultExperienceProjection(experience)` implementation from `@answer-mystery/presentation`.

The canonical source set—HTTP client, shared result projection, and result page—contains zero instances of:

```text
接入开发后端后
正式联调时
本地审查模式不运行匹配算法
```

Those disclosures remain only in generated LOCAL_REVIEW fixtures, where they truthfully identify fixed review data. The 18-question server-route test also asserts that the serialized canonical result contains none of those phrases.

```text
CANONICAL_RESULT_DEV_PLACEHOLDER_COPY=0
```

## Character-led result visual

The normal path now shows a full registered character portrait in a layered, character-led reveal, followed by the one-line result, “为什么像”, “哪里不同”, and the later character archive. Loading, image-error, and no-image states all fall back to the existing character badge without hiding the result text.

The reviewed Three Kingdoms identity and image are resolved from the same Gate 7 record:

| Field                           | Value                                                              |
| ------------------------------- | ------------------------------------------------------------------ |
| character                       | `character.gate7.three-kingdoms.zhuge-liang`                       |
| registered asset                | `asset.gate7.zhuge-liang`                                          |
| registry URL                    | `/assets/gate-7/zhuge-liang.webp`                                  |
| source file                     | `apps/client/public/assets/gate-7/zhuge-liang.webp`                |
| review copy                     | `apps/wechat-miniapp/src/review-assets/gate-7/zhuge-liang.webp`    |
| bytes                           | `94786`                                                            |
| SHA-256, source and review copy | `6b61fdaf45725e65152945de8f516cce4d3ab99e6a22b8a1b624d33a1eeca77a` |

The existing registry metadata says `sourceOwner=答案秘境／本轮独立生成图像`, `assetMode=original-generated`, `reviewStatus=pending-human-review`, and `commercialUseApproved=false`. Therefore this is a registered Gate 7 local-review asset, not a newly generated F1 replacement and not a production/commercial approval claim.

Only six registered review portraits—one representative for each current world—are copied into LOCAL_REVIEW. WECHAT_DEV and PRODUCTION_FUTURE copy none. The final local review main package is `1,863,660 bytes / 1,819.98 KiB`, of which images are `1,103,084 bytes`; it remains below 2 MiB, with the production path reserved for legal remote assets or another reviewed delivery strategy.

```text
RESULT_CHARACTER_VISUAL=PASS
RESULT_IMAGE_FAILURE_FALLBACK=PASS
```

## Exit protection and small UI fixes

- A real DevTools run answered question 1, moved to question 2, used “先离开”, returned to the world page, re-entered, and resumed at `2 / 18` with the previous answer retained.
- The narrow-device Mine title no longer leaves its final Chinese character orphaned.
- Ranking’s unused leading `·` is replaced by the clearer `待` state.
- The already accepted question layout and interaction structure were not rebuilt.

## Duplicate and frozen-zone audit

The requested Ponytail plugin was unavailable, so an equivalent repository-wide static audit was used.

| Audit                                                  | Result |
| ------------------------------------------------------ | -----: |
| miniapp personality/matching algorithm implementations |      0 |
| miniapp result calculation implementations             |      0 |
| miniapp profile aggregation implementations            |      0 |
| shared result projection definitions                   |      1 |
| shared dimension-copy definitions                      |      1 |
| shared retake top-three selector definitions           |      1 |
| miniapp asset resolver definitions                     |      1 |
| miniapp-server `client-subject` authority reads        |      0 |
| centralized `resolveMiniappAuthority` definitions      |      1 |
| protected route calls through that authority           |     10 |

Each of the five frozen manifests has zero tracked diffs and zero untracked files against `50d78cd5b3091fc3ca31584e6618a65730f2e2ef`:

```text
F3_CONTENT_CHANGED=NO
ENGINE_CHANGED=NO
CHARACTER_VECTORS_CHANGED=NO
STAGE_PROFILE_SEMANTICS_CHANGED=NO
PUBLISHED_HISTORY_SEMANTICS_CHANGED=NO
```

## Validation snapshot

```text
TARGET_TESTS=PASS_40_OF_40
TYPECHECK=PASS_ROOT_AND_MINIAPP
LINT_GATE9_SCOPE=PASS
WEAPP_BUILD=PASS_TARO_4.2.1
WEAPP_PROJECT_INTEGRITY=PASS_7_PAGES_2_TABS_0_WEBVIEWS_0_MISSING_OUTPUTS
GIT_DIFF_CHECK=PASS
ROOT_BLOCKERS_CONFIRMED_IN_BASELINE=YES
PONYTAIL_PLUGIN_AVAILABLE=NO
```

The root aggregate is not declared green: both baseline and Gate 9 retain the same three legacy failure causes in `pnpm test`, while current Gate 9 has fewer failed suites than baseline; both lint runs retain the exact same 27 errors in the same three untouched Gate 7 capture scripts. Details are in `17_F1_FINAL_RECEIPT.md`.
