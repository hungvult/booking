import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from "class-validator";

/** Normalizes string email values by trimming whitespace and lowercasing without mutating non-strings. */
export function normalizeEmail({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim().toLowerCase() : value;
}

/** Trims string values while passing non-strings through to class-validator checks cleanly. */
export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim() : value;
}

/** Validates that a string fits within the given UTF-8 byte length ceiling (for example, bcrypt's 72-byte limit). */
export function MaxUtf8Bytes(
  maxBytes: number,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol) => {
    registerDecorator({
      name: "maxUtf8Bytes",
      target: object.constructor,
      propertyName: String(propertyName),
      constraints: [maxBytes],
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          if (typeof value !== "string") return false;
          const limit = args.constraints[0] as number;
          return Buffer.byteLength(value, "utf8") <= limit;
        },
        defaultMessage(args: ValidationArguments): string {
          const limit = args.constraints[0] as number;
          return `${args.property} must not exceed ${limit} UTF-8 bytes`;
        },
      },
    });
  };
}
