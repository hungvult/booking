import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { PermissionsGuard } from "./permissions.guard";

/** Registers global authentication followed by RBAC permission enforcement across Nest routes. */
@Module({
  imports: [JwtModule.register({})],
  providers: [
    JwtAuthGuard,
    PermissionsGuard,
    {
      provide: APP_GUARD,
      useExisting: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useExisting: PermissionsGuard,
    },
  ],
  exports: [JwtAuthGuard, PermissionsGuard],
})
export class AuthGuardsModule {}
