# Deploy to AWS with Terraform (without Elasticsearch)

The same app and the same Docker image as [Render](deploy.md), on the services bigger
companies use: ECS Fargate, RDS PostgreSQL, ElastiCache Redis and a load balancer. The whole
setup is code in `infra/aws/` (Terraform). Why: [ADR-0012](decisions/0012-aws-with-terraform.md).

> **Run end to end on 2026-11-28** (us-east-2, Mac M3, Terraform 1.17.2, AWS provider 6.74.0).
> The outputs below are from that run. It was up for about one hour and cost about 10-15
> cents, paid from the account's free-tier credits.

## The picture

```
 internet --HTTP :80--> ALB (load balancer, 2 zones)          public subnets
                          |
                          v  :8080 (only from the ALB)
                     ECS Fargate task: the app image (ARM)    public subnets
                     |                       |
         :5432 only from app       :6379 only from app
                     v                       v
             RDS PostgreSQL 17        ElastiCache Redis 7      private subnets (no internet)
             password in Secrets Manager
```

## AWS words, mapped to Render

| AWS | Render | What it is |
| --- | --- | --- |
| VPC + subnets | (hidden) | Your private network. Public subnets reach the internet; private ones do not. |
| Security group | `ipAllowList` | A firewall per piece: who may connect on which port. |
| ECR | (built for you) | Where your Docker images are stored. |
| ECS on Fargate | web service | Runs your container; no servers to manage. |
| ALB | (built in) | Load balancer: the public address, health checks, spreads traffic. |
| RDS | Postgres | Managed Postgres: backups, patches. |
| ElastiCache | Key Value | Managed Redis. |
| Secrets Manager | env var from database | Keeps the DB password; ECS hands it to the app at start. |
| CloudWatch Logs | Logs tab | The app's output. |
| Terraform | `render.yaml` | The whole setup as code. |

## Region

`us-east-2` (Ohio): close to Toronto (~15 ms), in the cheapest price tier, and not
`us-east-1`, the busiest region. Another region: change `region` in
`infra/aws/variables.tf` and use the same one in `aws configure`.

## Cost (us-east-2, rough; check the AWS pricing pages)

| Piece | Size | About / month |
| --- | --- | --- |
| Load balancer (ALB) | 1 | $18 |
| Fargate task | 0.5 vCPU, 1 GB, ARM | $15 |
| RDS PostgreSQL | db.t4g.micro, 20 GB | $14 |
| ElastiCache Redis | cache.t4g.micro | $12 |
| Public IPv4 addresses | 3 (ALB x2, task x1) | $11 |
| Logs, ECR, secret | small | $1-2 |
| **Total** | | **about $70 / month, about $0.10 / hour** |

You pay for each piece **existing**, not for visitors: idle, it still costs ~$0.10 / hour.
No upfront fee. Try it for an afternoon, then `terraform destroy`: under $1.
Check Billing -> **Credits** first: new accounts get free-tier credits (ours had $119).

## Before you start (one time)

1. **Budget alert first.** Billing and Cost Management -> Budgets -> Create budget ->
   Use a template -> **Monthly cost budget**, amount `2`, your email. It only emails you
   (and the data lags by hours); it never stops anything. `terraform destroy` does.
2. **Not the root user.** IAM -> Users -> a user with `AdministratorAccess` (ours:
   `daewon-admin`) -> Security credentials -> **Create access key** -> Command Line
   Interface (CLI). The secret is shown once.
3. **Tools on your Mac** (Terminal 2, any folder):

```bash
brew install awscli
```

```bash
brew tap hashicorp/tap
```

```bash
brew install hashicorp/tap/terraform
```

```bash
aws configure
```

   It asks for the access key ID, the secret, region `us-east-2`, output `json`. It may then
   ask "Configure AWS skills and the AWS MCP server for your AI coding agent(s)?": answer `n`.

   **Never paste the access key or secret into a chat, an issue or a commit.** If you do,
   deactivate and delete that key in IAM right away.

```bash
aws sts get-caller-identity
```

   Expected: `"Arn": "arn:aws:iam::<account>:user/daewon-admin"` (not `root`).

## How to run it

All commands: Terminal 2, folder `ticketmaster-lab` (not your home folder: `-chdir=infra/aws`
is relative), branch `main`, Docker Desktop running.

### 1. Create the image repository first

The app can't start before its image exists, so create ECR alone first:

```bash
terraform -chdir=infra/aws init
```

Expected: `Installed hashicorp/aws v6.74.0 (signed by HashiCorp)` and
`Terraform has been successfully initialized!` (the version comes from the committed
`.terraform.lock.hcl`).

