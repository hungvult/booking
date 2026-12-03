import "reflect-metadata";

process.env.NODE_ENV = "test";
process.env.PORT = "3000";
process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/booking_test";
process.env.JWT_ACCESS_SECRET = "e2e-suite-access-secret-min-32-chars!";
process.env.JWT_REFRESH_SECRET = "e2e-suite-refresh-secret-min-32-chars";
