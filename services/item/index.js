const { app } = require('./app');

const PORT = process.env.PORT;
app.listen(PORT, () => {
  console.log(`Item service running on port ${PORT}`);
});
