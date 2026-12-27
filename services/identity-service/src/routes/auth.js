const express = require('express');
const router = express.Router();
const context = require('./auth/context');

require('./auth/sessionRoutes')(router, context);
require('./auth/organizationRoutes')(router, context);
require('./auth/accountRoutes')(router, context);
require('./auth/directoryRoutes')(router, context);

module.exports = router;
