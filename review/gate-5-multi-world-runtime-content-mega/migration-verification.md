# Gate 5 F1 migration verification

Date: 2026-08-26

The matrix used fresh, uniquely named local test databases and a temporary Gate 4 journal containing migrations 0000鈥?004. Only those exact temporary databases were dropped afterward.

| Scenario                     | Tables | Distinct triggers | Drizzle journal rows | Result |
| ---------------------------- | -----: | ----------------: | -------------------: | ------ |
| Fresh 0000 鈫?0006            |     36 |                26 |                    7 | PASS   |
| Repeat full migration        |     36 |                26 |                    7 | PASS   |
| Gate 4 state (0000 鈫?0004)   |     34 |                23 |                    5 | PASS   |
| Gate 4 鈫?Gate 5, then repeat |     36 |                26 |                    7 | PASS   |
| Existing review DB repeat    |     36 |                26 |                    7 | PASS   |

The official Gate 5 PostgreSQL integration suite independently verifies fresh migration, repeat safety, and Gate 4 鈫?Gate 5 upgrade behavior, including preservation of a legacy attempt without fabricating a historical publication binding.

FRESH_MIGRATION=PASS
MIGRATION_REPEAT_SAFE=PASS
GATE4_TO_GATE5_MIGRATION=PASS
SCHEMA_DRIFT=PASS
