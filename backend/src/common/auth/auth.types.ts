import { Role } from "@prisma/client";
import type { Request } from "express";
import type { Permission } from "./rbac.constants";

export interface JwtAccessPayload {
  sub: string;
  email: string;
  role: Role;
  type: "access";
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  permissions: readonly Permission[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}
