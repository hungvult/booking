import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { validateEnv } from "./common/config/env.validation";
import { PrismaModule } from "./common/prisma/prisma.module";
import { AuthGuardsModule } from "./common/auth/auth.guards.module";
import { AuthModule } from "./modules/auth/auth.module";
import { BookingsModule } from "./modules/bookings/bookings.module";
import { CategoriesModule } from "./modules/categories/categories.module";
import { HealthModule } from "./modules/health/health.module";
import { ProvidersModule } from "./modules/providers/providers.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { SchedulesModule } from "./modules/schedules/schedules.module";
import { ServicesModule } from "./modules/services/services.module";
import { UsersModule } from "./modules/users/users.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === "test",
      validate: validateEnv,
    }),
    PrismaModule,
    AuthGuardsModule,
    AuthModule,
    BookingsModule,
    CategoriesModule,
    HealthModule,
    ProvidersModule,
    ReportsModule,
    SchedulesModule,
    ServicesModule,
    UsersModule,
  ],
})
export class AppModule {}
