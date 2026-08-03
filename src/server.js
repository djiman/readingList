const createApp = require('./app');
const config = require('./config');

const app = createApp();

app.listen(config.port, () => {
  // Keep startup output explicit for operators running this behind a router.
  console.log(`Portail captif demarre sur le port ${config.port}`);
});
