# IQ-A
Institute Quiz - Application

## Terraform

The AWS Terraform root in `terraform/aws/` provisions DynamoDB tables, ECR
repositories, Lambda functions, and an API Gateway HTTP API for the identity,
question, quiz, and submission services. Service Lambdas use Lambda-compatible
container images. It also hosts the compiled React UI in a private S3 bucket
served through CloudFront. The separate Azure root in `terraform/azure/`
provisions the private answer-key Blob container. The AWS root requires
Terraform 1.11 or newer and the AWS provider 6.x.

Terraform state is stored in the `iq-a-state-bucket` S3 bucket at
`iq-a/terraform.tfstate`, with S3 lockfile locking enabled. Keep this bucket
outside the disposable project stack so it survives `terraform destroy`.
Terraform uses the standard AWS credential provider chain. For local
development, set `AWS_PROFILE=iq-a`.

```powershell
cd terraform\aws
terraform init
```

Use the manually triggered **Deploy project** workflow to build, scan, and push
the four immutable images before Terraform creates or updates the image-based
Lambda functions. Direct `terraform apply` requires all four images to already
exist in ECR and a `container_image_tag` in the
`sha-<40-character-commit>-<run-number>-<run-attempt>` format. Terraform
outputs `container_image_push_policy_arn`, a least-privilege policy for
publishing to the four repositories; attach it to the deployment identity
after the initial infrastructure deployment. The deployment identity still
needs the Terraform, Lambda, API Gateway, DynamoDB, S3, CloudFront, and IAM
permissions described below.

To remove the application stack, including its ECR repositories, DynamoDB
tables, and hosted UI:

```powershell
cd terraform\aws
$imageTag = "sha-$(git rev-parse HEAD)-1-1"
terraform destroy -var="container_image_tag=$imageTag"
```

This destroys the application stack, including its tables and data, UI bucket,
and CloudFront distribution. It does not delete the separate Terraform state
bucket or the external DynamoDB backup bucket. This command operates on the
AWS root only; use the GitHub Actions destroy workflow to remove the full
AWS-and-Azure stack.

The AWS root configuration defaults `project_name` to `quiz-app` and
`environment` to `dev`; the AWS region is `ap-south-1`.

The manually triggered GitHub Actions workflow in
`.github/workflows/deploy-project.yml` validates the project, builds and scans
the four Lambda container images, then runs dependent deployment jobs in order:
AWS infrastructure and services, Azure Blob infrastructure, and finally the
frontend. A failed stage prevents the next stage from starting. It publishes
immutable ECR tags, smoke-tests the API and hosted frontend, and deploys only
image-based Lambdas.
If service deployment or API smoke checks fail, it restores the previous images
when a complete set is available; otherwise it reports that automatic rollback
is unavailable. Its run summary shows the CloudFront URL. Applying the updated
Terraform removes the four ZIP handler-only functions; service data is
unaffected.
Configure these GitHub Actions secrets:

- `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` for the deployment IAM user.
- `JWT_SECRET` and `INTERNAL_API_KEY` for application authentication.
- `AWS_ANS_ENCRYPTION_KEY`, `AWS_ANS_SIGNING_KEY`, and
  `AWS_ANS_SIGNING_KEY_PASSPHRASE` for the answer-key OpenPGP material described
  below. Add all three as GitHub Actions secrets, not repository variables.
- `AZURE_CREDENTIALS` as the Azure service-principal JSON accepted by
  `azure/login`, containing `clientId`, `clientSecret`, `subscriptionId`, and
  `tenantId`. Set the optional repository variable `AZURE_LOCATION` to select
  the Azure region (defaults to `centralindia`).

Azure Terraform in `terraform/azure/` creates a dedicated storage account and a
private `answer-keys` container inside the pre-created
`quiz-app-dev-answer-keys` resource group. Its independent state is stored in
the AWS state bucket at `iq-a/azure-answer-keys.tfstate`. The Azure stage creates
an HTTPS-only SAS limited to creating and writing blobs, then stores the URL as
a SecureString at
`/quiz-app/dev/integrations/answer-key/azure-blob-container-sas-url` in AWS SSM.
The AzureRM provider does not automatically register resource providers;
`Microsoft.Storage` must already be registered in the subscription. This avoids
requiring the deployment service principal to register unrelated providers.
Create the resource group before the first deployment and grant the service
principal Contributor access scoped to that group.
The SAS expires after one year and is refreshed on each deployment; redeploy
before it expires if the pipeline has been idle for an extended period. During
AWS deployment, the pipeline writes the three answer-key Actions secrets to
SSM as SecureStrings:

