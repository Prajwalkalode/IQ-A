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

Run `npm test`, `npm run build`, and `npm run lint` to validate the UI.
