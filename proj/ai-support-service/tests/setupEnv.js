// Fake environment values for tests (loaded first by every test file).
process.env.JWT_SECRET = "test-jwt-secret-at-least-16-chars";
process.env.BACKEND_URL = "http://127.0.0.1:1";
process.env.BACKEND_INTERNAL_KEY = "backend-internal-key-0123456789";
process.env.AI_INTERNAL_KEY = "ai-internal-key-0123456789abc";
