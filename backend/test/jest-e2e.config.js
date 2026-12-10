/**
 * End-to-end tests: boot the full Nest app in-process against the database in
 * DATABASE_URL (see test/setup-env.ts). Every test creates uniquely named data
 * and deletes it afterwards. Run with: npm run test:e2e
 */
module.exports = {
  rootDir: '..',
  testEnvironment: 'node',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  setupFiles: ['<rootDir>/test/setup-env.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'json'],
  testTimeout: 60_000,
};
