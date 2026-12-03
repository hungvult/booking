import { Expose, plainToInstance, Transform } from "class-transformer";
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsString,
  Max,
  Min,
  MinLength,
  Validate,
  validateSync,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";

const MAX_DURATION_SECONDS = 365 * 86_400;
const DURATION_MULTIPLIERS: Readonly<Record<string, number>> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86_400,
};

/** Parses bounded duration strings like "15m" or "7d" into positive integer seconds. */
export function parseDurationToSeconds(raw: string): number {
  const match = /^([1-9]\d*)(s|m|h|d)$/.exec(raw);
  if (!match) {
    throw new Error(`Invalid duration format: "${raw}"`);
  }

  const amount = Number(match[1]);
  const multiplier = DURATION_MULTIPLIERS[match[2]];
  const seconds = amount * multiplier;
  if (!Number.isSafeInteger(seconds) || seconds > MAX_DURATION_SECONDS) {
    throw new Error(`Duration exceeds maximum of 365d: "${raw}"`);
  }

  return seconds;
}

/** Parses comma-separated canonical HTTP(S) CORS origins, rejecting wildcards and URLs with paths/userinfo. */
export function parseCorsOrigins(raw: string): string[] {
  const entries = raw.split(",").map((entry) => entry.trim());
  if (entries.length === 0 || entries.some((entry) => entry.length === 0)) {
    throw new Error("CORS_ORIGIN must not contain empty entries");
  }

  return entries.map((entry) => {
    if (entry === "*") {
      throw new Error("CORS_ORIGIN wildcard '*' is forbidden with credentials");
    }

    let url: URL;
    try {
      url = new URL(entry);
    } catch {
      throw new Error(`Invalid CORS_ORIGIN entry: "${entry}"`);
    }

    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      entry !== url.origin
    ) {
      throw new Error(`CORS_ORIGIN entry must be canonical origin: "${entry}"`);
    }

    return url.origin;
  });
}

export enum NodeEnv {
  Development = "development",
  Test = "test",
  Production = "production",
}

function isValidPostgresUrl(value: unknown): boolean {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.trim() !== value
  ) {
    return false;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const isPostgresProtocol =
    url.protocol === "postgresql:" || url.protocol === "postgres:";
  const hasHost =
    url.hostname.length > 0 || Boolean(url.searchParams.get("host"));
  const dbName = url.pathname.slice(1);

  return (
    isPostgresProtocol && hasHost && dbName.length > 0 && !dbName.includes("/")
  );
}

@ValidatorConstraint({ name: "isPostgresUrl", async: false })
class IsPostgresUrlConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidPostgresUrl(value);
  }

  defaultMessage(): string {
    return "DATABASE_URL must be a valid PostgreSQL connection URI";
  }
}

@ValidatorConstraint({ name: "isDurationString", async: false })
class IsDurationStringConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== "string") return false;
    try {
      parseDurationToSeconds(value);
      return true;
    } catch {
      return false;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a positive duration string (1s..365d)`;
  }
}

@ValidatorConstraint({ name: "isCorsOrigins", async: false })
class IsCorsOriginsConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== "string") return false;
    try {
      parseCorsOrigins(value);
      return true;
    } catch {
      return false;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must contain canonical HTTP(S) origins without wildcards`;
  }
}

@ValidatorConstraint({ name: "differsFromAccessSecret", async: false })
class DiffersFromAccessSecretConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const config = args.object as Partial<EnvConfig>;
    if (
      typeof value !== "string" ||
      typeof config.JWT_ACCESS_SECRET !== "string"
    ) {
      return true;
    }
    return value !== config.JWT_ACCESS_SECRET;
  }

  defaultMessage(): string {
    return "JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET";
  }
}

export class EnvConfig {
  @Expose()
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Expose()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === "number") return value;

    // Require strict base-10 digits so Number() coercion rejects
    // non-decimal or non-numeric values like true (1), "0x10" (16),
    // "0b10" (2), "0o10" (8), or "1e3" (1000).
    if (typeof value === "string" && /^\d+$/.test(value)) {
      return Number(value);
    }
    return NaN;
  })
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @Expose()
  @Validate(IsPostgresUrlConstraint)
  DATABASE_URL!: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @MinLength(32)
  @Validate(DiffersFromAccessSecretConstraint)
  JWT_REFRESH_SECRET!: string;

  @Expose()
  @Validate(IsDurationStringConstraint)
  JWT_ACCESS_EXPIRES_IN: string = "15m";

  @Expose()
  @Validate(IsDurationStringConstraint)
  JWT_REFRESH_EXPIRES_IN: string = "7d";

  @Expose()
  @Validate(IsCorsOriginsConstraint)
  CORS_ORIGIN: string = "http://localhost:5173,http://localhost:8080";

  @Expose()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined) return false;
    if (value === "true") return true;
    if (value === "false") return false;
    return value;
  })
  @IsBoolean()
  COOKIE_SECURE: boolean = false;
}

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const validatedConfig = plainToInstance(EnvConfig, config, {
    exposeDefaultValues: true,
    excludeExtraneousValues: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const messages = errors
      .flatMap((error) => Object.values(error.constraints ?? {}))
      .join("; ");
    throw new Error(`Invalid environment configuration: ${messages}`);
  }

  return validatedConfig;
}