| GitHub Actions secret | SSM parameter | Expected key material |
| --- | --- | --- |
| `AWS_ANS_SIGNING_KEY` | `/quiz-app/dev/integrations/answer-key/signing-private-key` | Passphrase-protected ASCII-armored OpenPGP Ed25519 signing private key |
| `AWS_ANS_SIGNING_KEY_PASSPHRASE` | `/quiz-app/dev/integrations/answer-key/signing-passphrase` | Passphrase for the signing private key |
| `AWS_ANS_ENCRYPTION_KEY` | `/quiz-app/dev/integrations/answer-key/azure-encryption-public-key` | ASCII-armored OpenPGP Curve25519 public key belonging to Azure |

The `AWS_ANS_ENCRYPTION_KEY` name means this public key is stored in AWS; it
must be Azure's public key so AWS can encrypt answer keys for Azure. Keep the
matching encryption private key in Azure, and share AWS's signing public key
with Azure for signature verification.

The quiz Lambda reads these and the SAS parameter as SecureStrings. Its IAM
policy permits KMS decryption only through SSM and only for its configured
parameter ARNs.

The deployment IAM user also needs CloudFront distribution and origin-access
control permissions, including `cloudfront:CreateOriginAccessControl`, plus
invalidation permissions and S3 bucket configuration/object upload/delete
permissions for the Terraform-managed UI bucket, SQS queue management and
Lambda event-source mapping permissions for answer-key delivery, and
`ssm:PutParameter` plus KMS encryption permission for the answer-key
SecureStrings. The first
deployment also needs permission to create the ECR repositories and their
policies; thereafter the published ECR push policy can be attached to the
deployment identity for scoped image publishing. The Azure service principal
needs Contributor access on the pre-created answer-key resource group to create
the storage account and list its key for the scoped SAS; `Microsoft.Storage`
must be registered before running the pipeline. Prefer a dedicated,
least-privilege deployment identity.
The UI bucket is a third, Terraform-managed bucket; it is created when the
manual deployment workflow is run. The state and external backup buckets remain
separate and survive project destruction.

Static AWS access keys are long-lived credentials. Keep the deployment user
dedicated to this repository and rotate its keys periodically.

The manually triggered `.github/workflows/destroy-project.yml` workflow
requires selecting `destroy` to confirm removal. After confirming credentials
and optionally backing up DynamoDB data, it destroys resources in order:
frontend, Azure Blob storage, then the remaining AWS infrastructure. A failed
stage prevents the next stage from running. The Azure stage deletes the
Terraform-managed storage account and container, including answer-key blobs;
the pre-created Azure resource group is retained. The optional backup covers
DynamoDB only, not Azure blobs. The separate Terraform state and external
DynamoDB backup buckets are retained. Make `AZURE_CREDENTIALS` available to
the GitHub `destroy` environment, and configure that environment with any
desired branch restrictions or approval requirements.

## Local Docker Compose

The root `compose.yaml` builds and runs all four services using their
Lambda-compatible images, with `local-server.js` as the local entry point.
Install Docker Desktop, then in PowerShell:

```powershell
Copy-Item compose.env.example compose.env
# Edit compose.env: set AWS_PROFILE, AWS_CONFIG_DIR, and local-only secrets.
# For an SSO profile, authenticate first: aws sso login --profile <profile>
docker compose --env-file compose.env up --build --pull always -d
docker compose --env-file compose.env ps
```

Set `AWS_CONFIG_DIR` to the host AWS configuration directory (for example
`C:/Users/<you>/.aws`) and `AWS_PROFILE` to a profile with access to the
development DynamoDB tables named in `compose.env`. Compose mounts that
directory read-only; it does not start a local DynamoDB emulator and requests
will use the configured AWS account. Keep it pointed at development data.
Local Compose runs the HTTP API only; answer-key signing, queueing, and Blob
delivery are handled by the deployed Lambda event sources.
The services bind only to localhost on ports 4001–4004 and have `/health`
checks. Stop the stack with `docker compose --env-file compose.env down`.

## DynamoDB backup and restore

The manually triggered `Preserve data` and `Reseed data` workflows save and
restore the six application-data DynamoDB tables: users, organization groups,
questions, quiz sessions, quiz assignments, and submissions. Encrypted answer
keys are not stored in DynamoDB or included in these snapshots; Azure Blob holds
the durable answer-key objects. Refresh-token sessions are ephemeral and are
not backed up. Older snapshots containing the retired answer-key table remain
valid, but that table's records are intentionally ignored on restore. Before
deploying the change, ensure any pending answer-key deliveries in the old table
have been resolved; Terraform will remove that table. Older snapshots made
before the organization-groups table was added also remain restorable. Before
using the workflows:

