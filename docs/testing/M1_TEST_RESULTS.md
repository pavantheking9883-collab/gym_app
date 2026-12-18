# M1 Test Results

## Summary (Observed Post-Remediation Execution)

| Suite / Check                                  | Command                                        | Total  | Passed | Failed | Skipped | Blocked |
| :--------------------------------------------- | :--------------------------------------------- | :----: | :----: | :----: | :-----: | :-----: |
| `@gym/validation` unit                         | `pnpm test`                                    |   3    |   3    |   0    |    0    |    0    |
| `@gym/localization` unit                       | `pnpm test`                                    |   2    |   2    |   0    |    0    |    0    |
| `@gym/api-client` unit                         | `pnpm test`                                    |   2    |   2    |   0    |    0    |    0    |
| `@gym/database` unit                           | `pnpm test`                                    |   1    |   1    |   0    |    0    |    0    |
| `@gym/worker` unit                             | `pnpm test`                                    |   2    |   2    |   0    |    0    |    0    |
| `@gym/api` unit                                | `pnpm test`                                    |   9    |   9    |   0    |    0    |    0    |
| **PostgreSQL RLS Integration (14 assertions)** | `pnpm --filter @gym/database test:integration` | **7**  | **7**  | **0**  |  **0**  |  **0**  |
| **Live Redis PING + BullMQ Smoke**             | `node -e` against `127.0.0.1:6380`             | **2**  | **2**  | **0**  |  **0**  |  **0**  |
| **Live SeaweedFS S3 Put/Get/Delete**           | `node -e` against `127.0.0.1:9000`             | **1**  | **1**  | **0**  |  **0**  |  **0**  |
| **Total Observed Tests**                       | —                                              | **29** | **29** | **0**  |  **0**  |  **0**  |
