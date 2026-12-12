# IQ-A Project Roadmap

This document tracks completed milestones and planned work by development
version. Update the checkboxes as work is implemented and verified. It records
the current plan, not a promise that every future item will ship in a specific
release.

## Version history

The summaries below are based on the merged history of `developing/1.0` and
`developing/1.1`:

- `developing/1.0` snapshot: `c65f220` (2026-10-24)
- `developing/1.1` snapshot: `74799f6` (2026-11-26)

## Technology adoption principles

- Add a technology to solve a project need or complete a bounded learning
  exercise; do not rewrite working services just to use a new framework.
- Keep AWS as the primary runtime. Treat Azure as an isolated integration
  exercise unless a real multi-cloud requirement appears.
- Prefer managed services and standard libraries. Use HTTPS/TLS for transport
  encryption, managed key services for keys, and standard signing mechanisms
  for integrity/authenticity. Do not invent cryptographic algorithms.
- Check operating cost, security, and rollback before introducing managed
  infrastructure such as ECR, ECS, EKS, MSK, or cross-cloud storage.
- Add an application service only when a distinct responsibility or scaling
  need justifies it.

## Architecture update proposal

**Status: Common gateway defined in Terraform; deployment pending.
Service decomposition remains proposed.**

The current deployment has four domain-oriented services and four public API
Gateways. Terraform now defines one common public API Gateway, with distinct
route prefixes mapping to the existing service Lambdas. The next deployment
replaces the four existing gateways with this one; it does not retain legacy
gateways. Splitting service responsibilities into smaller independently
deployed services remains a later proposal, not an instruction to create them
immediately.

### Candidate capability boundaries

Each capability below is a candidate for its own independently deployable
service. Confirm the boundaries and names before implementation.

- **Identity service capabilities**
  - Authenticate credentials and issue identity/role claims.
  - Read the authenticated user's identity.
  - Wrap the planned Cognito authentication flow and map authenticated
    identities to application roles and organization membership.
  - Let platform admins create organizations/org admins and org admins
    provision teachers/students within their organization.
- **Question service capabilities**
  - Create questions.
  - Read one question or list/search questions.
  - Update questions.
  - Delete questions.
  - Select random questions for quiz assignment.
  - Count questions available for a quiz.
  - Retrieve answer keys for grading through a trusted internal interface.
- **Quiz service capabilities**
  - Create quiz definitions.
  - Read one quiz or list quizzes.
  - Update quiz settings and active state.
  - Delete quizzes that have no attempts.
  - Start a quiz and create a student's question assignment.
  - Resume/read an existing assignment.
  - Complete an assignment through a trusted internal interface.
- **Submission service capabilities**
  - Accept, structurally validate, and persist a student's submitted answers.
  - Publish an accepted-submission event; do not score answers or create AI
    feedback in this service.
- **Proposed Azure evaluation service (NestJS)**
  - Receive verified/decrypted submissions from the Azure decryption service.
  - Validate/evaluate the submitted answers against trusted answer data and
    produce a versioned per-student evaluation result.
- **Proposed Azure AI feedback capability**
  - Use the evaluation result to generate strengths and improvement feedback;
    this is an AI integration, not the Azure feedback NestJS service.
- **Proposed Azure encryption service (NestJS)**
  - Sign the feedback with Azure's signing key and encrypt it for AWS before
    sending it to the feedback transport service.
- **Proposed Azure feedback transport service (NestJS)**
  - Act as middleware between the encryption service and Kafka: publish the
    protected feedback event and handle delivery/retry state.
- **Proposed Azure decryption service (NestJS)**
  - Read encrypted submission objects from Blob, verify the AWS signature,
    decrypt using Azure's decryption key, and pass verified data to evaluation.
- **Proposed AWS feedback read service**
  - Provide a small authenticated GET API for students to retrieve feedback
    from the AWS source of truth.
  - Return only feedback belonging to the authenticated student and never
    expose another student's data.

### Common public API Gateway

**Status: Deployed and smoke-tested in AWS**

- [x] Add one common API Gateway HTTP API and route the existing `/auth`,
  `/questions`, `/quiz`, and `/submissions` paths directly to their Lambdas.
