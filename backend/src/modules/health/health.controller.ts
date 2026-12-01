import { Controller, Get, Header } from "@nestjs/common";
import { Public } from "../../common/auth/auth.decorators";
import { HealthCheckResult, HealthService } from "./health.service";

@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  getHealth(): Promise<HealthCheckResult> {
    return this.healthService.check();
  }
}
