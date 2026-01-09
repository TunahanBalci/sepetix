const { app } = require('./app');

const PORT = process.env.PORT || 3007;
app.listen(PORT, () => {
  console.log(`Store service running on port ${PORT}`);
});