- [x] Keep the existing application route paths unchanged; add distinct
  `/health/<service>` paths so the deployment can smoke-test each Lambda
  through the common gateway.
- [x] Extend deployment smoke checks to hit each service's mapped protected
  route without credentials and require the expected 401 response.
- [x] Point the existing SSM service URL parameters at the common gateway so
  Question/Quiz/Submission service calls continue using their existing paths.
- [x] Preserve current service-to-service behavior through the shared endpoint;
  internal routes remain protected by the existing internal API key.
- [x] Remove the per-service API Gateway resources and outputs from Terraform;
  the deployment replaced the four existing gateways with the common gateway.
- [x] Deploy the common gateway and verify all four routed health checks plus
  unauthenticated rejection on each service route in AWS.
- [ ] Trace and document the current Question, Quiz, and Submission service
  interactions, including which service owns each operation and data.
- [ ] Choose how backend services communicate after the gateway consolidation.
  A common public gateway does not prevent separate, protected internal
  service endpoints; compare private endpoints/service discovery, signed
  service requests, and asynchronous events where appropriate.
- [ ] Keep trusted internal service operations out of public routes; decide
  whether they use private service endpoints or a separate protected channel.
- [ ] Define how authentication, authorization, request validation, rate
  limiting, errors, and API versioning work across routed services.
- [ ] Specify service boundaries, data ownership, and request/response
  contracts before splitting existing code or tables.
- [ ] Document migration, rollback, observability, and deployment sequencing
  for moving to one gateway and later decomposing the four domain services.
- [ ] Compare the cost and operational complexity of fine-grained
  operation-level services with grouping closely related operations before
  choosing the final decomposition.

Do not expose a service per HTTP verb mechanically without reviewing its data
ownership, authorization, and deployment needs. The candidate list is a
breakdown of current behavior; final service boundaries remain a design
decision.

## 1.0 - Local services with MongoDB

**Status: Complete**

- [x] Set up the project and separate identity, question, quiz, and submission
  services.
- [x] Implement the core identity, question, quiz, and submission APIs using
  MongoDB/Mongoose for local development.
- [x] Add authentication and role-based access for student, teacher, and admin
  operations.
- [x] Add service tests and automated validation for pushes and pull requests.

## 1.1 - Serverless cloud deployment

**Status: Core implementation complete; lifecycle verification remains**

- [x] Migrate persistence from MongoDB/Mongoose to DynamoDB repositories and
  application-level validation.
- [x] Package all four services for AWS Lambda and expose them through API
  Gateway HTTP APIs provisioned with Terraform.
- [x] Configure service-to-service URL discovery through SSM.
- [x] Add manual deploy and confirmed destroy workflows.
- [x] Add data-preservation and reseed workflows for the five DynamoDB tables.
- [x] Add service linting, tests, and the OpenAPI specification in
  [openapi.yaml](./openapi.yaml).
- [x] Add repository Copilot guidance to keep the README and roadmap updated
  together for future changes.
- [x] Manually verify the live student flow: create and read a question, create
  a quiz, start it, submit an answer, and retrieve results.
- [x] Verify a preserve -> destroy -> redeploy -> restore cycle, including
  representative read checks after restore.
- [x] Verify destroy removes the intended application resources while
  preserving Terraform state and external backups.
- [x] Repeat deploy/destroy using only committed workflows and remote state.

See the detailed infrastructure checklist in
[DEPLOYMENT_PIPELINES_PLAN.md](./DEPLOYMENT_PIPELINES_PLAN.md).

## 1.2 - Current-backend UI and session continuity

**Status: In progress**

### Node.js runtime

- [x] Set the Lambda runtime and GitHub Actions validation/deployment
  environments to Node.js 26.
- [x] Upgrade the AWS Terraform provider to a version that supports
  `nodejs26.x`, and record Linux/Windows provider checksums for read-only CI
  initialization.
- [x] Run all four service test and lint suites under Node.js 26.15.0,
  including identity tests that exercise bcrypt.
- [x] Replace callback-arity serverless Express exports with two-argument
  promise-based Lambda handlers; regression tests assert the supported handler
  signature required by Node.js 24 and later.
