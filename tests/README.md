# Test layout

Backend Pytest tests live in backend/tests. Frontend Vitest tests will live beside components. Playwright browser tests will live in frontend/e2e. Reserve this directory for cross-service fixtures and scenarios.

Phase 1 checks bootstrap and build only. Future suites should mock external traffic, cover malformed inputs, timeouts, authentication, budget limits, duplication, empty results, unavailable pages, injection attempts, unsupported and conflicting claims, cancellation, PDF validity, tenant isolation and responsive navigation. Keep live provider smoke tests separate and opt-in.
