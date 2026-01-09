const originalConsoleError = console.error;
console.error = (...args) => {
  if (!args[0]?.includes('REGISTER ERROR') && 
      !args[0]?.includes('LOGIN ERROR') && 
      !args[0]?.includes('PROFILE ERROR')) {
    originalConsoleError(...args);
  }
};

jest.setTimeout(10000);

afterAll(() => {
  console.error = originalConsoleError;
});
