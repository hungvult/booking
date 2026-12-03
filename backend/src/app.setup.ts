import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DocumentBuilder } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import { EnvConfig, parseCorsOrigins } from "./common/config/env.validation";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";

export function createSwaggerConfig() {
  return new DocumentBuilder()
    .setTitle("Booking & Scheduling API")
    .setDescription("Appointment Booking & Scheduling System REST API")
    .setVersion("1.0")
    .addBearerAuth()
    .addCookieAuth(
      "refresh_token",
      { type: "apiKey", in: "cookie" },
      "refresh_token",
    )
    .build();
}

export function configureApp(app: INestApplication): void {
  const configService = app.get<ConfigService<EnvConfig, true>>(ConfigService, {
    strict: false,
  });
  const corsOrigins = parseCorsOrigins(
    configService.get("CORS_ORIGIN", { infer: true }),
  );

  app.setGlobalPrefix("api/v1");
  app.use(cookieParser());
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();
}
