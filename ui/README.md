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

Run `npm test`, `npm run build`, and `npm run lint` to validate the UI.