```bash
terraform -chdir=infra/aws apply -target=aws_ecr_repository.app
```

Expected: `Plan: 1 to add, 0 to change, 0 to destroy.` and a "Resource targeting is in
effect" warning (expected here). Type `yes`. Then:

```
aws_ecr_repository.app: Creation complete after 1s [id=ticketmaster]
Apply complete! Resources: 1 added, 0 changed, 0 destroyed.
ecr_repository_url = "<account>.dkr.ecr.us-east-2.amazonaws.com/ticketmaster"
```

### 2. Build and push the image

```bash
REPO=$(terraform -chdir=infra/aws output -raw ecr_repository_url)
```

```bash
aws ecr get-login-password --region us-east-2 | docker login --username AWS --password-stdin ${REPO%%/*}
```

Expected: `Login Succeeded`. (The region is written out: after a `-target` apply the
`region` output does not exist yet.)

```bash
docker build --platform linux/arm64 -t ${REPO}:latest .
```

**Use `${REPO}:latest`, with braces.** In zsh (the Mac default), `$REPO:l` means "REPO in
lower case", so `$REPO:latest` names the image `...ticketmasteratest`. Our first build did
exactly that. Expected: about 4.5 minutes the first time (Maven downloads), ending with
`naming to <account>.dkr.ecr.us-east-2.amazonaws.com/ticketmaster:latest`.

```bash
docker push ${REPO}:latest
```

Expected: 11 layers `Pushed`, then `latest: digest: sha256:... size: 856`.

### 3. Create everything else

```bash
terraform -chdir=infra/aws apply
```

Expected: `Plan: 28 to add, 0 to change, 0 to destroy.` Type `yes`. Our run took 8 minutes:
load balancer 3 min, Redis 4 min, Postgres 7.5 min (the slowest), the rest seconds. It ends:

```
aws_ecs_service.app: Creation complete after 1s [id=arn:aws:ecs:us-east-2:<account>:service/ticketmaster/ticketmaster]

Apply complete! Resources: 28 added, 0 changed, 0 destroyed.

Outputs:

app_url = "http://ticketmaster-2103176458.us-east-2.elb.amazonaws.com"
cluster = "ticketmaster"
ecr_repository_url = "<account>.dkr.ecr.us-east-2.amazonaws.com/ticketmaster"
region = "us-east-2"
service = "ticketmaster"
```

**Billing starts here** (~$0.10 / hour).

### 4. Check it

