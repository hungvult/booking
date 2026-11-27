import { INestApplication, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";
import { EnvConfig } from "./common/config/env.validation";
import { formatSanitizedError } from "./common/utils/error.util";

async function bootstrap(): Promise<void> {
  const logger = new Logger("Bootstrap");
  let app: INestApplication | undefined;

  try {
    app = await NestFactory.create(AppModule);
    configureApp(app);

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