- The first Node.js 26 deployment failed its smoke test because the runtime
  rejected the adapter's callback-arity handler. After switching to
  promise-based handlers, the deployment and common-gateway smoke tests passed.
- [x] Redeploy and verify all four Lambda services with the `nodejs26.x`
  runtime; all functions are Active with successful updates.

### Frontend

- [x] Scaffold a React/JavaScript Vite project under `ui/`.
- [x] Verify the starter with `npm run build` and `npm run lint`.
- [x] Convert the UI and Vite configuration to JavaScript/JSX and remove
  TypeScript tooling and configuration; `npm run build` and `npm run lint`
  pass.
- [x] Implement a responsive IQ-A landing page with Log in and Sign up entry
  points.
- [x] Verify the landing page build/lint and inspect desktop/mobile rendering.
- [x] Split the landing page into focused page, section, and shared UI
  components.
- [x] Add an organization-signup placeholder and temporary student signup
  backed by the existing Identity `POST /auth/signup` endpoint.
- [x] Add email/password sign-in through `POST /auth/login`, route students to
  their existing dashboard and teachers to a separate dashboard, and reject
  unsupported account roles.
- [x] Add the first teacher quiz-setup step with a unique quiz ID, question
  count, database-backed subject selector, and score-visibility option.
- [x] Add paginated question selection with a count limit and submit the
  selected IDs to the quiz service; validate subject membership and use the
  stored IDs for student assignments instead of random selection.
- [x] Add an authenticated question-creation form with a subject picker backed
  by existing question topics (`GET /questions/subjects`), new subject entry,
  answer choices, and a correct-answer selection (`POST /questions`).
- [x] Add a database-backed subject selector and paginated question table for
  teachers to browse saved questions, answer details, creator names, and
  creation dates.
- [x] Include the verified account name in access-token claims and persist it
  with newly created questions, ignoring any client-supplied creator identity.
- [x] Collect one of `male`, `female`, `other`, or `prefer_not_to_say` when
  creating a teacher account; return recorded teacher gender in
  `GET /auth/profile` and use Sir/Ma'am greetings for male/female, with a
  neutral greeting for other, undisclosed, or missing gender.
- [x] Add placeholder dashboard sections for upcoming tests, test history, and
  results, plus a profile menu and refresh-token revocation on logout.
- [x] Display safe, user-friendly API errors and loading indicators during
  sign-up, sign-in, and logout; do not show raw server error details.
- [x] Sign students in automatically after successful signup and route them to
  their dashboard.
- [x] Add Terraform configuration for API Gateway CORS on local frontend
  origins; centralize auth endpoint defaults in `ui/src/config.js`, allow
  optional `ui/.env` overrides, and inject the Terraform API base URL into the
  hosted frontend build.
- [x] Keep the access token in memory and persist the rotating refresh token in
  per-tab `sessionStorage`; restore the session after reload and clear/revoke it
  on logout.
- [x] Add a private S3 bucket and CloudFront distribution for the built UI;
  include the hosted origin automatically in API Gateway CORS.
- [x] Extend the manual deployment workflow to build, publish, invalidate, and
  smoke-test the hosted UI, and show its URL in the run summary.
- [x] Replace the generic Lambda deployment-placeholder description with a
  service-specific description managed by Terraform.
- [x] Disable CloudFront before destroying the distribution and hosted UI
  bucket through the confirmed destroy workflow.
- [x] Run the Deploy project workflow to provision and smoke-test the hosted
  frontend in AWS.
- [ ] Redeploy and verify the frontend after centralizing its auth endpoint
  configuration.
- [ ] Remove student self-signup when organization signup is implemented; the
  final public self-signup path must be organization-only.
- The access token remains in memory; the refresh token persists only for the
  current tab session. Long-term browser persistence is not implemented.
- `sessionStorage` is readable by same-origin JavaScript; an HttpOnly-cookie
  approach remains a possible security improvement.
- [ ] Implement the user-consented session-extension flow documented below
  before access-token expiry.

### Current 1.2 focus

- [ ] Build usable UI slices against the currently implemented Identity,
  Question, Quiz, and Submission APIs.
- [ ] Keep the existing identity model; Cognito is explicitly deferred.
- [ ] Use the current quiz-start API contract; students will need a quiz ID
  because student quiz discovery is not implemented.
