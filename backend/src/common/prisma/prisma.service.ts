import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

/**
 * Manages the Prisma database client lifecycle and connectivity checks.
 *
 * Fail-fast startup policy: `onModuleInit` awaits `$connect()` before HTTP
 * listening begins, so an unreachable database aborts boot with exit code `1`.
 * Runtime health probes (`503` on `/api/v1/health`) cover post-startup failures.
 * Gate container startup on database readiness (`service_healthy`) to avoid
 * boot crash loops under restart policies such as `unless-stopped`.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  /** Connects eagerly at module init so misconfigured or missing DB fails fast at boot. */
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async checkConnection(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }
}
