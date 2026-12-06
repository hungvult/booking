import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Public, RequirePermissions } from "../../common/auth/auth.decorators";
import { UpdateCatalogStatusDto } from "../../common/dto/update-status.dto";
import { CreateProviderDto } from "./dto/create-provider.dto";
import {
  ManageListProvidersQueryDto,
  PublicListProvidersQueryDto,
} from "./dto/list-providers-query.dto";
import {
  PaginatedProvidersResponseDto,
  ProviderDto,
} from "./dto/providers-response.dto";
import { UpdateProviderDto } from "./dto/update-provider.dto";
import { ProvidersService } from "./providers.service";

@ApiTags("Providers")
@Controller("providers")
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "List active providers with pagination" })
  @ApiOkResponse({ type: PaginatedProvidersResponseDto })
  @ApiBadRequestResponse({ description: "Invalid query parameter" })
  listPublic(
    @Query() query: PublicListProvidersQueryDto,
  ): Promise<PaginatedProvidersResponseDto> {
    return this.providersService.listPublic(query);
  }

  @ApiBearerAuth()
  @RequirePermissions("provider:manage")
  @Get("manage")
  @ApiOperation({
    summary: "List all providers for management with active filter",
  })
  @ApiOkResponse({ type: PaginatedProvidersResponseDto })
  @ApiBadRequestResponse({ description: "Invalid query parameter" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing provider:manage permission" })
  listManage(
    @Query() query: ManageListProvidersQueryDto,
  ): Promise<PaginatedProvidersResponseDto> {
    return this.providersService.listManage(query);
  }

  @Public()
  @Get(":id")
  @ApiOperation({ summary: "Get an active provider by ID" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ProviderDto })
  @ApiBadRequestResponse({ description: "Invalid provider ID" })
  @ApiNotFoundResponse({ description: "Provider not found" })
  findPublicById(@Param("id", ParseUUIDPipe) id: string): Promise<ProviderDto> {
    return this.providersService.findPublicById(id);
  }

  @ApiBearerAuth()
  @RequirePermissions("provider:manage")
  @Post()
  @ApiOperation({ summary: "Create a service provider" })
  @ApiCreatedResponse({ type: ProviderDto })
  @ApiBadRequestResponse({ description: "Invalid provider payload" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing provider:manage permission" })
  @ApiConflictResponse({ description: "Provider name already exists" })
  create(@Body() dto: CreateProviderDto): Promise<ProviderDto> {
    return this.providersService.create(dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("provider:manage")
  @Patch(":id")
  @ApiOperation({ summary: "Update provider name and contact details" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ProviderDto })
  @ApiBadRequestResponse({ description: "Invalid provider ID or payload" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing provider:manage permission" })
  @ApiNotFoundResponse({ description: "Provider not found" })
  @ApiConflictResponse({ description: "Provider name already exists" })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateProviderDto,
  ): Promise<ProviderDto> {
    return this.providersService.update(id, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("provider:manage")
  @Patch(":id/status")
  @ApiOperation({ summary: "Activate or soft-deactivate a provider" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ProviderDto })
  @ApiBadRequestResponse({ description: "Invalid provider ID or status" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing provider:manage permission" })
  @ApiNotFoundResponse({ description: "Provider not found" })
  updateStatus(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateCatalogStatusDto,
  ): Promise<ProviderDto> {
    return this.providersService.updateStatus(id, dto);
  }
}
