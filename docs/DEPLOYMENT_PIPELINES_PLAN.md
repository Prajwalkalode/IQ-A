# Manual Deployment Pipeline Plan

## Goal

Use manually triggered GitHub Actions workflows to deploy the application while
working and remove its billable infrastructure when it is idle. Optionally
preserve DynamoDB data in S3 before teardown and restore it after redeployment.
Terraform Cloud is not required.

## Current state

- `.github/workflows/validate.yml` already runs lint and tests for all four
  services on pushes and pull requests.
- `terraform/` provisions the DynamoDB tables, four Lambda functions, and four
  API Gateway HTTP APIs, plus a private S3 bucket and CloudFront distribution
  for the static UI. Lambda packages currently start as placeholders.
- Lambda API URLs are available as Terraform outputs. They are public HTTP API
  endpoints with no API Gateway authorizer configured.
- Terraform stores state in the `iq-a-state-bucket` S3 backend with native
  lockfile locking. Local development uses `AWS_PROFILE=iq-a`; GitHub Actions
  uses the deployment user's repository secrets.
- The quiz and submission services call other services using
  `QUESTION_SERVICE_URL` and `QUIZ_SERVICE_URL` environment variables.
- `.github/workflows/deploy-project.yml` is implemented as a manually triggered
  workflow with separate package, Lambda configuration, and deployment steps.
- `.github/workflows/destroy-project.yml` is implemented as a manually
  triggered workflow with an explicit destroy confirmation.
- `.github/workflows/preserve-data.yml` and
  `.github/workflows/reseed-data.yml` implement manual compressed S3 snapshots
  and validated DynamoDB restore operations.
- `.github/workflows/deploy-project.yml` builds the Vite UI with the Terraform
  API endpoint, uploads hashed assets to S3, and invalidates CloudFront.
- Terraform-managed Lambda descriptions identify each service's responsibility
  and are updated during infrastructure apply.

## One-time prerequisites

- [x] Create the `iq-a-state-bucket` outside the disposable project stack.
- [x] Configure the S3 backend with encryption and native lockfile locking.
- [x] Remove the hard-coded AWS provider profile.
- [x] Create a dedicated deployment IAM user and store its access keys in
  GitHub Actions secrets.
- [x] Initialize the S3 backend. The current local state and AWS project
  resources were verified empty, so there was no live state to transfer.
- [ ] Confirm application-level authentication is appropriate for the public
  API Gateway endpoints.

The state bucket must survive `terraform destroy`; it is deployment metadata,
not part of the disposable application infrastructure. Its S3 storage and
requests have a small ongoing cost.

## Workflow 1: Deploy project

Suggested workflow: `.github/workflows/deploy-project.yml`

Trigger it manually with `workflow_dispatch`.

- [x] Run service lint and tests, and validate Terraform formatting and
  configuration by reusing the validation workflow.
- [x] Configure AWS credentials from GitHub Actions secrets.
- [x] Require the `deploy` GitHub Environment for the deployment job.
- [x] Initialize Terraform with the S3 state backend and plan/apply the
  DynamoDB, Lambda, API Gateway, logging, and SSM resources.
- [x] Create standard SSM String parameters from the common API endpoint:
  - `/quiz-app/dev/services/identity/url`
  - `/quiz-app/dev/services/question/url`
  - `/quiz-app/dev/services/quiz/url`
  - `/quiz-app/dev/services/submission/url`
- [x] Provision one common API Gateway and remove per-service API Gateway
  resources from Terraform. The next deployment replaces the existing four
  gateways; no legacy-retention option is provided.
- [x] Package each service for Lambda, configure its application secrets, and
  upload the packages in separate pipeline steps. Each package uses
  `src/handler.handler` as its entry point.
- [x] Provision a private, encrypted S3 bucket and CloudFront distribution
  with origin access control; add the CloudFront origin to API Gateway CORS.
- [x] Build the frontend with the Terraform API endpoint, publish assets with
  cache-aware headers, invalidate CloudFront, and smoke-test the hosted page.
- [x] Output the hosted UI URL and include it in the deployment run summary.
- [x] Offer optional data reseeding during deployment, defaulting to the latest
  completed snapshot while allowing a specific snapshot ID.
- [x] Run post-deployment health checks for every service through the common
  API Gateway and verify each service route rejects unauthenticated requests.
- [ ] Execute the common-gateway and service-to-service smoke checks in AWS.

SSM parameters can be Terraform resources whose values reference the common
API endpoint, so Terraform creates or updates them after the gateway is ready.
API URLs are not secrets and do not need SecureString parameters.

## Service-to-service URL discovery

- [x] Update the quiz and submission service clients to resolve peer URLs from
  their SSM parameters when running in Lambda.
- [x] Keep `QUESTION_SERVICE_URL` and `QUIZ_SERVICE_URL` as local-development
  overrides so local runs and existing tests can continue to use local URLs.
- [x] Cache resolved parameter values in the Lambda process rather than making
  an SSM request for every API call.
- [x] Grant each Lambda role `ssm:GetParameter` only for the endpoint
  parameters it needs.