- Organization/group administration and unrelated backend expansion are not
  prerequisites for the current-backend UI milestone.

### Session renewal

- [x] Preserve the existing one-hour JWT access-token behavior and add opaque,
  single-use rotating refresh credentials with a 30-day absolute session
  lifetime.
- [x] Store only refresh-token hashes in a dedicated DynamoDB table; configure
  TTL cleanup, least-privilege Lambda access, and local table configuration.
- [x] Add refresh and logout endpoints. Refresh must reject expired, unknown,
  and replayed credentials; logout must revoke the refresh credential.
- [x] Return a replacement access/refresh-token pair when refresh succeeds.
  The future UI should warn before access-token expiry, extend on user consent,
  or clear/revoke credentials and require sign-in if the user declines or the
  access token expires. The UI must serialize refresh attempts and replace the
  access and refresh tokens together because refresh credentials are single-use.
- [x] Test rotation, expiry, replay, logout, and existing login/authorization
  behavior without AWS credentials; document the API contract.
- [x] Apply the refresh-token table and deploy the updated identity Lambda;
  verify the deployed identity health route and that an unknown refresh token
  is rejected with 401 through the common API Gateway.
- [x] Verify live signup/login, authenticated `/auth/me`, refresh rotation,
  replay rejection, logout, and deletion of the refresh-session record through
  the common API Gateway.
- [ ] Deploy and verify the new `/auth/profile` endpoint and API Gateway CORS
  configuration for browser-based sign-in.
- Refresh-token support is the narrowly scoped backend addition needed for the
  planned frontend's "Extend session" flow. Cognito and other backend changes
  remain out of scope for this session-renewal work.

### Deferred beyond the current 1.2 UI goal: student quiz discovery

- [ ] Add a student-authenticated API to list quizzes assigned to the student's
  organization-scoped group; students currently need a quiz ID to start a quiz.
- [ ] Return only safe quiz metadata; do not expose questions or answer keys
  before a student starts.
- [ ] Define filtering and pagination behavior for the available-quiz list.
- [ ] Enforce the assignment window and one-attempt limit on the server. Reject
  submissions after the deadline; the UI should show expired quizzes as
  disabled, not rely on the UI to enforce the deadline.
- [ ] Test that students can list and start only quizzes assigned to their
  group, cannot submit late or more than once, and cannot access manager-only
  data.

### Deferred beyond the current 1.2 UI goal: Cognito-backed identity

- Cognito is the planned long-term identity provider. The existing Identity
  service should become the application wrapper/integration boundary for
  Cognito rather than maintaining a separate password-authentication system.
- [ ] Design the UI redirect/callback flow so the authentication response can
  be returned to the application and completed; verify the full flow through
  the UI in a non-production environment.
- [ ] Define which identity data lives in Cognito and which application
  profile/organization/role data remains in the Identity service; avoid
  conflicting sources of truth and untrusted client-supplied roles.
- [ ] Integrate Cognito sign-in, sign-out, password recovery, and token
  verification through the Identity service; use expiring, single-use recovery
  flows and generic responses that do not reveal whether an email is
  registered.
- [ ] Preserve existing accounts and test admin, org_admin, teacher, and
  student authorization claims and organization scope before migration.

### Deferred beyond the current 1.2 UI goal: Lambda container-image deployment

- [ ] Replace ZIP-based Lambda packages with one Lambda-compatible container
  image for each existing service.
- [ ] Add ECR repositories and least-privilege CI permissions to build and push
  the images.
- [ ] Update Terraform to use image package type and image URIs while preserving
  each handler, environment, IAM policy, timeout, and memory configuration.
- [ ] Use immutable image references and define image retention/rollback
  behavior.
- [ ] Scan images in CI and ensure secrets are injected at runtime, never baked
  into an image.
- [ ] Validate deployment, health checks, and the end-to-end quiz flow with the
  image-based packages.

Container images change how the existing services are packaged; they do not
require an additional IQ-A microservice.

## 1.3 - User experience and security

**Status: Proposed; finalize after 1.2**

### React and JavaScript frontend

- [ ] Build login and invitation/first-login screens for provisioned accounts;
  do not expose public self-signup.