- Create a separate S3 bucket that is not managed by the project Terraform
  stack, then set the GitHub repository variable `DYNAMODB_BACKUP_BUCKET` to
  its name. The bucket must be in `ap-south-1`. Keep it even when destroying
  the application infrastructure. If it was added as a GitHub Actions secret
  instead, the workflows also accept it there; the bucket name itself is not
  sensitive.
- Ensure the AWS deployment user can describe and scan all six DynamoDB
  tables, batch-write items to those tables, and get/put objects under
  `snapshots/*` in the backup bucket. Grant `s3:ListBucket` on the bucket
  restricted to the `snapshots/` prefix so the integrated deploy workflow can
  find the newest completed snapshot. Multipart upload permissions
  (`s3:AbortMultipartUpload` and `s3:ListMultipartUploadParts`) are also needed
  for larger compressed snapshots.
- Pause application writes before running `Preserve data`, then select `yes`
  in its confirmation input. The workflow performs consistent paginated scans
  and records a snapshot ID in the run summary. A scan is not a transactionally
  consistent point-in-time export; writes must remain paused for the scan.
- Deploy the project before running `Reseed data`. Provide the snapshot ID from
  the successful backup run and select `restore`. Restore validates the
  snapshot and table key schemas, retries unprocessed batches, and reports
  counts without logging table contents.
- `Deploy project` has an optional **Reseed data** checkbox. When selected, it
  restores the latest completed backup by default; set `snapshot_id` to a
  specific run-based snapshot ID to restore another one. If unchecked, deploy
  does not restore data. Newly created tables are blank, while existing table
  contents are left untouched.
- `Destroy project` has an optional **Preserve data** checkbox. When selected,
  it backs up all six tables before applying the Terraform destroy plan. Pause
  application writes and confirm that in the workflow input; a failed backup
  prevents destruction.

Snapshots are gzip-compressed, identified by unique run-based IDs, and uploaded
with S3 server-side encryption. Restore upserts snapshot items: matching keys
are overwritten and other existing items are left untouched. It does not clear
tables. Store backups in a bucket with appropriate access controls and
retention; S3 storage and requests can incur charges.

## Quiz service

The quiz service uses the quiz sessions and assignments DynamoDB tables
provisioned by Terraform. Quiz-session stream events generate signed, encrypted
answer keys and enqueue them in SQS; the SQS-triggered Lambda uploads each
version as an Azure Blob object. The encrypted payload is never stored in a
DynamoDB table. Configure `AWS_REGION`, `QUIZ_SESSIONS_TABLE`, and
`QUIZ_ASSIGNMENTS_TABLE` for the service. Terraform sets
`ANSWER_KEY_DELIVERY_QUEUE_URL` on the Lambda; its queue URL is available with
`terraform -chdir=terraform\aws output -raw quiz_answer_key_delivery_queue_url`.
The local Compose API server does not consume DynamoDB Streams or SQS events.
The default table names are `quiz-app-dev-quiz-sessions` and
`quiz-app-dev-quiz-assignments`.

The AWS SDK uses its default credential provider chain. For local development,
set `AWS_PROFILE` to the profile that has access to these tables. The deployed
Lambda also needs access to the answer-key SSM SecureStrings and associated KMS
decryption.

## Question service

The question service uses the DynamoDB table provisioned by the Terraform
question module. Configure `AWS_REGION` and `QUESTIONS_TABLE` in the service
environment. With the default Terraform variables, the table name is
`quiz-app-dev-questions`. The AWS SDK uses its default credential provider
chain; set `AWS_PROFILE` for local development.

## Submission service

The submission service uses the DynamoDB table provisioned by the Terraform
submission module. Configure `AWS_REGION` and `SUBMISSIONS_TABLE` in the
service environment. With the default Terraform variables, the table name is
`quiz-app-dev-submissions`. The AWS SDK uses its default credential provider
chain; set `AWS_PROFILE` for local development.

## Identity service

The identity service uses DynamoDB tables provisioned by the Terraform
identity module. Configure `AWS_REGION`, `USERS_TABLE`, `REFRESH_TOKENS_TABLE`,
`ORGANIZATIONS_TABLE`, and `ORGANIZATION_GROUPS_TABLE` in the service
environment. With the default Terraform variables, these tables are
`quiz-app-dev-users`, `quiz-app-dev-refresh-tokens`,
`quiz-app-dev-organizations`, and `quiz-app-dev-organization-groups`. The AWS
SDK uses its default credential provider chain; copy
`services/identity-service/.env.example` to `.env` and set `AWS_PROFILE` for
local development.

