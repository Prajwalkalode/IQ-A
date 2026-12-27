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
Code-level route modularization complete; deployment-level service
decomposition remains proposed.**

The current deployment has four domain-oriented services and four public API
Gateways. Terraform now defines one common public API Gateway, with distinct
route prefixes mapping to the existing service Lambdas. The next deployment
replaces the four existing gateways with this one; it does not retain legacy
gateways. Splitting service responsibilities into smaller independently
deployed services remains a later proposal, not an instruction to create them
immediately.

### Completed code modularization

- [x] Split Express route registrations into feature-focused modules for
  Identity authentication, organization/account management, and directory
  operations; Question public and internal operations; Quiz definitions,
  assignments, and sessions; and Submission creation and reads/reports.
  Preserve existing paths, middleware, status codes, response shapes, and the
  four deployed service boundaries. Validation: all Identity (39), Quiz (24),
  Question (19), and Submission (12) tests pass; all four service lint suites
  pass.

### Candidate capability boundaries

Each capability below is a candidate for its own independently deployable
service. Confirm the boundaries and names before implementation.

- **Identity service capabilities**
  - Authenticate credentials and issue identity/role claims.
  - Read the authenticated user's identity.
  - Wrap the planned Cognito authentication flow and map authenticated
    identities to application roles and organization membership.
  - Let the single product `admin` create organization-scoped `org_admin`
    accounts; let `org_admin`s create `org_manager`s and manage their
    organizations.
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
  - Update quiz settings, active state, and selected question IDs.
  - Delete quizzes that have no attempts.
  - Assign quizzes to selected students and let students discover assigned
    quizzes on their dashboards.
  - Start a quiz and create or resume a student's question assignment.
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

**Status: Complete**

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
- [x] Add signup entry points and a temporary student-signup flow. Public
  student signup was later retired; organization signup is now the supported
  self-service registration path.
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
- [x] Add full-page launch views with tabular records for Assigned tests and
  Test history; keep the Results preview inline on the student dashboard. Add a
  profile menu and refresh-token revocation on logout.
- [x] Show only submissions from the last 24 hours in the dashboard Results
  card and enforce the same score visibility window in the student API. Keep
  all completed attempts in the Test history view. History permanently shows
  revealed scores, Passed/Failed at a 60% threshold, and the assigning teacher;
  older assignment records resolve the teacher from their quiz session. Recent
  history entries use existing result score fields as a compatibility fallback.
  Teacher names are resolved through Identity, with email addresses omitted from
  the student-facing display.
  hidden-score quizzes show Hidden. UI and submission-service tests pass; show
  “No tests attempted recently” when no attempts are within the Results window.
- [x] Display safe, user-friendly API errors and loading indicators during
  sign-up, sign-in, and logout; do not show raw server error details.
- [x] Add quiz-ID search to Manage quizzes and default the list to the five
  most recently created quizzes owned by the signed-in teacher.
- [x] Add teacher student-progress tracking from the teacher dashboard and
  Manage quizzes cards. Progress panels show attempt count, average percentage,
  student names, submission timestamps, scores, and Passed/Failed status.
  The deployed frontend and services expose this progress tracking through AWS.
- [x] Break large frontend and backend modules into focused components and
  services. Student dashboard views, teacher quiz search/progress UI, submission
  grading/validation/responses, quiz presentation, and identity credential
  helpers are separate from monolithic page and route modules. UI tests, lint,
  build, and all service suites pass.
- [x] Adopt Redux Toolkit and React Redux for shared frontend session,
  authentication, current-page, and quiz-draft state. Keep page-local loading,
  form, and attempt state in React components.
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
- [x] Redeploy and verify the frontend after centralizing its auth endpoint
  configuration.
- The access token remains in memory; the refresh token persists only for the
  current tab session. Long-term browser persistence is not implemented.
- `sessionStorage` is readable by same-origin JavaScript; an HttpOnly-cookie
  approach remains a possible security improvement.