- [ ] Add role-specific landing pages and navigation for platform admin,
  organization admin, teacher, and student.
- [ ] Build student pages for scheduled exams, exam-taking, past attempts,
  results, and feedback.
- [ ] Build teacher pages to create/manage questions and create quizzes from
  new or existing questions filtered by subject.
- [ ] Build organization-admin pages to provision/manage teachers and students
  within their own organization.
- [ ] Build platform-admin pages for product-wide organization and account
  management.
- [ ] Integrate with the selected identity provider without trusting client-
  supplied roles.

### Organization and identity model

- The initial provisioning model is set: the product admin creates
  organizations and their org_admins; each org_admin provisions teachers and
  students within that organization. Public self-signup is not planned.
- [ ] Define `admin` as product/platform-wide authority and `org_admin` as
  authority limited to one organization; keep teacher and student permissions
  organization-scoped.
- [ ] Add an organization identifier to identities and organization-owned
  questions, quizzes, assignments, submissions, and feedback where applicable.
- [ ] Enforce organization boundaries in every API and data access path; do not
  rely on UI filtering or client-provided organization IDs.
- [ ] Define secure onboarding: invitation/temporary credential delivery,
  first-login password setup, account recovery, and audit history. Never show
  stored passwords to administrators.
- [ ] Define subject taxonomy and whether it is organization-specific before
  implementing teacher question filtering.

### Student groups and quiz assignments

- The initial assignment model is set: teachers assign quizzes to an
  organization-scoped student group (for example, a class, grade, or year), so
  only members see the quiz on their dashboard. Each assignment allows one
  attempt and has a deadline; late submissions are rejected, and expired
  quizzes appear disabled in the UI.
- [ ] Define the initial group model and membership lifecycle, including who
  creates groups, manages membership, and resolves a student's group changes.
- [ ] Enforce group membership, one attempt, and deadline rules in the APIs as
  well as reflecting them in the UI.
- [ ] Preserve room to extend the model without making exceptions part of the
  initial release.

### Secure service communication

- [ ] Document service trust boundaries and verify all service-to-service
  traffic uses TLS.
- [ ] Evaluate AWS IAM/SigV4 or a standard signed-request scheme to replace the
  shared internal API key where it provides a clear security benefit.
- [ ] If signed requests are adopted, cover body tampering, timestamp/nonce
  replay protection, key rotation, and signature verification with tests.
- [ ] Use AWS KMS for managed key operations where required; do not add custom
  payload encryption on top of HTTPS without a specific threat-model need.

### Admin bootstrap and release automation

- [ ] Provide a documented, controlled way to create the first admin account.
- The product admin creates organizations and org_admins; org_admins provision
  organization teachers and students. Bootstrap must not expose role assignment
  to unauthenticated callers.
- [ ] Ensure the bootstrap mechanism expires or is disabled after initial
  setup.
- [ ] Extend deployment checks beyond `/health` to cover representative
  authenticated API reads and service-to-service connectivity.
- [ ] Run post-restore read checks against restored records.
- [ ] Use a dedicated test environment or clearly isolated test data so
  automated checks do not modify real quizzes or submissions.
- [ ] Report failures with enough context to identify the failing service
  without logging credentials or sensitive records.

## 1.4 - Container orchestration

**Status: Optional learning milestone; proceed only with a bounded use case**

- [ ] Run one existing service, such as question-service, on ECS Fargate as a
  development pilot using Terraform and an ECS task role.
- [ ] Compare its operations, scaling, and cost with the same service on Lambda;
  keep Lambda as production until there is evidence to switch.
- [ ] Run a containerized service locally on Kubernetes (kind or k3d) to learn
  deployments, services, health checks, configuration, and ingress.
- [ ] Do not create an EKS cluster unless the project has a concrete need and
  its ongoing cost is approved.
- The proposed Azure evaluation and feedback services use NestJS as a new
  bounded TypeScript service implementation; existing Express/JavaScript
  services are not being rewritten.

## 1.5 - Cross-cloud quiz evaluation and feedback

**Status: Proposed; architecture and providers need design**

The target flow moves answer evaluation and feedback generation out of the
AWS Submission service. The existing implementation remains unchanged until
the contracts, data ownership, security, and migration have been designed.