The identity API issues a one-hour JWT access token and a rotating refresh
credential with a 30-day absolute lifetime. `POST /auth/refresh` atomically
rotates the refresh credential and returns a fresh access/refresh pair;
replayed, unknown, and expired credentials are rejected. `POST /auth/logout`
revokes a refresh credential. Refresh tokens are opaque, stored only as hashes
in DynamoDB, and returned in JSON, so clients must treat them as secrets. The
frontend can offer an extension before access-token expiry; if declined, it
should revoke the refresh credential, let the access token expire, clear local
credentials, and prompt for sign-in. Logout revokes refresh access, while an
already-issued access token remains valid until its one-hour expiry. Refresh
sessions are ephemeral and intentionally excluded from application data
backups. Refresh credentials are single-use, so the frontend must serialize
refresh attempts and replace both returned tokens together.

## Running services on AWS Lambda

Each service exports an API Gateway-compatible Lambda handler from
`src/handler.js`. Its Dockerfile uses the AWS Lambda Node.js 26 base image and
sets `src/handler.handler` as the image command. For local development,
`compose.yaml` overrides the entry point to run the Express app from
`local-server.js`.

Terraform provisions only four image-based Lambda functions, named with a
`-container` suffix, and routes the common API to them. It provisions
encrypted, immutable ECR repositories, scans images on push, and retains up to
30 `sha-` deployment tags per repository. The deploy workflow injects
application secrets directly into Lambda after Terraform applies, without
storing those values in Terraform state. The functions have CloudWatch Logs
access and DynamoDB access limited to their service tables. The quiz and
submission functions have narrowly scoped SSM access to the service URL
parameters they need; the quiz function also has SSM-mediated KMS decryption
access for its configured answer-key parameters. Failed deployments roll back
only when all four previous image tags were captured; there is no ZIP-handler
fallback. Terraform temporarily retains the archive provider to remove the old
ZIP placeholder package data from state during migration.

Terraform provisions one common API Gateway HTTP API and routes the existing
`/auth`, `/questions`, `/quiz`, and `/submissions` paths directly to their
service Lambdas using payload format 2.0. Use
`terraform -chdir=terraform\aws output -raw api_endpoint` for the shared base
URL; application route paths remain unchanged.
`/health/{identity|question|quiz|submission}` checks each routed Lambda, while
`/health` checks identity through the common gateway. Quiz and submission call
Question and Quiz over the common gateway using their existing SSM-discovered
base URL and internal API key. The next Terraform deployment replaces the four
existing public gateways with this single gateway; there is no legacy-gateway
retention option. Terraform stores the common URL in all four existing service
URL SSM parameters. Quiz and submission continue resolving peer URLs from SSM
and use their existing paths. Local URL environment variables such as
`QUESTION_SERVICE_URL` and `QUIZ_SERVICE_URL` still override SSM for tests and
local development.

## API reference

The OpenAPI 3.0 specification for all services is in
[docs/openapi.yaml](./docs/openapi.yaml). Replace its server URL with the
Terraform `api_endpoint` output before using Swagger UI or another OpenAPI
client.

## Frontend

