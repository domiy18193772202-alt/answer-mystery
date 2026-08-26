# Gate 5 F1 local environment note

Date: 2026-08-26

WINDOWS_PATH_CASE_WEBPACK_DUPLICATION=LOCAL_ENVIRONMENT_ISSUE_NOT_GATE5_PRODUCT_DEFECT

The canonical path for all final Next/browser work was D:\Projects2\answer-mystery. Historical use of a lowercase drive-letter path can create duplicate webpack/Next Router module identity and an expected layout router to be mounted invariant on this Windows machine.

F1 did not reopen Node, pnpm, junction, mount-point, or reinstall experiments and did not add a product workaround for that local behavior.

The historical PostgreSQL host port was unavailable under current Windows port policy. A temporary --rm helper container reused the existing local review volume and exposed it only on 127.0.0.1:56599; it is removed after verification. The original review container and its data volume remain unchanged.