- [x] Implement the user-consented session-extension flow documented below
  before access-token expiry.
- [x] Add a temporary Forgot password flow that checks an account email and
  updates the password hash. This flow has no email/phone verification and is
  not a production account-recovery security control.

### Current 1.2 focus

- [x] Build usable UI slices against the currently implemented Identity,
  Question, Quiz, and Submission APIs.
- [x] Keep the existing identity model; Cognito is explicitly deferred.
- [x] Add teacher-owned quiz management, selected-question editing, score and
  active-state controls, and roster-based assignment.
- [x] Add student-authenticated assigned-quiz discovery and a start/resume,
  answer, and submission flow.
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
- [x] Verify live signup/login, authenticated `/auth/profile`, refresh rotation,
  replay rejection, logout, and deletion of the refresh-session record through
  the common API Gateway.
- [x] Deploy and verify the new `/auth/profile` endpoint and API Gateway CORS
  configuration for browser-based sign-in.
- Refresh-token support is the narrowly scoped backend addition needed for the
  planned frontend's "Extend session" flow. Cognito and other backend changes
  remain out of scope for this session-renewal work.

### Student quiz discovery and assignment

- [x] Add a teacher/admin roster endpoint that returns registered student names
  and emails without credentials; query the role/email DynamoDB index.
- [x] Verify assignment recipients against registered student accounts in the
  Identity service before creating quiz assignments; identity tests (16),
  quiz tests (20), both service lint suites, Terraform validation, and OpenAPI
  YAML parsing pass.
- [x] Add a student-only assignment list that derives the student identity from
  the JWT and returns safe metadata without question content.
- [x] Let teachers assign owned active quizzes to selected roster students;
  repeated assignment requests do not reset existing attempts.
- [x] Let teachers update selected question IDs and synchronize all existing
  assignment snapshots, including started and completed assignments.
- [x] Add student dashboard discovery, start/resume, answer, and submission
  behavior; retain the existing server-side one-attempt checks.
- [x] Add a student-email GSI for assignment discovery and a role/email GSI for
  the registered student roster.
- [x] Verify ownership, role restrictions, assignment creation/listing,
  snapshot updates, and client request/response validation in focused tests.
- Class/organization boundaries are not modeled in this release; all teachers
  can see the deployment-wide student roster. Group-level access, assignment
  deadlines, and late-submission enforcement remain deferred.

## 1.3 - Organizations, question imports, tagging, and Docker migration

**Status: In progress; Docker migration is the only remaining implementation**

Organization setup and scoped roles, group-based quiz assignment, optional CSV
question import, and question tagging/search are implemented. Supporting
operations are not tracked as remaining 1.3 work. Organization roles and group
assignment remain separate workstreams.

### 1. Organization setup and org-scoped login

- [x] Extend the Identity role contract to recognize `admin`, `org_admin`,
  `org_manager`, `teacher`, and `student`; include organization scope in user
  records, access-token claims, and profile responses.
- [x] Add role-aware login routing and role labels in the frontend. Product
  admin, organization admin, and organization manager receive management
  dashboard shells; teacher/student dashboards remain unchanged.
- [x] Create the frontend-only product-admin dashboard for organization setup,
  organization lifecycle management, and organization-admin provisioning.
  The dashboard is separate from organization-admin and organization-manager
  dashboards and does not create or call backend APIs yet.
- [x] Create dedicated organization-admin and organization-manager dashboards.
  Organization admins manage org managers, teachers, and students; organization
  managers manage only teachers and students and cannot create or manage
  organization admins or managers.
- [x] Display the application name and version in a fixed bottom-corner label
  across frontend pages.
- [x] Add authenticated organization account creation endpoints:
  product admins create `org_admin`s, while product admins or organization
  admins create `org_manager`s. Organization managers derive their organization
  scope from the signed-in context.