The React and JavaScript frontend is in `ui/`, scaffolded with Vite. The
responsive landing page is split into reusable sections and pages. Organization
sign-up creates an organization and its first `org_admin` through
`POST /auth/organization-signup`; organization administrators and managers
provision student accounts through `POST /auth/students`, with organization
scope derived from their authenticated account; product admins must provide
the organization ID. There is no public student self-signup endpoint.
Organization signup does not yet verify control of the submitted email domain,
so registrants must only claim domains
they are authorized to manage; domain ownership verification is deferred
beyond the current 1.3 hardening scope. Students can sign in with their email and
password, see assigned tests, start/resume and submit them, view their profile,
and log out. Assigned
tests and Test history open
dedicated full-page views with their records in tables. The Results card stays
on the dashboard and shows submissions from the last 24 hours, with scores only
when the teacher enables score visibility. If there are no recent attempts, it
shows “No tests attempted recently.” Test history retains completed attempt
records with submitted time, 60%-passing outcome, revealed score, and assigning
teacher name resolved from Identity; emails are not shown as a substitute. Login uses
`POST /auth/login`; the authenticated `GET /auth/profile` endpoint supplies
the role and display name. A temporary Forgot password flow checks whether
an account email exists, then lets the account holder enter a new password;
it has no phone/email verification and must be replaced by secure verification
before production use. Teachers can also sign in and see a separate dashboard.
Teachers can create questions by selecting an existing subject or
entering a new subject, then adding a prompt, two to six answer choices, and
the correct answer. Subjects are derived from question topics already stored in
the question database through the authenticated `GET /questions/subjects`
route; a newly entered subject is persisted with its first question through
`POST /questions`. Teachers can also select a stored subject and browse its
questions, answer choices, correct answers, creator names, and creation dates
in a paginated table. Creator names are captured from signed-in account data;
older questions without a saved name show the current teacher's profile name
when available, otherwise “Name unavailable.” Teachers can create quizzes
with a unique ID, question count, subject, and optional score visibility, then
select questions from that subject. The **Manage quizzes** page lists only
quizzes created by the signed-in teacher, supports changing score visibility,
active state, and selected questions, and assigns quizzes to selected
registered students or organization-scoped student groups. It also provides
live quiz-ID search and shows the five most recently created quizzes when no
search is entered. Teachers can open
**Track quiz progress** from their dashboard or **View progress** on a quiz card
to review attempts, scores, percentages, submission times, and passed/failed
status for each student. The quiz service verifies each recipient with Identity
before assignment. Updating selected questions also updates every existing
assignment snapshot, including started and completed attempts. Both the roster
and group-based assignment are scoped to the signed-in teacher's organization;
teachers without an organization scope cannot access a global student roster.
Students see their assigned tests on the
dashboard and can start, resume, answer, and submit them. Scores appear only
when the teacher enables score visibility.
Teacher accounts created through
`POST /auth/teachers` require gender (`male`, `female`, `other`, or
`prefer_not_to_say`); the profile returns it when recorded. Teacher greetings
use Sir/Ma'am for male/female and a neutral greeting otherwise. Logout revokes
the refresh token through `POST /auth/logout`. Successful organization signup
automatically signs the first org admin in and opens the organization dashboard.
API failures are shown as user-friendly messages rather than raw server error details.

```powershell
# From the repository root, copy the current API endpoint:
terraform -chdir=terraform\aws output -raw api_endpoint
# After the manual deployment workflow creates the hosted frontend:
terraform -chdir=terraform\aws output -raw ui_url

cd ui
npm install
# Paste the endpoint into VITE_API_BASE_URL in .env.
npm run dev
```

The ignored `ui/.env` needs the API base URL; default auth paths are centralized
in `ui/src/config.js`, with optional path overrides documented in
`ui/.env.example`. The deployment workflow reads the current API base URL from
Terraform and supplies it to the frontend build, so the hosted UI does not
depend on a developer's ignored `.env` file. After recreating API Gateway,
update only `VITE_API_BASE_URL` for local development; redeploy to refresh the
hosted bundle. VITE variables are public browser configuration; do not put
secrets in them.

The access token stays in application memory. The refresh token is held in
`sessionStorage` and rotated through `POST /auth/refresh` after a page reload,
so the session survives refreshes in the same tab but not a new browser session.
Logging out revokes the refresh token and clears it from tab storage. The
refresh token is readable by same-origin JavaScript; an HttpOnly-cookie design
remains a possible future improvement. The user-consented session-extension
flow can renew the session before access-token expiry.

Run `npm test`, `npm run build`, and `npm run lint` from `ui/` to verify the frontend.
The common API's `cors_allowed_origins` Terraform variable defaults to the two
local Vite origins; Terraform also adds the CloudFront UI origin automatically.
The hosted UI uses a default CloudFront domain, so no custom domain or ACM
certificate is required. CloudFront requests and S3 asset storage incur
usage-based charges while the hosted stack is deployed.
Deploy the current Identity, Quiz, and Submission service packages and apply
Terraform before using roster, quiz-management, or student-assignment features
against AWS. Apply the new role/email and student-assignment DynamoDB indexes
before deploying the corresponding service code.

## Organization domains and tenant data

Organizations have a unique, normalized email domain (for example,
`example.edu`). Product admins set it when creating an organization, or the
first org admin supplies it during self-signup; a domain can be assigned only
once and cannot later be changed. Organization account forms
ask for the email prefix and display the fixed `@domain` suffix. Identity
validates the complete address when provisioning an organization admin,
manager, teacher, or student. Existing accounts keep their current email
addresses.

Organization membership is enforced across question, quiz, assignment, and
submission access. Organization admins can manage academic data only within
their organization and can list, create, edit, reset passwords for, and delete
organization-manager, teacher, and student accounts there. Organization
managers can list, create, edit, reset passwords for, and delete teacher and
student accounts in their organization, but cannot manage administrators,
questions, quizzes, or submissions. Teachers retain their quiz ownership
restrictions. Internal service requests carry the owning
organization's scope.

