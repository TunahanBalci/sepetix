module.exports = {
  testEnvironment: 'node',
  collectCoverageFrom: [
    '*.js',
    '!jest.config.js',
    '!jest.unit.config.js',
    '!jest.performance.config.js',
    '!index.js',
    '!coverage/**'
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  testMatch: [
    '**/tests/review.performance.test.js'
  ],
  collectCoverage: false,
  verbose: true,
  testTimeout: 15000,
  forceExit: true,
  detectOpenHandles: true,
  maxWorkers: 1
};