- [x] Make the organization-admin "Manage organization" card functional:
  admins can view their organization profile and update its name, while email
  domain and activation status remain product-admin controlled.
- [x] Add tenant-scoped organization-admin account CRUD APIs/UI for
  org_manager, teacher, and student accounts.
- [x] Add tenant-scoped organization-manager account CRUD APIs/UI for teacher
  and student accounts only. Organization managers cannot view or mutate
  org_admin or org_manager accounts.
- [x] Backend: add product-admin organization create/list/read/update/delete
  APIs backed by a DynamoDB organizations table. Deletion is blocked while
  organization accounts remain linked.
- [x] Backend: add product-admin organization-admin create/list/update/delete
  APIs; organization admins must be linked to an existing active organization.
- [x] Connect the product-admin frontend to organization and organization-admin
  APIs through inline create/manage panels. The UI lists, creates, updates,
  and deletes organizations and organization admins using the authenticated
  product-admin token.
- [x] Add name/ID search and five-item pagination to organization management;
  replace the organization-admin selector with a searchable organization picker.
- [x] Require a unique organization email domain, normalize it, reserve it
  transactionally, and prevent changing it after assignment. Existing user
  email addresses remain unchanged; organization-provisioned accounts must use
  the owning organization's domain.
- [x] Add prefix-plus-fixed-domain email inputs to organization account
  provisioning and enforce the complete email domain in the Identity API.
- [x] Scope questions, quizzes, assignments, submissions, and their internal
  service requests to the authenticated organization. Organization roles
  cannot access another organization's records; teachers retain their
  existing quiz ownership restrictions.
- [x] Keep academic records without an `organizationId` out of organization
  access. They remain available only to product-wide administration and
  unscoped legacy accounts until explicitly mapped; no automatic migration was
  performed.
- [x] Add focused route and repository tests for domain uniqueness/locking,
  email-domain enforcement, organization-specific academic data, and
  cross-organization denials. All four service lint and test suites pass, and
  the UI lint, tests, and production build pass.
- [x] Keep CI lint checks passing for all four services; remove the unused
  catch binding in the Identity organization-create route and verify each
  service's lint command.
- [x] Backend: product admins have organization-admin CRUD APIs for creating,
  listing, updating, deactivating, or removing org_admin accounts and linking
  them to organizations.
- [x] Backend/UI: organization admins can list, create, update, and delete
  org_manager, teacher, and student accounts within their organization.
- [x] Backend/UI: organization managers can list, create, update/reset
  passwords, and delete teacher and student accounts within their organization.
- [x] Fix student account provisioning so organization admins and managers can
  omit `organizationId` and the API derives it from their authenticated scope;
  product admins still require an explicit organization ID. Regression tests
  cover both organization roles, forged scope IDs, and missing product-admin
  scope; all 31 Identity tests and Identity lint pass.
- [x] Replace public student signup with organization self-registration that
  atomically creates the organization, reserves its unique email domain, and
  creates the registrant as the first `org_admin`.

#### Role responsibility matrix

| Role | Scope | Responsibilities |
| --- | --- | --- |
| `admin` | Product-wide | Single product administrator; creates organization admins and manages platform lifecycle. |
| `org_admin` | One organization | Full authority within its organization, including organization managers, teachers, students, student groups, questions, quizzes, and reporting. |
| `org_manager` | One organization | Full CRUD for teacher/student accounts; can create/rename groups and manage group membership but cannot delete groups or manage questions, quizzes, or submissions. |
| `teacher` | One organization | Creates/manages questions and quizzes, creates groups and manages membership, assigns quizzes, and reviews own/student progress; cannot rename or delete groups. |
| `student` | One organization | Takes assigned quizzes and views only the student's own results/history. |

- [x] Define organizations and their lifecycle, including product-admin
  creation, unique identifiers, and unique locked email domains.
- [x] Add `org_admin` and `org_manager` roles. Keep one product-wide `admin`,
  who creates organization admins. An `org_admin` manages its organization's
  academic data and groups; an `org_manager` has full account CRUD only for
  teachers and students and can create/rename groups and manage membership.
