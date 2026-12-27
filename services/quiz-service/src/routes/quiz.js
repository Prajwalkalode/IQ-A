const express = require('express');
const router = express.Router();
const context = require('./quiz/context');

require('./quiz/assignmentRoutes')(router, context);
require('./quiz/sessionRoutes')(router, context);
require('./quiz/quizRoutes')(router, context);

module.exports = router;
