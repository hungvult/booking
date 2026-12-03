import { INestApplication, ValidationPipe } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Test } from "@nestjs/testing";
import { Role } from "@prisma/client";
import { ListUsersQueryDto } from "./list-users-query.dto";
import { UpdateUserRoleDto } from "./update-user-role.dto";
import { UpdateUserStatusDto } from "./update-user-status.dto";
import {
  PaginatedUsersResponseDto,
  PaginationMetaDto,
  UserAccountDto,
  UserSummaryDto,
} from "./users-response.dto";

describe("Users DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  describe("ListUsersQueryDto", () => {
    it("applies default page=1 and limit=10 when omitted or explicitly undefined", async () => {
      const empty = await pipe.transform(
        {},
        { type: "query", metatype: ListUsersQueryDto },
      );
      expect(empty).toBeInstanceOf(ListUsersQueryDto);
      expect(empty).toEqual({ page: 1, limit: 10 });

      const explicitUndefined = await pipe.transform(
        {
          role: undefined,
          isActive: undefined,
          page: undefined,
          limit: undefined,
        },
        { type: "query", metatype: ListUsersQueryDto },
      );
      expect(explicitUndefined).toEqual({
        role: undefined,
        isActive: undefined,
        page: 1,
        limit: 10,
      });
    });

    it("parses valid role, strict isActive strings/booleans, page, and limit=50", async () => {
      const parsed = await pipe.transform(
        {
          role: Role.STAFF,
          isActive: "false",
          page: "3",
          limit: "50",
        },
        { type: "query", metatype: ListUsersQueryDto },
      );

      expect(parsed).toEqual({
        role: Role.STAFF,
        isActive: false,
        page: 3,
        limit: 50,
      });

      const activeString = await pipe.transform(
        { isActive: "true" },
        { type: "query", metatype: ListUsersQueryDto },
      );
      expect(activeString.isActive).toBe(true);

      const activeBool = await pipe.transform(
        { isActive: true, page: 2, limit: 25 },
        { type: "query", metatype: ListUsersQueryDto },
      );
      expect(activeBool.isActive).toBe(true);
      expect(activeBool.page).toBe(2);
      expect(activeBool.limit).toBe(25);
    });

    it("rejects out-of-range page/limit, non-integer strings, strict boolean mismatches, null, arrays, and unknown keys", async () => {
      const invalidQueries: unknown[] = [
        { limit: "51" },
        { limit: "0" },
        { page: "0" },
        { page: "-1" },
        { page: "1000001" },
        { page: "99999999999999999999" },
        { page: "+1" },
        { page: "1e2" },
        { page: " 1 " },
        { page: "1.5" },
        { page: "1px" },
        { page: "" },
        { page: null },
        { limit: null },
        { page: ["1", "2"] },
        { isActive: "1" },
        { isActive: "TRUE" },
        { isActive: "False" },
        { isActive: "yes" },
        { isActive: "" },
        { isActive: null },
        { isActive: ["true", "false"] },
        { role: "OWNER" },
        { role: "admin" },
        { role: "" },
        { role: null },
        { unknownParam: "x" },
      ];

      for (const query of invalidQueries) {
        await expect(
          pipe.transform(query, { type: "query", metatype: ListUsersQueryDto }),
        ).rejects.toMatchObject({ status: 400 });
      }
    });
  });

  describe("UpdateUserRoleDto & UpdateUserStatusDto", () => {
    it("accepts valid Role enum and strict boolean isActive while rejecting invalid or unknown fields", async () => {
      const validRole = await pipe.transform(
        { role: Role.ADMIN },
        { type: "body", metatype: UpdateUserRoleDto },
      );
      expect(validRole).toEqual({ role: Role.ADMIN });

      const validStatus = await pipe.transform(
        { isActive: false },
        { type: "body", metatype: UpdateUserStatusDto },
      );
      expect(validStatus).toEqual({ isActive: false });

      for (const badRoleBody of [
        {},
        { role: null },
        { role: "SUPERADMIN" },
        { role: Role.STAFF, extra: true },
      ]) {
        await expect(
          pipe.transform(badRoleBody, {
            type: "body",
            metatype: UpdateUserRoleDto,
          }),
        ).rejects.toMatchObject({ status: 400 });
      }

      for (const badStatusBody of [
        {},
        { isActive: null },
        { isActive: "false" },
        { isActive: 1 },
        { isActive: true, extra: "bad" },
      ]) {
        await expect(
          pipe.transform(badStatusBody, {
            type: "body",
            metatype: UpdateUserStatusDto,
          }),
        ).rejects.toMatchObject({ status: 400 });
      }
    });
  });

  describe("Swagger schemas", () => {
    it("registers typed OpenAPI schemas for response and request DTOs without passwordHash", async () => {
      const moduleRef = await Test.createTestingModule({}).compile();
      const app: INestApplication = moduleRef.createNestApplication();

      try {
        const doc = SwaggerModule.createDocument(
          app,
          new DocumentBuilder().setTitle("Test").setVersion("1.0").build(),
          {
            extraModels: [
              ListUsersQueryDto,
              UpdateUserRoleDto,
              UpdateUserStatusDto,
              UserAccountDto,
              UserSummaryDto,
              PaginationMetaDto,
              PaginatedUsersResponseDto,
            ],
          },
        );

        const schemas = doc.components?.schemas as Record<
          string,
          { properties?: Record<string, { type?: string }> }
        >;

        expect(Object.keys(schemas?.UserAccountDto?.properties ?? {})).toEqual(
          expect.arrayContaining([
            "id",
            "email",
            "fullName",
            "role",
            "isActive",
          ]),
        );
        expect(schemas?.UserAccountDto?.properties).not.toHaveProperty(
          "passwordHash",
        );

        expect(Object.keys(schemas?.UserSummaryDto?.properties ?? {})).toEqual(
          expect.arrayContaining([
            "id",
            "email",
            "fullName",
            "role",
            "isActive",
            "createdAt",
            "updatedAt",
          ]),
        );
        expect(schemas?.UserSummaryDto?.properties).not.toHaveProperty(
          "passwordHash",
        );

        expect(
          Object.keys(schemas?.PaginationMetaDto?.properties ?? {}),
        ).toEqual(
          expect.arrayContaining(["total", "page", "limit", "totalPages"]),
        );
        for (const intField of ["total", "page", "limit", "totalPages"]) {
          expect(schemas?.PaginationMetaDto?.properties?.[intField]?.type).toBe(
            "integer",
          );
        }
        expect(
          Object.keys(schemas?.PaginatedUsersResponseDto?.properties ?? {}),
        ).toEqual(expect.arrayContaining(["data", "meta"]));
        expect(
          Object.keys(schemas?.UpdateUserRoleDto?.properties ?? {}),
        ).toEqual(expect.arrayContaining(["role"]));
        expect(
          Object.keys(schemas?.UpdateUserStatusDto?.properties ?? {}),
        ).toEqual(expect.arrayContaining(["isActive"]));
      } finally {
        await app.close();
      }
    });
  });
});
