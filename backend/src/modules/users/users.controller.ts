import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UnauthorizedException,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import {
  CurrentUser,
  RequirePermissions,
} from "../../common/auth/auth.decorators";
import type { AuthenticatedUser } from "../../common/auth/auth.types";
import { ListUsersQueryDto } from "./dto/list-users-query.dto";
import { UpdateUserRoleDto } from "./dto/update-user-role.dto";
import { UpdateUserStatusDto } from "./dto/update-user-status.dto";
import {
  PaginatedUsersResponseDto,
  UserAccountDto,
} from "./dto/users-response.dto";
import { UsersService } from "./users.service";

@ApiTags("Users")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
@ApiForbiddenResponse({ description: "Missing user:manage permission" })
@RequirePermissions("user:manage")
@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({
    summary: "List user accounts with filtering and pagination",
  })
  @ApiOkResponse({ type: PaginatedUsersResponseDto })
  @ApiBadRequestResponse({ description: "Invalid query parameter" })
  listUsers(
    @Query() query: ListUsersQueryDto,
  ): Promise<PaginatedUsersResponseDto> {
    return this.usersService.listUsers(query);
  }

  @Patch(":id/role")
  @ApiOperation({ summary: "Update a user's RBAC role" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: UserAccountDto })
  @ApiBadRequestResponse({ description: "Invalid user ID or role payload" })
  @ApiNotFoundResponse({ description: "User not found" })
  @ApiConflictResponse({
    description: "Cannot demote the last active administrator",
  })
  updateRole(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
  ): Promise<UserAccountDto> {
    return this.usersService.updateUserRole(id, dto);
  }

  @Patch(":id/status")
  @ApiOperation({
    summary:
      "Activate or deactivate a user account (revokes active sessions when false)",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: UserAccountDto })
  @ApiBadRequestResponse({ description: "Invalid user ID or status payload" })
  @ApiNotFoundResponse({ description: "User not found" })
  @ApiConflictResponse({
    description:
      "Cannot self-deactivate or deactivate the last active administrator",
  })
  updateStatus(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: AuthenticatedUser | undefined,
  ): Promise<UserAccountDto> {
    if (!actor) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Authentication required",
      });
    }

    return this.usersService.updateUserStatus(id, dto, actor.id);
  }
}
