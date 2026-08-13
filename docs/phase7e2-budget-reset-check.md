# Phase 7E.2 Budget Reset Check

```json
{
  "businessDate": "2026-08-12",
  "previousBusinessDate": "2026-08-11",
  "resetStatus": "AVAILABLE",
  "historicalBudgetBefore": {
    "limit": 20,
    "consumed": 14,
    "remaining": 6,
    "archivedByBusinessDate": true
  },
  "historicalBudgetAfterReset": {
    "limit": 20,
    "consumed": 0,
    "remaining": 20,
    "status": "AVAILABLE"
  },
  "canaryConsumption": {
    "providerRequests": 7,
    "remaining": 13,
    "status": "CONSUMED"
  },
  "resetTimestamp": "2026-08-12T02:04:29.844Z"
}
```

预算按持久化 SyncLog 内的 businessDate 隔离。2026-08-11 的 14 次请求未计入 2026-08-12；当日 Canary 从 0/20 开始并在 7/20 停止，重置和硬预算门禁均通过。
