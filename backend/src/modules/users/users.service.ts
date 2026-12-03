import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  DEFAULT_USERS_LIMIT,
  DEFAULT_USERS_PAGE,
  ListUsersQueryDto,
} from "./dto/list-users-query.dto";
import { UpdateUserRoleDto } from "./dto/update-user-role.dto";
import { UpdateUserStatusDto } from "./dto/update-user-status.dto";
import {
  PaginatedUsersResponseDto,
  UserAccountDto,
} from "./dto/users-response.dto";

const USER_ACCOUNT_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
} satisfies Prisma.UserSelect;

const USER_SUMMARY_SELECT = {
  ...USER_ACCOUNT_SELECT,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns filtered, deterministically ordered user summaries with pagination metadata. */
  async listUsers(
    query: ListUsersQueryDto,
  ): Promise<PaginatedUsersResponseDto> {
    const page = query.page ?? DEFAULT_USERS_PAGE;
    const limit = query.limit ?? DEFAULT_USERS_LIMIT;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {
      ...(query.role !== undefined ? { role: query.role } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_SUMMARY_SELECT,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /** Updates a user's role atomically while preventing demotion of the last active `ADMIN`. */
  async updateUserRole(
    id: string,
    dto: UpdateUserRoleDto,
  ): Promise<UserAccountDto> {
    const targetId = id.toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      const { target, hasOtherActiveAdmin } =
        await this.findTargetUnderAdminLock(tx, targetId);

      const isDemotingActiveAdmin =
        target.role === Role.ADMIN &&
        target.isActive &&
        dto.role !== Role.ADMIN;

      if (isDemotingActiveAdmin && !hasOtherActiveAdmin) {
        throw new ConflictException({
          code: "LAST_ACTIVE_ADMIN",
          message: "Cannot demote the last active administrator",
        });
      }

      return tx.user.update({
        where: { id: targetId },
        data: { role: dto.role },
        select: USER_ACCOUNT_SELECT,
      });
    });
  }

  /**
   * Activates or deactivates a user atomically while forbidding self-deactivation,
   * preserving at least one active `ADMIN`, and revoking active refresh sessions on deactivation.
   */
  async updateUserStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actorId: string,
  ): Promise<UserAccountDto> {
    const targetId = id.toLowerCase();
    const normalizedActorId = actorId.toLowerCase();

    if (!dto.isActive && targetId === normalizedActorId) {
      throw new ConflictException({
        code: "SELF_DEACTIVATION_FORBIDDEN",
        message: "Administrators cannot deactivate their own account",
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const { target, hasOtherActiveAdmin } =
        await this.findTargetUnderAdminLock(tx, targetId);

      const isDeactivatingActiveAdmin =
        !dto.isActive && target.role === Role.ADMIN && target.isActive;

      if (isDeactivatingActiveAdmin && !hasOtherActiveAdmin) {
        throw new ConflictException({
          code: "LAST_ACTIVE_ADMIN",
          message: "Cannot deactivate the last active administrator",
        });
      }

      const updated = await tx.user.update({
        where: { id: targetId },
        data: { isActive: dto.isActive },
        select: USER_ACCOUNT_SELECT,
      });

      if (!dto.isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: targetId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return updated;
    });
  }

  /**
   * Locks active administrator rows (`FOR NO KEY UPDATE` to serialize governance updates
   * without conflicting with `FOR KEY SHARE` locks from refresh-token inserts) before reading `targetId`.
   */
  private async findTargetUnderAdminLock(
    tx: Prisma.TransactionClient,
    targetId: string,
  ): Promise<{ target: UserAccountDto; hasOtherActiveAdmin: boolean }> {
    const activeAdmins = await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM users WHERE role = 'ADMIN'::"Role" AND is_active = true ORDER BY id FOR NO KEY UPDATE`;

    const target = await tx.user.findUnique({
      where: { id: targetId },
      select: USER_ACCOUNT_SELECT,
    });

    if (!target) {
      throw new NotFoundException({
        code: "USER_NOT_FOUND",
        message: "User not found",
      });
    }

    return {
      target,
      hasOtherActiveAdmin: activeAdmins.some(
        (admin) => admin.id.toLowerCase() !== targetId,
      ),
    };
  }
}
