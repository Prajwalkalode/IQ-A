const express = require('express');
const router = express.Router();
const context = require('./submissions/context');

require('./submissions/createRoute')(router, context);
require('./submissions/studentReadRoute')(router, context);
require('./submissions/reportRoute')(router, context);

module.exports = router;
