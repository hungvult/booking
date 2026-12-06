import { AxiosHeaders } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { afterEach, describe, expect, it } from "vitest";
import { apiClient } from "../../api/client";
import type { PaginatedResponse } from "../catalog/catalogTypes";
import { listUsers, updateUserRole, updateUserStatus } from "./usersApi";
import type { ListUsersQuery, UserAccount, UserSummary } from "./usersApi";

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  status: number,
  data: T,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: String(status),
    headers: new AxiosHeaders(),
    config,
  };
}

function parseBody(data: unknown): Record<string, unknown> {
  if (typeof data === "string") {
    return JSON.parse(data) as Record<string, unknown>;
  }
  return (data ?? {}) as Record<string, unknown>;
}

function makeUserSummary(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: "usr-1",
    email: "admin@booking.local",
    fullName: "System Admin",
    role: "ADMIN",
    isActive: true,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("usersApi", () => {
  const originalAdapter = apiClient.defaults.adapter;

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("calls GET /users with only whitelisted filters, omits blank/null/search, preserves boolean false, and clamps limit 1..50", async () => {
    const requests: InternalAxiosRequestConfig[] = [];
    const payload: PaginatedResponse<UserSummary> = {
      data: [makeUserSummary()],
      meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
    };

    const adapter: AxiosAdapter = async (config) => {
      requests.push(config);
      return makeResponse(config, 200, payload);
    };
    apiClient.defaults.adapter = adapter;

    const dirtyQuery = {
      role: "STAFF",
      isActive: false,
      page: 0,
      limit: 120,
      search: "admin",
      email: "  ",
      extra: null,
    } as unknown as ListUsersQuery;

    const result = await listUsers(dirtyQuery);

    expect(result).toEqual(payload);
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("get");
    expect(requests[0].url).toBe("/users");
    expect(requests[0].params).toEqual({
      role: "STAFF",
      isActive: false,
      page: 1,
      limit: 50,
    });
    expect(requests[0].params).not.toHaveProperty("search");
    expect(requests[0].params).not.toHaveProperty("email");
    expect(requests[0].params).not.toHaveProperty("extra");
  });

  it("omits undefined role/isActive/page/limit and clamps low limit to 1", async () => {
    const capturedParams: unknown[] = [];

    apiClient.defaults.adapter = async (config) => {
      capturedParams.push(config.params);
      return makeResponse(config, 200, {
        data: [],
        meta: { total: 0, page: 1, limit: 1, totalPages: 0 },
      });
    };

    await listUsers({
      role: "" as never,
      isActive: undefined,
      limit: 0,
    });

    expect(capturedParams[0]).toEqual({ limit: 1 });
  });

  it("calls PATCH /users/:id/role with encoded id and { role } returning UserAccount", async () => {
    const requests: InternalAxiosRequestConfig[] = [];
    const updated: UserAccount = {
      id: "user/1?x=1",
      email: "staff@booking.local",
      fullName: "Booking Staff",
      role: "ADMIN",
      isActive: true,
    };

    apiClient.defaults.adapter = async (config) => {
      requests.push(config);
      return makeResponse(config, 200, updated);
    };

    const result = await updateUserRole("user/1?x=1", "ADMIN");

    expect(result).toEqual(updated);
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("patch");
    expect(requests[0].url).toBe("/users/user%2F1%3Fx%3D1/role");
    expect(parseBody(requests[0].data)).toEqual({ role: "ADMIN" });
  });

  it("calls PATCH /users/:id/status with encoded id and { isActive } returning UserAccount", async () => {
    const requests: InternalAxiosRequestConfig[] = [];
    const updated: UserAccount = {
      id: "user#2",
      email: "customer@booking.local",
      fullName: "Sample Customer",
      role: "CUSTOMER",
      isActive: false,
    };

    apiClient.defaults.adapter = async (config) => {
      requests.push(config);
      return makeResponse(config, 200, updated);
    };

    const result = await updateUserStatus("user#2", false);

    expect(result).toEqual(updated);
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("patch");
    expect(requests[0].url).toBe("/users/user%232/status");
    expect(parseBody(requests[0].data)).toEqual({ isActive: false });
  });
});