- [x] Restrict teachers to creating/managing questions and quizzes; students
  can take tests and view only their own results.
- [x] Define how the single product `admin` is bootstrapped; self-service
  organization signup creates only an `org_admin` and never a product admin.
- [x] Disable public student signup. Organization admins and managers provision
  student accounts with temporary passwords; first sign-in requires a verified
  password change before application APIs are available. Admin-initiated
  password resets enforce the same requirement.
- [x] Design org-scoped login so Identity resolves membership from the
  authenticated account record and JWT; it does not trust a client-supplied
  organization ID. Organization email domains are unique and emails remain
  globally unique.
- [x] Decide that an email address belongs to at most one account and therefore
  one organization; the Identity table is keyed globally by normalized email.
- [x] Add organization membership and role claims to identity/session handling;
  enforce tenant scope in the current Identity, Question, Quiz, and Submission
  API paths and repository access paths.
- [x] Scope organization-owned questions, quizzes, assignments, and
  submissions to the correct organization; question subjects are organization
  specific.
- [x] Preserve existing account email addresses and keep legacy academic
  records without an organization unavailable to organization roles. The
  product admin must explicitly map legacy academic records before they can be
  used by an organization.
- [x] No legacy mapping migration is needed for the current environment: the
  user confirmed unlinked records were deleted and fresh users were created
  with organization links. Keep unscoped records from any older backup
  unavailable to organization roles unless a future migration is explicitly
  planned; quiz IDs remain globally unique.
- [x] Build role-specific UI for product admins, `org_admin`s,
  `org_manager`s, teachers, and students, including organization setup and
  tenant-scoped account management.

### 2. Group-based quiz assignment

- [x] Define groups as organization-scoped student collections, separate from
  role definitions. Organization admins, managers, and teachers can create
  groups and add/remove students; managers and organization admins can rename;
  only organization admins can delete.
- [x] Add tenant-scoped group APIs and UI for creating groups and managing
  student membership. Added members are included only in later assignment
  requests; removed members keep assignments already created for them. Teachers
  open group management from their dashboard home menu, separate from quiz
  management.
- [x] Let teachers assign active quizzes to one or more groups. The Quiz
  service resolves group members through an internal Identity endpoint,
  verifies they are current students in the quiz organization, deduplicates
  recipients, and creates the existing individual assignment records. Existing
  individual assignments and attempt behavior remain available.
- [x] Keep group membership changes and group deletion from revoking existing
  student assignments or attempts; validate same-organization access and role
  permissions in backend routes, not only in the UI.
- [x] Add a DynamoDB organization-groups table, local environment setting, and
  least-privilege Identity Lambda permissions. Identity/Quiz tests cover group
  persistence, tenant boundaries, role permissions, and group assignment;
  UI tests, lint, and production build pass.
- [x] Include organization groups in backup/restore workflows and continue to
  accept pre-groups snapshots without requiring or modifying the new table.
- [x] Make existing quiz-question snapshot synchronization recoverable. Quiz
  question changes persist a canonical, versioned target before assignment
  updates; assignment writes are monotonic and idempotent. Failed PATCH
  synchronization remains retryable with an empty `PATCH /quiz/{quizId}`;
  starting or internally reading a stale assignment repairs that assignment
  first. Session responses keep the internal sync metadata private.
  Quiz-service tests cover partial failure, retry, stale-start repair,
  concurrent assignment creation, and repository conditional writes;
  Quiz-service lint passes.

### Frontend/backend API alignment

- [x] Compare browser API calls against service routes and remove unused
  legacy/public handlers, orphaned repository methods, UI role helpers, an
  empty route module, an unused store export, and unreferenced starter assets.
  Keep health checks and internal service-to-service routes; update OpenAPI,
  deployment smoke checks, and focused tests.