The app was healthy about 1.5 minutes after the apply (ECS: "Deployment duration 1 minute,
35 seconds").

```bash
APP=$(terraform -chdir=infra/aws output -raw app_url)
```

```bash
curl -s $APP/actuator/health
```

```
{"groups":["liveness","readiness"],"status":"UP"}
```

```bash
curl -s $APP/events/1 | jq '.tickets[0]'
```

```
{ "id": 1, "seat": "A1", "priceCents": 5000, "status": "available" }
```

Ana holds A1, then Ben tries the same seat, then Ana pays:

```bash
curl -s -X POST $APP/bookings/reserve -H 'X-User-Id: ana' -H 'Content-Type: application/json' -d '{"eventId":1,"ticketIds":[1]}'
```

```
{"bookingId":1,"expiresAt":"2026-11-28T17:01:38.854111Z"}
```

```bash
curl -i -X POST $APP/bookings/reserve -H 'X-User-Id: ben' -H 'Content-Type: application/json' -d '{"eventId":1,"ticketIds":[1]}'
```

```
HTTP/1.1 409
...
{"timestamp":"2026-11-28T16:51:59.830Z","status":409,"error":"Conflict","message":"seat already held or booked","path":"/bookings/reserve"}
```

```bash
curl -i -X POST $APP/bookings/1/confirm -H 'X-User-Id: ana'
```

```
HTTP/1.1 200
...
{"bookingId":1,"status":"confirmed"}
```

`HTTP/1.1`, not `HTTP/2` as on Render: our load balancer listens on plain HTTP. Use `-i`
(headers) or `| jq` (pretty JSON), not both: jq can't parse the header lines.

A `503` from health means the task is still starting. Its logs:

```bash
aws logs tail /ecs/ticketmaster --since 10m
```

### 5. Look around the console (optional, 10 minutes)

Pick **United States (Ohio)** at the top right. On a global page (Billing, IAM) the region
list is locked; open the service first. Direct links:

- ECS: <https://us-east-2.console.aws.amazon.com/ecs/v2/clusters/ticketmaster/services?region=us-east-2>
  -> Services -> `ticketmaster`: 1 Requested / 1 Running, load balancer targets 1 Healthy,
  "service has reached a steady state". A task's **Environment variables** show `DB_HOST`
  in plain text but `DB_PASSWORD` only as a Secrets Manager ARN.
- RDS: <https://us-east-2.console.aws.amazon.com/rds/home?region=us-east-2#databases:>
  -> `ticketmaster`: Publicly accessible **No**, engine 17.9, encrypted, 7-day backups.
- Target groups: <https://us-east-2.console.aws.amazon.com/ec2/home?region=us-east-2#TargetGroups:>
  -> Targets: one `10.0.x.x:8080`, healthy (from `/actuator/health` every 15 s).
- Security groups: <https://us-east-2.console.aws.amazon.com/ec2/home?region=us-east-2#SecurityGroups:>
  -> alb: 80 from anywhere; app: 8080 from alb only; db: 5432 from app only; redis: 6379 from app only.

Try it: ECS -> Tasks -> select the task -> **Stop**. ECS starts a new one by itself (desired
is 1); health is `503` for about a minute. With `app_count = 2` there would be no gap.

### 6. Deploy a change

After the change is merged to `main` (CI green):

```bash
git pull
```

```bash
docker build --platform linux/arm64 -t ${REPO}:latest .
```

```bash
docker push ${REPO}:latest
```

```bash
aws ecs update-service --cluster ticketmaster --service ticketmaster --force-new-deployment > /dev/null
```

ECS starts a new task, waits for `/actuator/health`, then stops the old one: no downtime. If
the new one never gets healthy, the circuit breaker rolls back to the old one.

### 7. Delete everything (stop the bill)

```bash
terraform -chdir=infra/aws destroy
```

Expected: `Plan: 0 to add, 0 to change, 29 to destroy.` Type `yes`. Our run took 9 minutes
(ECS service 3.5 min to drain, Redis 5 min, Postgres 2 min), then:

```
Destroy complete! Resources: 29 destroyed.
```

All of it is gone, including the data, the image in ECR, the logs and the DB secret. Left:
your IAM user, the budget, and the AWS default VPC (every account has one; leave it). Then
deactivate and delete the access key (IAM -> Users -> Security credentials -> Access keys),
unless you will use it again soon. Check:

```bash
aws sts get-caller-identity
```

Expected after deleting the key: `An error occurred (InvalidClientTokenId)`.

## Security

- Same as Render: **no login** on the app; the URL is a demo only. No load tests against AWS.
- Postgres and Redis are in private subnets and their security groups only accept the app.
- The DB password is created by AWS (`manage_master_user_password`), kept in Secrets
  Manager, and given to the app at start. It is not in git or in the Terraform state.
- The app's security group only accepts traffic from the load balancer.
- **Keep `terraform.tfstate` safe and out of git** (`.gitignore` has it). It lists every
  resource; teams keep it in a locked S3 bucket (see below).
- **Do commit `infra/aws/.terraform.lock.hcl`.** It pins the provider version and its
  checksums, like a package lock file. It holds no secrets.
- **Access keys are passwords.** Never paste them anywhere; delete keys you don't use.
- **HTTP only.** HTTPS needs a domain name; see below.

## What a real company adds (not set up here)

| Add | Why | Cost |
| --- | --- | --- |
| HTTPS: Route 53 domain + ACM certificate on the ALB | encrypt traffic | ~$1-15 / year for a domain; cert free |
| Remote state: S3 bucket with locking | the team shares one state; no two applies at once | cents |
| App in private subnets + NAT gateway | the app has no public IP at all | ~$32 / month |
| CI deploys: GitHub Actions with OIDC (no stored AWS keys) | merge = deploy, like Render | free |
| RDS Multi-AZ, ElastiCache replica | survive a zone going down | doubles those lines |
| Auto scaling on the ECS service | more copies at a flash sale | pay per task |
| WAF + rate limits | block abuse in front of the ALB | ~$5+ / month |
| Elasticsearch: Amazon OpenSearch Service | steps 9-10 in the cloud | ~$25+ / month (smallest) |

## What to understand

- Render and AWS run the **same image with the same env vars**; only who wires the network,
  the load balancer and the secrets differs. On AWS you wire it, so you see each piece.
- Security groups chain the layers: internet -> ALB -> app -> database/Redis. Each layer only
  accepts the one in front of it, so a leaked DB address is still unreachable.
- Terraform makes the setup repeatable and removable: `apply` builds 29 resources the same
  way every time, `destroy` removes all of them, and the bill stops.