### Decisions captured for planning

These are the current direction, not implemented infrastructure:

- Keep the original accepted submission and processing metadata in AWS:
  payload in S3, status/idempotency metadata in DynamoDB.
- Use Kafka as the cross-cloud event bridge. Prototype locally first; the
  managed broker/provider is still to be selected.
- Host the four Azure NestJS services on Azure Container Apps. Use Azure
  Functions for event/Blob ingestion triggers rather than exposing the
  evaluation service as a public HTTP API.
- Use an AWS event-preparation worker to gather trusted assignment and answer
  data and create a protected evaluation package. The Azure evaluator must not
  call service-specific public gateway URLs.
- Return generated feedback over Kafka and persist the source of truth in AWS
  DynamoDB. Protect feedback in transit with the same application-level
  encryption/signature controls used for submissions, then rely on AWS-managed
  encryption at rest for the stored result.
- Implement a small AWS feedback-read service with a student-authorized GET
  route. The common public API Gateway routes the student's request to this
  service; Azure processing services have no direct public gateway URLs.
- Require TLS in transit, message signing, and payload encryption with distinct
  key purposes. OpenPGP is a candidate, not yet the final format.

The planned flow is AWS submission -> AWS signing/encryption worker -> Kafka ->
Azure Blob -> Azure decryption service -> Azure validation service -> AI
feedback generation -> Azure encryption service -> Azure feedback transport
service -> Kafka -> AWS verification/decryption worker -> DynamoDB. The
student-facing GET is a separate AWS service behind the common gateway.

This requires **four asymmetric key pairs total**: one signing pair and one
encryption/decryption pair owned by AWS, and one signing pair and one
encryption/decryption pair owned by Azure. Each cloud keeps its private keys
in its own managed key store (AWS KMS and Azure Key Vault); only public keys
are shared. For AWS-to-Azure delivery, AWS signs with its signing private key
and Azure verifies with AWS's public key; the payload is encrypted to Azure's
public encryption key and decrypted with Azure's private key. For feedback,
Azure signs with its signing private key and AWS verifies with Azure's public
key; feedback is encrypted to AWS's public encryption key and decrypted with
AWS's private key before persistence. Do not copy private keys across clouds
or reuse a key for both encryption and signing.

### Planning and implementation gates

- [ ] Define who owns raw submissions in AWS S3 and their DynamoDB processing
  state, retention, deletion, and retry lifecycle.
- [ ] Select the managed Kafka-compatible broker/provider and configure
  least-privilege AWS/Azure producer and consumer identities.
- [ ] Define an idempotent transactional-outbox/event-relay design so a saved
  submission cannot be silently lost between S3/DynamoDB and Kafka.
- [ ] Define versioned event schemas, correlation/idempotency keys, ordering
  expectations, retry policy, dead-letter handling, and replay procedures.
- [ ] Specify the AWS event-preparation worker's trusted sources for assignment
  and answer-key data; prevent keys from reaching students or the AI provider.
- [ ] Choose OpenPGP versus managed-key envelope encryption and signing
  formats; validate cross-language interoperability, rotation, revocation,
  timestamp/expiry, replay resistance, and payload-size limits.
- [ ] Keep TLS enabled in addition to application-level payload protection;
  authenticate producers/consumers and keep all private keys in their owning
  cloud's managed key store.
- [ ] Define the Azure Functions ingestion flow: receive the protected event
  from Kafka and write its still-encrypted payload to Blob. Leave signature
  verification and decryption to the Azure decryption service; safely handle
  duplicate delivery, partial writes, poison payloads, and processing state.
- [ ] Define Blob-created event delivery to the Azure decryption service and
  its authenticated handoff to the validator, including duplicate events and
  idempotent processing.
- [ ] Define the evaluated-result and feedback contracts, including model
  version/provenance and safe handling of generated content. Keep scoring
  deterministic; select/host the AI provider separately.
- [ ] Define the encryption-service and feedback-transport contracts,
  including Kafka publish acknowledgement, retries, and idempotency.
- [ ] Define the AWS feedback read service's GET route, JWT/role checks,
  student ownership check, not-ready/not-found behavior, and response shape.