### 3. Spreadsheet question import

- [x] Use CSV for the first release and provide an Excel-compatible template
  with 10 numbered rows and the required question, four option, correct-option,
  and optional tags columns.
- [x] Keep the existing quiz-details step as the normal first step and make CSV
  optional. Teachers can continue directly to the question bank without a CSV,
  or upload one from the details form. The template row count follows the
  entered question count (10 when unset); suggest existing subjects and allow a
  new subject. Derive creator and organization identity from the teacher token.
- [x] Validate `.csv` type, 1 MB file size, 100-question limit, exact headers,
  sequential question numbers, required question/option values, A–D correct
  options (case-insensitive), normalized optional tags, and duplicate question
  text within the upload. Show row/field errors in a popup and do not write an
  invalid upload.
- [x] After quiz details and an optional CSV are submitted, import the complete
  valid batch into the question bank in one DynamoDB transaction before opening
  question selection. If uploaded questions exceed quiz question count,
  teachers choose the desired questions; if fewer, they can add bank questions.
- [x] Add focused parser, API, route, repository, authorization, and selection
  tests; keep database access in the Question repository.

### 4. Question tagging and search

- [x] Add optional normalized tags to questions. Existing questions remain
  untagged until a teacher explicitly adds tags; no tag backfill is performed.
- [x] Let teachers add tags when creating questions and manage them from a
  per-question “Show tagging” panel. Question creators may remove tags;
  organization admins may also remove them. Other authorized teachers can add
  tags but cannot remove existing tags. Product admins cannot access question
  management or tags.
- [x] Normalize tags to lowercase with collapsed whitespace; allow ASCII
  letters, numbers, spaces, `_`, `.`, `+`, `#`, and `-`; allow up to 10
  distinct tags per question and limit each tag to 40 characters.
- [x] Add case-insensitive question-text search and tag filtering in the
  question bank, quiz creation picker, and quiz question editor. Multiple
  selected tags can match using teacher-selectable OR/AND behavior.
- [x] Keep search/filter requests organization- and subject-scoped in the
  Question repository and retain selected quiz questions across pages and
  changing filters.
- [x] Add repository, API, and frontend API tests covering tag normalization,
  add/remove permissions, organization isolation, search, OR/AND filtering,
  and pagination; Question-service and UI tests/lint pass.

### 5. Dockerized services

- [x] Add Lambda-runtime Dockerfiles and local Compose for all four services;
  validate Compose configuration and document development AWS profile/table
  requirements.
- [x] Configure immutable, encrypted ECR repositories and API routing to
  image-only Lambda functions; remove nonfunctional ZIP handler placeholders.
  Terraform formatting and validation pass.
- [x] Add CI image builds and vulnerability scans plus the deployment workflow
  for image publishing, runtime secret injection, API smoke tests, and rollback
  to a complete set of previously deployed image tags.
- [x] Make immutable ECR image tags unique across workflow runs and reruns.
- [x] Update from the latest AL2023 repository release and remove the Lambda
  image's bundled npm build tool; CI vulnerability validation now passes.
- [ ] Verify the Buildx single-platform, no-attestation image format with a
  successful Lambda deployment. The first AWS attempt rejected the manifest.
  There is no ZIP fallback: automatic rollback requires a complete set of
  previously deployed images. Then verify Compose health checks, image rollback,
  and the end-to-end quiz flow.
- [ ] After Terraform removes the obsolete placeholder-package data source from
  state, remove the temporary archive provider requirement and refresh the
  provider lockfile.

### 1.2 baseline and migration notes

- The current Identity roles are `admin`, `teacher`, and `student`; the planned
  `org_admin` and `org_manager` roles and organization membership do not exist
  yet. Student self-signup is still enabled and must be removed as part of
  organization provisioning.
- Login currently uses email/password without organization context. The
  existing JWT identifies a user and role, but is not sufficient for
  tenant-scoped authorization until organization membership is added.
