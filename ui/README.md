# IQ-A Frontend

The React UI uses JavaScript and JSX with Vite.

```powershell
npm install
npm run dev
```

Set `VITE_API_BASE_URL` in `.env` to the current Terraform API Gateway output.
Auth route defaults live in `src/config.js`; endpoint environment variables
are optional overrides. The deployment workflow supplies the API base URL from
Terraform when it builds the hosted UI.

Successful student signup automatically signs the student in and opens the
dashboard. API errors are translated into user-facing messages; raw response
details are not rendered in the UI.

Teachers can open **Add questions** from their dashboard. The subject picker
loads distinct topics from the authenticated `GET /questions/subjects` route;
new subjects are saved as the topic on the first question created through
`POST /questions`.
The question bank uses the same database-backed subject list and the paginated
`GET /questions` endpoint to display saved questions and their answer details.
New questions record the creator's name from the signed access token; older
records without a stored creator name use a profile fallback when available.

Teachers create a quiz by setting its ID, question count, subject, and score
visibility (off by default), then selecting exactly that many questions from
the subject paginated ten at a time. The quiz service stores the selected
question IDs and uses them when assigning the quiz to students.

**Manage quizzes** lists only quizzes created by the signed-in teacher.
Teachers can change score visibility, active state, or selected questions;
changing questions updates every existing assignment snapshot. The student
picker currently exposes the deployment-wide registered student roster because
organization and class membership are not yet modeled. Students see assigned
quizzes on their dashboard, can start/resume and submit them, and see scores
only when the teacher enabled score visibility. Assigned tests and Test history
open dedicated full-page views with records in tables. Results remains on the
dashboard and reads each student's own submission through
`GET /submissions/quiz/{quizId}/mine`; it shows submissions less than 24 hours
old, limits the inline list's height, and never displays scores omitted by the
service. When the window is empty, the card says “No tests attempted recently.”
Test history lists all completed student attempts with submitted time, Passed/Failed
status at 60%, revealed score, and resolved assigning teacher name.

Manage quizzes includes quiz-ID search and defaults to the five most recently
created teacher quizzes. A Teacher dashboard **Track quiz progress** option,
and each quiz card's **View progress** action, opens submission totals, average
percentage, student names, submitted timestamps, scores, and Passed/Failed status.

Redux Toolkit and React Redux manage shared authentication, restored-session,
current-page, and quiz-draft state. Page-local loading, form, and quiz attempt
state remains in React components.

The temporary **Forgot password** flow checks whether an account email exists,
then updates the password without email or phone verification. It is not a
production account-recovery control and must be replaced by secure verification.

Run `npm test`, `npm run build`, and `npm run lint` to validate the UI.
