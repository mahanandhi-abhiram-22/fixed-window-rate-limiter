const { createApp } = require('./app');
const { config } = require('./config');

const port = config.port;

const { app } = createApp();

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`rate-limiter-demo listening on port ${port}`);
});