- Teachers can manage their own quizzes, edit score visibility/active state and
  selected question IDs, and assign to selected registered students. The quiz
  API verifies recipients with Identity. Students can discover, start, resume,
  answer, and submit assignments.
- The student roster is deployment-wide; direct student assignments are keyed
  by quiz and student, with saved question snapshots. Group membership,
  organization boundaries, and deadlines are not implemented.
- Current DynamoDB access patterns include the user `role-email-index`, quiz
  ownership through `createdBy-createdAt-index`, assignments keyed by
  `(quizId, studentEmail)`, and student discovery through
  `studentEmail-createdAt-index`. Revisit these keys/indexes for organization-
  scoped access patterns; do not rely on UI filtering for tenant isolation.
- Updating quiz question IDs currently rewrites snapshots for existing
  assignments, including started and completed attempts. The writes are
  sequential and not atomic; recovery after a partial failure remains open.
- Existing questions are created individually through the UI and include a
  subject/topic, prompt, choices, correct answer, and creator metadata. Bulk
  import and question tagging should preserve the same validation and trusted
  creator behavior.
- Service data resides in DynamoDB repositories behind the common API Gateway
  and Lambda functions. Container packaging preserves this routing and service
  behavior; a runtime change requires a separate architecture decision.

## Future backlog (not part of the current 1.3 scope)

- Organization email-domain ownership verification is a future production
  follow-up and is not required for the current release.

## 1.4 - Cross-cloud quiz evaluation and feedback

**Status: Frontend improvements, Azure Blob infrastructure, and the initial encrypted answer-key delivery path are implemented; end-to-end answer-key delivery and cross-cloud evaluation/feedback remain pending**

The target flow moves answer evaluation and feedback generation out of the
AWS Submission service. The Submission service still does not evaluate answers
or generate feedback. The implemented answer-key delivery path is a separate
first integration step for teacher-created quizzes; it does not yet send
submissions to Azure or change the evaluation flow.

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
  key purposes. The answer-key path uses OpenPGP; cross-language formats and
  key lifecycle for the future feedback flow remain to be finalized.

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

- [x] Add live account-email availability feedback to organization admin and
  manager student/teacher provisioning. Use an authenticated, role- and
  organization-scoped Identity check backed by the user repository; do not
  expose a new public account-enumeration endpoint. Debounce input, handle
  in-flight/stale responses and invalid addresses, and show a green available
  indicator or a red existing-email indicator with clear helper text.
- [x] Add live first-login password confirmation feedback. Once both password
  fields contain values, show a green match indicator or a red mismatch
  indicator with an inline explanation; preserve server-side password-change
  validation and prevent submission when the values differ.
- [x] Add confirm-password validation with match/mismatch feedback to
  organization signup and password reset. Provide accessible show/hide
  controls for password inputs across the frontend.
- [x] Improve the add-question subject selector: when an existing subject is
  selected and the new-subject field is empty, continue with the selected
  subject. Add a clear/close control for new-subject entry, and show an inline
  error if an existing subject is selected while the new-subject field contains
  text.
- [x] Replace the separate group list and student search in quiz assignment
  with one recipient search field. Show matching students and groups in
  distinct result sections below the field, allow selecting either type, and
  preserve selections as the query changes. Include accessible loading,
  empty, and no-results states.
- [x] Implement browser-native Back/Forward navigation across SPA views. Keep
  app page transitions in browser history and restore the prior in-app view on
  `popstate`, so mobile device Back and desktop browser Back return to the
  previous screen instead of closing/navigating away while an in-app screen is
  available. Cover signup, login, dashboards, and nested quiz/management flows;
  preserve session restoration and quiz drafts.
- [x] Add focused UI and Identity tests. Final validation: UI tests (62),
  Identity service tests (39), UI and Identity lint, UI production build, and
  OpenAPI YAML parsing pass; browser Back/Forward was verified between home
  and signup; `git diff --check` is clean.