The user confirmed that unlinked records were removed from the current
environment and fresh users were created with organization links, so a
legacy-record mapping migration is not needed there. Unscoped records present
in older backups are still not automatically assigned to an organization and
must remain unavailable to organization accounts unless a migration is
explicitly planned.

## Roles and UI

The current 1.3 role policy is:

- `admin`: one product-wide administrator who creates organization admins.
- `org_admin`: academic data access and full account CRUD within one
  organization, including viewing its profile and updating its name; can create,
  rename, and delete student groups and manage their membership. The product
  admin controls the locked email domain and organization status.
- `org_manager`: full CRUD for teacher/student accounts within one organization,
  and can create/rename student groups and manage their membership; cannot
  delete groups or manage questions, quizzes, submissions, organization-admin,
  or org-manager accounts.
- `teacher`: create/manage questions and quizzes, create student groups, and
  add/remove students in groups; cannot rename or delete groups.
- `student`: take tests and view their own results.

Organization accounts are provisioned by the product admin or organization
staff using the organization's locked email domain. The UI provides product
admin, organization admin, and organization manager dashboard experiences.
Accounts provisioned by an administrator or manager use a temporary password
and are required to choose a new one at first sign-in. The temporary-password
token cannot access application APIs until the change succeeds; the user must
confirm the current password to replace it. Administrator-initiated password
resets require the user to change it at their next sign-in. The self-service
Forgot password page remains a separate, unverified recovery flow and is not
suitable as a production security control.
Teachers manage groups from a dedicated dashboard card, separate from quiz
management, and can assign active quizzes to one or more student groups. The
Quiz service resolves current group membership through an authenticated
internal Identity endpoint and creates the existing per-student assignment records.
Individual assignment remains available. Adding a member does not retroactively
assign previously assigned group quizzes, and removing a member preserves
existing attempts. Secure account recovery and a reviewed process for mapping
unscoped legacy academic records remain future follow-up.

## Current and proposed service architecture

The current backend consists of four domain services—identity, question, quiz,
and submission—routed through one common API Gateway using distinct route
prefixes. Future service decomposition should preserve that public entry point.
Within those services, Express route registrations are grouped into feature
modules for authentication, organization/account administration, question
operations, quiz definitions/assignments/sessions, and submission workflows.
This is code organization only: the four Lambda deployments, route prefixes,
API behavior, and data ownership remain unchanged.
Cognito remains a possible long-term identity provider, but is deferred while
the first UI uses the existing Identity service. A common public gateway does
not rule out separate protected internal service endpoints; current
Question/Quiz/Submission calls remain protected by the internal API key through
the common gateway. Review whether to retain that mechanism or move internal
traffic to a private channel before further service decomposition. In the
proposed cross-cloud flow, AWS Submission accepts and persists
answers in S3 with processing metadata in DynamoDB, then sends an event through
Kafka to Azure. An ingestion worker stores the still-encrypted payload in Blob
Storage; Azure NestJS services decrypt submissions, validate/score, encrypt
feedback, and transport it back through Kafka. AI generates feedback from
deterministic evaluation results. AWS verifies/decrypts the feedback and stores
it in DynamoDB; a separate AWS GET service behind the common gateway serves it
to the authenticated student. This plan has four asymmetric key pairs (AWS
signing and encryption; Azure signing and encryption), with private keys kept
in their owning cloud. Key format, managed broker, AI runtime, and event
contracts remain open. This is planning only; no service or gateway
implementation has changed for the proposed cross-cloud flow. See the
candidate boundaries and design gates in
[docs/PROJECT_ROADMAP.md](./docs/PROJECT_ROADMAP.md).

## Version history

- **1.0 - Complete:** Four local services using MongoDB/Mongoose.
- **1.1 - Core implementation complete:** DynamoDB, Lambda/API Gateway,
  Terraform deployment, and data preservation/reseed workflows. Lifecycle
  verification remains tracked in the roadmap; contribution guidance keeps
  the README and roadmap synchronized.
