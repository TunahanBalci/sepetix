const { app } = require('./app');

const PORT = process.env.PORT;

app.listen(PORT, () => {
  console.log(`Order service running on port ${PORT}`);
});