- [ ] Route the public feedback request through the common API Gateway to the
  AWS read service; do not expose Azure worker/service-specific public URLs.
- [ ] Build local integration tests for the full event flow, then test in
 isolated AWS/Azure development environments with non-production data.
- [ ] Compare latency, cost, operational burden, and rollback before enabling
 the cross-cloud flow for real student submissions.

The four Azure NestJS services are proposed for decryption, deterministic
evaluation, encryption, and feedback transport, not as replacements for the
existing AWS services. AI generates the feedback. The AWS feedback-read
service is a separate, simple student-facing query API. Avoid a synchronous
AWS-to-Azure call on the submission request path: durable acceptance should
not fail merely because Azure or Kafka is temporarily unavailable.

## 1.6+ - Optional Azure and AI learning tracks

**Status: Exploratory; not required for the core application**

### Deferred enterprise provisioning and exceptional attempts

- [ ] Design a less tedious, auditable bulk provisioning workflow for
  organization admins when creating many student or teacher accounts (for
  example, a class-sized import). Define validation, duplicate handling,
  credential delivery, and partial-failure behavior.
- [ ] Consider a post-deadline request-to-attempt workflow for genuine
  exceptional circumstances, including student reason, teacher/admin review,
  and an audit trail. This is not part of the initial one-attempt/no-late
  submission behavior.

### Additional Azure learning exercises

- [ ] As an isolated exercise, copy an encrypted non-production backup from
  S3 to Azure Blob Storage and verify that it can be restored.
- [ ] Use Azure Key Vault with federated identity for cross-cloud workloads;
  do not put cloud credentials in source code, container images, or workflow
  logs.
- [ ] Keep AWS as the source of truth and avoid cross-cloud dual writes.

### Python, ML, GenAI, and RAG

- [ ] Prototype a Python worker that ingests teacher-provided study material
  from S3, chunks it, and retrieves relevant sources for question drafting.
- [ ] Return source references with generated drafts and require teacher review
  before anything is added to the question bank.
- [ ] Prototype AI-assisted question-answer validation as a warning/review
  gate. An AI warning may block publication pending teacher review, but AI
  must not be treated as ground truth; allow a teacher to correct or explicitly
  override a false positive with an audit trail.
- [ ] Evaluate AI feedback generation from deterministic per-student results;
  include evidence/score context, avoid unsupported claims, and keep model
  version and prompt provenance for review.
- [ ] Evaluate answer quality, data privacy, prompt-injection risks, and model
  and storage costs before expanding the prototype.
- [ ] Keep quiz grading deterministic; AI must not silently grade or publish
  questions.

### Browser-based exam integrity assistance

- [ ] Treat this as the final feature milestone, after identity, exam flows,
  and feedback are stable.
- [ ] Disclose AI proctoring before the exam, request informed consent, and
  provide a non-AI/accommodation alternative.
- [ ] Keep any media processing entirely in the browser for that exam session;
  never upload or retain captured images, audio, or video.
- [ ] If the student agrees, send only the minimum integrity-event metadata
  needed for review. Explain what metadata is collected, who can see it, and
  its retention period; do not hide collection from students.
- [ ] Treat model output as a review flag, not proof of misconduct. Require
  teacher review, provide a student explanation/appeal path, and never apply
  automatic penalties from AI output alone.
- [ ] Evaluate false positives, bias, accessibility impacts, consent
  withdrawal, browser-device feasibility, and legal requirements before use.
- [ ] Avoid claiming that gaze, attention, background noise, or speech
  classification reliably establishes misconduct; validate any proposed
  signal and keep it non-determinative.

## Deferred frontend

The Vite scaffold exists, but usable frontend work is intentionally deferred
until the API, identity, and organization-scoping decisions are clearer. Its
role-specific implementation is tracked under 1.3.

## Progress conventions

- `[x]` Implemented and verified.
- `[ ]` Not complete.
- Keep completed work checked only when it has been tested; note whether
  verification was manual or automated when that distinction matters.
- Move deferred work to a later version only after agreeing on its scope.
- For every implementation change, update this roadmap and the README in the
  same change set. Keep the README's version summary synchronized with this
  tracker and document affected user-facing behavior or setup there.