- **1.2 - Complete:** Built usable React UI slices for the currently
  implemented backend, using the existing Identity service; Cognito,
  organization-scoped groups, and Lambda container images are deferred. Teachers
  can manage only their own quizzes, edit settings/questions, and assign to
  registered students with server-side recipient verification; students can
  discover and submit their assigned quizzes.
  The student roster is deployment-wide until organization/group membership is
  implemented. Lambda and CI are configured for Node.js 26;
  all service test and lint suites pass on Node.js 26.15.0, and
  Lambda handlers now use promise-based signatures required by Node.js 24+.
  The initial callback-handler issue is resolved; the latest deployment and
  common-gateway smoke tests passed, and all four live Lambdas run `nodejs26.x`.
  Terraform 1.11.4 formatting/init/validation pass with the updated provider
  lockfile. The modular responsive frontend initially offered temporary
  student signup, email/password sign-in, an assigned-quiz student dashboard,
  profile
  details, and logout through the Identity API; 1.3 replaces public student
  signup with organization onboarding. The UI keeps tokens in memory pending the user-consented
  session-extension flow. The identity API supports hashed, rotating refresh
  credentials so the future UI can extend an active one-hour session without
  asking for credentials again. The refresh-token table and updated Lambda are
  deployed; live signup/login, authenticated identity lookup, refresh rotation,
  replay rejection, logout, and refresh-session deletion have been verified.
  The codebase is split into focused frontend components and backend
  credential, presentation, validation, response, and scoring modules.
  Redux Toolkit and React Redux now manage shared app state: authentication,
  restored session, current page, and quiz drafts. Page-local loading and form
  state remains in React components.
  The frontend uses JavaScript/JSX with Vite; TypeScript sources and tooling
  were removed, and the UI build and lint pass.
  Teacher sign-in routes to a separate dashboard with quiz management,
  question-bank tools, and a student roster selector; teacher profiles
  support gender-based greetings with a neutral fallback. The access token
  remains in memory while the rotating refresh token is kept in per-tab
  `sessionStorage` to restore the session after reload. API errors are mapped
  to safe, user-friendly messages.
- **1.3 - In progress:** Organization setup and scoped roles, student groups
  and group-based assignment, optional CSV question import, and question
  tagging/search are implemented. Docker migration is the only remaining 1.3
  implementation. Supporting operations are not tracked as remaining 1.3
  work. Organization-domain ownership verification is deferred to future
  work. The existing Identity service remains the authentication boundary;
  provider migration is not a current 1.3 requirement.
  Lambda-compatible Dockerfiles, local Compose, Terraform ECR/image-Lambda
  support, and CI build/scan/deploy workflows are implemented. Terraform now
  provisions only image-based Lambdas, not ZIP handler placeholders. The
  Dockerfiles now update Amazon Linux packages from the latest AL2023 release
  and remove the
  bundled npm build tool after installing production dependencies; CI image
  vulnerability validation now passes. CI and deploy builds disable BuildKit
  provenance/SBOM attestations and load single-platform images for Lambda
  compatibility. The first AWS attempt was rejected for an unsupported image
  manifest. Deployment, health, image rollback, and quiz-flow verification
  remain pending.
  The frontend/backend API and dead-code audit removed browser-unused legacy
  endpoints, orphaned handlers, an unused repository lookup and UI role helpers,
  and unreferenced starter assets; health checks and service-to-service routes
  remain.
  The 1.3 role model gives the product `admin` platform-wide setup authority,
  `org_admin` full authority inside one organization, `org_manager` teacher/
  student account management, `teacher` question/quiz management, and `student`
  test-taking/result access.
  The product-admin frontend dashboard is now scaffolded with organization setup,
  organization management, and organization-admin provisioning cards. The
  backend now supports product-admin organization CRUD and organization-admin
  create/list/update/delete operations. The frontend connects these APIs through
  inline organization and organization-admin panels.
  Dedicated organization-admin and organization-manager dashboards are also
  available with role-specific account management. Organization admins can
  list, create, edit, reset passwords for, and delete organization-manager,
  teacher, and student accounts within their organization. Organization
  managers can list, create, edit, reset passwords for, and delete teacher and
  student accounts, but cannot manage organization admins or managers.
  The organization-admin dashboard's organization profile panel displays the
  organization ID, locked email domain, and status; org admins can update the
  organization name only.
  The homepage now supports self-service organization signup, which atomically
  creates the organization, reserves its unique domain, and creates the
  registrant as the first org admin. Public student signup is disabled, while
  existing students can still sign in and organization admins can provision
  student accounts. Domain ownership verification is deferred to future work.
  Organization admins and managers create students without submitting an
  organization ID; the API derives it from the
  authenticated account, while product-admin requests still require an ID.
  Administrator- and manager-provisioned accounts must change their temporary
  password at first sign-in. That token is blocked from application APIs until
  the change succeeds; admin-initiated password resets enforce the same
  next-login requirement. Self-service password recovery remains an unverified
  flow.
  Frontend pages display “Institute Quiz - Application Version 1.3” in the
  bottom-right corner.
  The Product Admin can search organizations by name or ID, page through five
  results at a time, and search for an organization when provisioning admins.
  CI runs lint checks for all four backend services; the Identity service lint
  failure in the organization-create route has been fixed.
  Non-forced `npm audit fix` updates were applied to all four service lockfiles;
  all service tests and lint pass. Production dependency audits report no
  vulnerabilities. Full audits still report two moderate dev-only findings
  through `nodemon`/`minimatch`; clearing them requires a forced `nodemon`
  downgrade that was not applied.
  Organization admins, managers, and teachers can create organization-scoped
  student groups and manage membership. Managers and organization admins can
  rename groups; only organization admins can delete them. Teachers can assign
  quizzes to groups, creating assignments for current registered members.
  Membership additions affect later group assignments only; removals and group
  deletion do not revoke existing student assignments. Identity and Quiz route/
  repository tests plus UI tests, lint, and build pass for this feature.
  Quiz question edits now persist a versioned target snapshot and reconcile
  assignment updates idempotently. If a partial failure occurs, an authorized
  quiz manager can retry synchronization with an empty
  `PATCH /quiz/{quizId}`; starting a stale assignment repairs it before
  returning the questions.
  Organizations now have unique locked email domains; account-provisioning
  forms collect only the local part and Identity enforces the full domain.
  Question, quiz, assignment, and submission access is organization-scoped.
  Existing account emails are preserved. The current environment's unlinked
  records were removed and users recreated with organization links, so legacy
  mapping is not needed there; unscoped records in older backups remain
  unavailable to organization roles unless explicitly migrated. Focused
  service tests and all four service lint suites pass; UI lint, tests, and
  production build also pass. Group-based quiz assignment is a separate
  workstream from organization-role setup and is implemented. Question tagging
  and search are available in the question bank and quiz question pickers.
  Tags are optional and hidden until teachers open a question's tagging panel;
  creators and organization admins can remove them, and teachers can filter by
  any/all selected tags or search question text. Product admins cannot access
  question management or tags. Quiz creation retains its quiz-details-first
  flow. CSV upload is optional: teachers can continue to the question bank
  without a file, or download a template and import validated questions before
  selection. CSV validation reports row-level errors, and batch imports are
  all-or-nothing. Duplicate text within a CSV is rejected; matching questions
  already in the bank are not currently deduplicated.
