import { Expose, plainToInstance, Transform } from "class-transformer";
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  Validate,
  validateSync,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";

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
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  })
  @IsOptional()
  @IsString()
  JWT_ACCESS_SECRET?: string;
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

  if (validatedConfig.JWT_ACCESS_SECRET === undefined) {
    delete validatedConfig.JWT_ACCESS_SECRET;
  }

  return validatedConfig;
}
