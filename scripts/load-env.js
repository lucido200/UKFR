const fs = require('node:fs');
const dotenv = require('dotenv');

module.exports = function loadEnvironment() {
  for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    const result = dotenv.config({ path: file });
    if (result.error) throw result.error;
  }
};
