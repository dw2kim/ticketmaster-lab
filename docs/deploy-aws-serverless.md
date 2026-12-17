# Alternative deployment: serverless portfolio profile

Status: Proposed (documentation only) — 2026-12-16

## Goal

Keep the public Ticketmaster Lab demo available for roughly 10 visitors/day, targeting $0–5/month USD without depending on temporary AWS credits. Keep the existing enterprise-style [AWS deployment](deploy-aws.md) intact for hands-on experiments. $5 is a design ceiling, not a guaranteed AWS hard cap; do not provision until the cost model and controls are approved. If the ceiling is CAD, use a lower USD budget.

## Two deployment profiles

| Component | Portfolio (always available on demand) | Full lab (temporary) |
| --- | --- | --- |
| Compute | AWS Lambda on demand, HTTP API Gateway | Existing ECS Fargate and ALB |
| Database | Neon PostgreSQL free project | RDS PostgreSQL |
| Redis | Upstash free Redis database | ElastiCache |
| Search | Existing PostgreSQL full-text search | PostgreSQL; local Elasticsearch experiments |
| Background work | Request-driven queue admission; optional bounded event-driven jobs | Existing Spring scheduled workers |
| Infrastructure | Separate Terraform root, e.g. infra/aws-serverless/ | Existing infra/aws/ unchanged |
| Frontend | Existing public frontend if separate; confirm routing | Existing lab |

The current AWS guide estimates ~$70/month for the full stack, or ~$0.10/hour when provisioned temporarily. Destroy it after experiments. Do not add DynamoDB, SQS or OpenSearch just for the sake of adding services. The waiting room is a Redis data structure, not an SQS queue.

## Implementation plan

1. **Compatibility spike.** The existing app is Java 25 / Spring Boot MVC with a standard HTTP container. Evaluate Lambda Web Adapter with a compatible Java 25 container, or a supported Java runtime and adapter if required. Preserve controllers, transaction boundaries, Redis hold semantics, and booking strategies. Benchmark cold/warm latency and memory (start at 1 GB). Do not enable provisioned concurrency.
2. **Data connections.** Create isolated Neon and Upstash projects/databases if their current free quotas permit. Configure PostgreSQL TLS, a small connection pool and Redis TLS/authentication. Validate Redis commands, Lua/atomic operations if used, no-eviction expectations and TTLs. Run Flyway separately during deployment or ensure concurrent startup is safe. Keep credentials out of Git/Terraform state where feasible; compare secure parameter storage options.
3. **Waiting room.** The existing QueueAdmitter uses a 1-second @Scheduled tick when queue.enabled=true. Lambda does not guarantee execution between requests. Implement a serverless profile with atomic, elapsed-time-based admission in Redis triggered by join/status requests; track last admission and enforce a bounded rate and batch. Validate fairness, idempotency, expiry and concurrent polling, and avoid a permanently running timer. Document that no visitors means no background progression until the next request. Keep the original worker for the full lab.
4. **Search/outbox.** OutboxWorker polls every 500 ms when search.sync=outbox. Keep search.strategy=fulltext and search.sync=none for the public profile, as in the current hosted demo. Keep Elasticsearch and the outbox experiment locally/in the full lab; if later required in the public profile, design bounded event-driven delivery with retry/idempotency and cost it separately. No always-on polling.
5. **Infrastructure.** Create a separate Terraform root/state for Lambda, HTTP API Gateway, least-privilege IAM, a small retained ECR image if using containers, CloudWatch short log retention and budget alerts. Avoid NAT Gateway, ALB, dedicated RDS, ElastiCache and provisioned concurrency. Use GitHub Actions OIDC rather than permanent AWS credentials. Use TLS for all external connections.
6. **Abuse protection.** Throttle public API requests; cap Lambda concurrency; bound query sizes, queue polling, demo data and execution time. Protect mutation/admin/reset endpoints, avoid personal data, and do not run load tests against the public demo. Provide a documented shutdown switch and teardown runbook. Budget alerts lag and are not a hard cap.

## Monthly cost model (USD, illustrative)

Assume 10 visitors/day x 100 API calls/visitor x 30 days = 30,000 HTTP requests, one Lambda invocation per request, 1 GB memory and 1 second average billed duration.

| Item | Expected monthly cost |
| --- | ---: |
| Lambda requests | $0 within 1M monthly free requests |
| Lambda duration | $0 within 400,000 GB-seconds monthly free allowance (30,000 GB-seconds here) |
| HTTP API Gateway | ~$0.03 at $1/million requests, even without introductory free allowance |
| Neon PostgreSQL / Upstash Redis | $0 if current free-plan storage, compute, bandwidth and command quotas are met |
| ECR image storage, CloudWatch logs, data transfer, secrets | usage-dependent; reserve $1–2 and measure |
| Target | ~$0–2 at modeled traffic; maximum desired $5, not guaranteed |

Even with no remaining Lambda free allowance, at illustrative x86 rates of $0.20/million requests and $0.0000166667/GB-second, request and compute charges are approximately $0.006 + $0.50, plus $0.03 for HTTP API Gateway. Actual region, architecture, cold starts, response sizes and other account usage affect billing. 100 API calls can produce more than 100 Redis commands; measure actual command amplification. Free provider quotas and eligibility can change. Do not rely on promotional AWS credits.

Official pricing: [Lambda](https://aws.amazon.com/lambda/pricing/), [API Gateway](https://aws.amazon.com/api-gateway/pricing/), [Neon](https://neon.com/pricing), [Upstash](https://upstash.com/pricing), [AWS Budgets](https://aws.amazon.com/aws-cost-management/aws-budgets/). Confirm rates, free quotas and regional availability before implementation.

## Acceptance criteria

- No changes to the existing Fargate deployment or local experiments.
- API and integration tests pass; concurrent buyers cannot double-book seats; reservation expiry and waiting room fairness/rate limits are verified.
- No permanently running background worker or infrastructure with fixed costs above the budget.
- Measure cold starts, billed duration, Redis commands and data transfer using a small controlled test. Recalculate cost at 30,000 monthly requests and a 10x traffic scenario.
- Configure budget alerts below $5 (e.g. $1, $3, $4), monitor billing, and document how to disable API access and tear down resources. Do not assume budget alerts stop spending.
- Deploy only after owner approves the cost estimate. If compatibility or free quotas cannot meet the target, retain the existing Render app with external databases as the fallback rather than forcing a rewrite.