- **1.4 - In progress:** Implemented live account-email availability and
  first-login password-match feedback, clearer new-subject selection, unified
  student/group assignment search, browser Back/Forward navigation, and the
  UI version label update. Password confirmation feedback is now available on
  organization signup and password reset, with show/hide controls on password
  inputs. Backend route handlers are organized into feature modules within
  the same four services; deployments and API contracts are unchanged.
  Teacher-created quizzes now produce versioned, PGP-signed and encrypted
  answer keys; quiz-session stream events enqueue them to SQS for asynchronous
  Azure Blob upload using SSM-managed configuration. Encrypted payloads are no
  longer stored in DynamoDB. The deployment pipeline now gates AWS,
  Azure Blob, and frontend deployment as sequential stages. Azure infrastructure
  deployment is verified; end-to-end answer-key delivery and the separate
  cross-cloud submission evaluation and feedback flow remain pending. The
  confirmed destroy workflow removes frontend, Azure Blob storage, and then
  remaining AWS resources in order; it retains the manually managed Azure
  resource group and does not back up Azure blobs. Raw submissions and feedback
  stay AWS-owned. Quiz-service lint and all 32 Quiz tests, including answer-key
  queue handling, pass. See the roadmap for details.
- **1.5+ - Optional learning tracks:** Python/RAG, AI-assisted question review
  and feedback, and bounded ECS/Kubernetes experiments. Bulk account
  provisioning and exceptional post-deadline attempts are deferred.
  Browser-based AI proctoring remains a last-stage, consent-based experiment:
  media stays in-browser, only disclosed minimal flags may leave the device,
  and a teacher reviews flags before any action.
- **Proposed architecture update:** Break down the current four services into
  single-function capabilities. The common API Gateway is now implemented in
  Terraform and replaces the four separate public gateways on the next
  deployment. Review current service interactions, boundaries, and internal
  communication before further service decomposition.

Detailed progress is tracked in [docs/PROJECT_ROADMAP.md](./docs/PROJECT_ROADMAP.md).
Repository Copilot instructions in
[.github/copilot-instructions.md](./.github/copilot-instructions.md) require
updating both this README and the roadmap in the same change set.

The existing four services remain the core application. New application
services will be added only when a distinct feature or scaling need justifies
them; ECR, ECS, Kafka, and Azure are infrastructure or optional integration
choices, not automatic additions to the service list.
