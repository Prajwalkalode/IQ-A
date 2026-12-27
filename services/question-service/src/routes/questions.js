const express = require('express');
const router = express.Router();
const context = require('./questions/context');

require('./questions/internalRoutes')(router, context);
require('./questions/questionRoutes')(router, context);

module.exports = router;
