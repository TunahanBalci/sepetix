module.exports = {
  testEnvironment: 'node',
  collectCoverageFrom: [
    '*.js',
    '!jest.config.js',
    '!jest.unit.config.js',
    '!coverage/**',
    '!healthcheck.js'
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  testMatch: [
    '**/tests/unit-standalone.test.js'
  ],
  // No setup files for unit tests
  collectCoverage: false,
  verbose: true,
  testTimeout: 5000,
  testEnvironmentOptions: {
    NODE_ENV: 'test'
  }
};
