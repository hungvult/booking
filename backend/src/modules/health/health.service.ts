import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ErrorPayloadInput } from "../../common/filters/all-exceptions.filter";
import { PrismaService } from "../../common/prisma/prisma.service";
import { formatSanitizedError } from "../../common/utils/error.util";

export const HEALTH_DB_TIMEOUT_MS = 2_000;
export const DATABASE_UNAVAILABLE_CODE = "DATABASE_UNAVAILABLE";
export const DATABASE_UNAVAILABLE_MESSAGE = "Database health check failed";

export interface HealthCheckResult {
  status: "ok";
  database: "up";
  timestamp: string;
}

class HealthProbeTimeoutError extends Error {
  constructor() {
    super("Database health check timed out");
  }
}

/**
 * Checks post-startup database responsiveness with a single-flight `SELECT 1`
 * probe and bounded timeout. Boot-time DB unavailability fails fast in
 * `PrismaService.onModuleInit` before the HTTP server starts listening.
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private inFlightProbe: Promise<void> | undefined;
  private inFlightProbeTimedOut = false;

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthCheckResult> {
    if (this.inFlightProbe && this.inFlightProbeTimedOut) {
      this.throwUnavailable(new HealthProbeTimeoutError());
    }

    const probe = this.acquireProbe();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      await Promise.race([
        probe,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new HealthProbeTimeoutError()),
            HEALTH_DB_TIMEOUT_MS,
          );
        }),
      ]);
    } catch (error: unknown) {
      if (
        error instanceof HealthProbeTimeoutError &&
        this.inFlightProbe === probe
      ) {
        this.inFlightProbeTimedOut = true;
      }
      this.throwUnavailable(error);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }

    return {
      status: "ok",
      database: "up",
      timestamp: new Date().toISOString(),
    };
  }

  private acquireProbe(): Promise<void> {
    if (this.inFlightProbe) {
      return this.inFlightProbe;
    }

    const probe = this.prisma.checkConnection();
    this.inFlightProbe = probe;
    this.inFlightProbeTimedOut = false;

    const clearIfCurrent = (): void => {
      if (this.inFlightProbe === probe) {
        this.inFlightProbe = undefined;
        this.inFlightProbeTimedOut = false;
      }
    };

    // Clear on settlement directly so late rejections after caller timeouts
    // never surface as unhandled promise rejections.
    void probe.then(clearIfCurrent, clearIfCurrent);
    return probe;
  }

  private throwUnavailable(error: unknown): never {
    this.logger.error(
      `Database health check failed: ${formatSanitizedError(error)}`,
    );
    const payload: ErrorPayloadInput = {
      code: DATABASE_UNAVAILABLE_CODE,
      message: DATABASE_UNAVAILABLE_MESSAGE,
      details: [],
    };
    throw new ServiceUnavailableException(payload, { cause: error });
  }
}
