const express = require('express');
const submissionRoutes = require('./routes/submissions');

const app = express();

app.use(express.json());
app.use('/submissions', submissionRoutes);

app.get('/health/submission', (req, res) => {
	res.status(200).json({ status: 'submission-service ok' });
});

app.get('/health', (req, res) => {
	res.status(200).json({ status: 'submission-service ok' });
});

app.use((error, req, res, next) => {
	if (res.headersSent) {
		return next(error);
	}

	if (error.status === 400 || error.statusCode === 400) {
		return res.status(400).json({ error: 'Invalid request body' });
	}

	console.error(error);
	return res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
