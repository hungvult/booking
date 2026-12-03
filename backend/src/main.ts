import { INestApplication, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configureApp, createSwaggerConfig } from "./app.setup";
import { SwaggerModule } from "@nestjs/swagger";
import { EnvConfig } from "./common/config/env.validation";
import { formatSanitizedError } from "./common/utils/error.util";

async function bootstrap(): Promise<void> {
  const logger = new Logger("Bootstrap");
  let app: INestApplication | undefined;

  try {
    app = await NestFactory.create(AppModule);
    configureApp(app);

    const swaggerDocument = SwaggerModule.createDocument(
      app,
      createSwaggerConfig(),
    );
    SwaggerModule.setup("api/docs", app, swaggerDocument);

    const configService =
      app.get<ConfigService<EnvConfig, true>>(ConfigService);
    const port = configService.get("PORT", { infer: true });

    await app.listen(port);
  } catch (error: unknown) {
    logger.error(
      "Failed to start application",
      formatSanitizedError(error, true),
    );
    if (app) {
      await app.close().catch(() => undefined);
    }
    process.exit(1);
  }
}
void bootstrap();