- [x] For teacher-created quizzes, generate versioned answer keys, sign and
  encrypt them with SSM-managed OpenPGP keys, and deliver them asynchronously
  to Azure Blob with retry and dead-letter handling. Encrypted payloads are
  transient SQS messages, not DynamoDB items; quiz-session stream events carry
  only quiz metadata and trigger key generation. Azure Terraform provisions a
  private Blob container, and the pipeline creates a create/write-only upload
  SAS and stores it in AWS SSM. The AWS deployment stage syncs the GitHub
  Actions signing private key, passphrase, and Azure public encryption key to
  their SSM SecureStrings. Quiz Lambda decryption is restricted to configured
  SSM parameters and SSM-mediated KMS use. Infrastructure validation and live
  Azure deployment pass; end-to-end answer-key delivery verification remains
  pending.
- [x] Order deployment as validation -> AWS infrastructure/services -> Azure
  Blob infrastructure -> frontend, with each stage waiting for the previous
  stage to succeed. Validate the Azure Terraform configuration in CI.
- [x] Split the confirmed destruction workflow into dependent stages ordered
  frontend -> Azure Blob -> remaining AWS infrastructure. Create any requested
  DynamoDB backup before the first deletion. The workflow removes Azure
  answer-key blobs but retains the pre-created resource group, Terraform state,
  and external backup buckets; Azure blobs are not included in the DynamoDB
  backup.
- [x] Disable broad AzureRM resource-provider auto-registration because the
  pipeline service principal cannot register unrelated subscription providers.
  `Microsoft.Storage` must be registered before Azure apply.
- [x] Use the manually created `quiz-app-dev-answer-keys` resource group as a
  Terraform data source instead of asking the service principal to create it.
  The principal still needs Contributor access scoped to that group.
- [x] Separate the Terraform roots into `terraform/aws/` and
  `terraform/azure/`, update pipeline and operator paths, and preserve both
  remote state keys. Formatting and validation pass for both roots; AWS
  validation reports existing provider deprecation warnings for `range_key`.
- [x] Remove obsolete unused Quiz question-query helpers and verify Quiz
  service lint and all 32 Quiz tests pass.
- [x] Remove the answer-key payload table and its backup/restore configuration.
  Legacy snapshots containing that table remain readable, but those retired
  records are ignored on restore. Drain pending deliveries from existing
  deployments before applying the table removal.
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

## 1.5+ - Optional learning tracks

**Status: Exploratory; not required for the core application**

### Deferred enterprise provisioning and exceptional attempts

- [ ] Design a less tedious, auditable bulk provisioning workflow for
  `org_admin`s and `org_manager`s when creating many student or teacher
  accounts (for example, a class-sized import). Define validation, duplicate
  handling, credential delivery, and partial-failure behavior.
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

### Optional container orchestration

**Status: Learning milestone; proceed only with a bounded use case**

- [ ] Run one existing service, such as question-service, on ECS Fargate as a
  development pilot using Terraform and an ECS task role.
- [ ] Compare its operations, scaling, and cost with the same service on Lambda;
  keep Lambda as production until there is evidence to switch.
- [ ] Run a containerized service locally on Kubernetes (kind or k3d) to learn
  deployments, services, health checks, configuration, and ingress.
- [ ] Do not create an EKS cluster unless the project has a concrete need and
  its ongoing cost is approved.

## Deferred frontend

The initial Vite frontend is implemented for the current backend. Further
organization-specific role screens and flows are tracked under 1.3 and depend
on the organization and authorization model.

## Progress conventions

- `[x]` Implemented and verified.
- `[ ]` Not complete.
- Keep completed work checked only when it has been tested; note whether
  verification was manual or automated when that distinction matters.
- Move deferred work to a later version only after agreeing on its scope.
- For every implementation change, update this roadmap and the README in the
  same change set. Keep the README's version summary synchronized with this
  tracker and document affected user-facing behavior or setup there.