The deploy workflow also requires `JWT_SECRET` and `INTERNAL_API_KEY` GitHub
Actions secrets. It injects them into Lambda configuration after Terraform
applies the non-secret environment values. It also injects the Terraform-
provisioned `REFRESH_TOKENS_TABLE` name into the identity Lambda; refresh-token
sessions are ephemeral and are not included in data backup/restore workflows.

## Workflow 2: Destroy project

Suggested workflow: `.github/workflows/destroy-project.yml`

Trigger it manually and require an explicit confirmation before destructive
operations.

- [x] Initialize Terraform using the same persistent state backend.
- [x] Show the destroy plan and require selecting `destroy` to confirm.
- [x] Apply the destroy plan for the application stack.
- [x] Offer optional data preservation before applying the destroy plan.
- [x] Disable and wait for CloudFront before destroying the distribution and
  its hosted UI bucket.
- [ ] Verify that DynamoDB tables (including their data), Lambda functions and
  deployed code, API Gateway APIs, logs, SSM endpoint parameters, and hosted
  UI resources are removed.

The state bucket, deployment IAM user, and any separate backup storage must
not be managed by this disposable stack.
The private UI bucket and CloudFront distribution are part of the application
stack and are removed by the confirmed destroy workflow.

## Workflow 3: Preserve data (optional)

Suggested workflow: `.github/workflows/preserve-data.yml`

- [ ] Create the external S3 backup bucket, configure the
  `DYNAMODB_BACKUP_BUCKET` repository variable or secret, and grant the backup
  permissions described below.
- [x] Require confirmation that writes are paused while taking the backup.
- [x] Paginate through each DynamoDB table and write a run-versioned, compressed
  data snapshot to a durable S3 backup location.
- [x] Keep table items out of workflow logs and ordinary build
  artifacts.
- [x] Record the snapshot timestamp and table names so a restore can select the
  intended backup.
- [x] Verify that the uploaded snapshot can be read and parsed.

For a small, idle project, a paginated scan to S3 is a low-cost option. For a
transactionally consistent point-in-time export, evaluate DynamoDB point-in-time
recovery and export costs before enabling them.

The S3 backup bucket is configured through the GitHub repository variable or
secret `DYNAMODB_BACKUP_BUCKET` and must be outside the resources destroyed by
Workflow 2. Objects use S3-managed encryption. S3 storage incurs a small
ongoing cost for retained snapshots.

## Workflow 4: Reseed data (optional)

Suggested workflow: `.github/workflows/reseed-data.yml`

- [x] Require the project infrastructure to exist first; run the
  deploy workflow before restoring.
- [x] Select a specific snapshot; integrated deploy defaults to the latest
  completed snapshot.
- [x] Wait for all DynamoDB tables to become active.
- [x] Validate the snapshot and write items using DynamoDB batch operations,
  respecting batch limits and retrying unprocessed items.
- [x] Report per-table item counts and fail if any table cannot be restored.
- [ ] Smoke-test representative read paths after restore.

Terraform recreates table schemas; the backup contains table items. Restore
validates primary key schemas and upserts records without deleting unrelated
existing items. Keep the snapshot format compatible with the repository's
table key schemas.

## Cost and safety notes

- Destroying the project removes its application resources and stops their
  ongoing usage/storage charges. Retained Terraform state and data backups
  continue to incur S3 storage and request charges.
- API Gateway HTTP APIs and Lambda do not require continuously running
  instances; they are primarily usage-based. DynamoDB table storage and
  CloudWatch log retention can still incur charges while deployed. The hosted
  UI's CloudFront requests and S3 assets also incur usage-based charges.
- Keep the destroy workflow separate from deployment, protect it with a
  confirmation or GitHub environment approval, and serialize Terraform
  operations and data-pipeline runs so lifecycle workflows cannot overlap.
- The deployment IAM user needs infrastructure-management permissions,
  including `iam:PassRole`, state bucket access, and SSM parameter management.
  It also needs CloudFront distribution and origin-access-control management
  (including `cloudfront:CreateOriginAccessControl`), invalidation
  permissions, and S3 bucket configuration/object access for the UI assets.
  Its access keys are long-lived; use a dedicated user, store keys only in
  GitHub Actions secrets, and rotate them. Backup and restore permissions can
  be limited to `dynamodb:DescribeTable`, `dynamodb:Scan`, and
  `dynamodb:BatchWriteItem` on the five project tables, plus `s3:GetObject` and
  `s3:PutObject` under `snapshots/*` in the external backup bucket. Larger
  multipart snapshots also require `s3:AbortMultipartUpload` and
  `s3:ListMultipartUploadParts`. Integrated deployment also needs
  `s3:ListBucket` on the backup bucket restricted to the `snapshots/` prefix to
  select the latest completed snapshot.

## Completion criteria

- [ ] A manual deploy validates, applies infrastructure, updates SSM URLs,
  deploys all four services, and passes smoke tests.
- [ ] A manual destroy removes the project stack but preserves Terraform state
  and any requested data backups.
- [ ] Optional preserve and reseed workflows round-trip records for every
  DynamoDB table.
- [ ] Repeated deploy/destroy cycles work without relying on a runner's local
  files or manually copying API URLs.
