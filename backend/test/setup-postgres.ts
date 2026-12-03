import "reflect-metadata";

process.env.NODE_ENV = "test";
process.env.PORT ??= "3000";
process.env.DATABASE_URL ??=
  "postgresql://booking:booking@127.0.0.1:5432/booking";
process.env.JWT_ACCESS_SECRET ??= "pg-suite-access-secret-min-32-chars!";
process.env.JWT_REFRESH_SECRET ??= "pg-suite-refresh-secret-min-32-chars";
