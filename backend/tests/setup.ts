// Unit tests use mock integrations and must not need real service credentials.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "mysql://test:test@127.0.0.1:3306/reachinbox";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
process.env.GOOGLE_CALLBACK_URL = "http://localhost:5000/api/v1/auth/google/callback";
process.env.SLACK_CLIENT_ID = "test-client";
process.env.SLACK_CLIENT_SECRET = "test-secret";
process.env.SLACK_REDIRECT_URI = "http://localhost:5000/api/v1/slack/callback";
process.env.ELASTICSEARCH_NODE = "https://example.invalid";
process.env.ELASTICSEARCH_API_KEY = "test-key";
process.env.JWT_SECRET = "test-only-secret-that-is-longer-than-thirty-two-characters";
process.env.SMTP_ENCRYPTION_KEY = "a".repeat(64);
process.env.REDIS_HOST = "127.0.0.1";
process.env.REDIS_PORT = "6379";
process.env.REDIS_USERNAME = "default";
process.env.REDIS_PASSWORD = "test-password";
process.env.REDIS_TLS = "false";
