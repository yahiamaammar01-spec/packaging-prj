// Test-only values for the isolated e2e backend (throwaway SQLite database). Not used anywhere else.
export const E2E = {
  backendPort: 8010,
  frontendPort: 4210,
  frontendUrl: 'http://localhost:4210',
  adminEmail: 'e2e-admin@example.com',
  adminPassword: process.env.E2E_ADMIN_PASSWORD ?? 'E2e-Admin-Pass-2026',
  jwtSecret: process.env.E2E_JWT_SECRET ?? 'e2e-only-secret-not-for-production-use-0123456789',
};
