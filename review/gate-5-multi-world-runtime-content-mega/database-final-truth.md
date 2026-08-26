# Gate 5 F1 database final truth

Date: 2026-08-26
Database: local review database answer_mystery_gate5 on loopback

## Exact counts after final verification

| Relation/semantic count                | Value |
| -------------------------------------- | ----: |
| studio_worlds                          |     6 |
| studio_tests                           |     6 |
| studio_questions                       |    72 |
| studio_options                         |   288 |
| studio_characters                      |    72 |
| published_test_versions                |     7 |
| published_model_versions               |     7 |
| published_result_template_versions     |     7 |
| studio_publications                    |     7 |
| studio_current_publications            |     6 |
| studio_canonical_imports               |     1 |
| studio_content_pack_imports            |     5 |
| test_attempts                          |    26 |
| attempt_publication_bindings           |    26 |
| attempts without a publication binding |     0 |

The attempt count includes only accumulated anonymous journeys in the local Gate 5 review database. The F1 targeted browser check added one Greek Myth completed attempt; no account/claim or real user data was created.

## Current publication pointers

| Test slug              | Current publication/test/model/result-template version |
| ---------------------- | ------------------------------------------------------ |
| three-kingdoms         | **V2 / V2 / V2 / V2**                                  |
| shanhai-spirit         | V1 / V1 / V1 / V1                                      |
| journey-west-companion | V1 / V1 / V1 / V1                                      |
| jianghu-role           | V1 / V1 / V1 / V1                                      |
| afterlight-role        | V1 / V1 / V1 / V1                                      |
| greek-myth-archetype   | V1 / V1 / V1 / V1                                      |

All six pointers join successfully to published test, model, and result-template versions. Three Kingdoms publication history contains V1 and V2; the current pointer is V2.

## Attempts grouped by immutable test version/status

| Test                   | Version                            | Completed | In progress |
| ---------------------- | ---------------------------------- | --------: | ----------: |
| afterlight-role        | test.afterlight.main:test:v1       |         2 |           1 |
| greek-myth-archetype   | test.greek-myth.main:test:v1       |         1 |           3 |
| jianghu-role           | test.jianghu.main:test:v1          |         2 |           1 |
| journey-west-companion | test.journey-west.main:test:v1     |         3 |           0 |
| shanhai-spirit         | test.shanhai.main:test:v1          |         6 |           1 |
| three-kingdoms         | three-kingdoms-who-are-you:test:v1 |         1 |           1 |
| three-kingdoms         | three-kingdoms-who-are-you:test:v2 |         0 |           4 |

ATTEMPT_PUBLICATION_BINDING_GAPS=0
