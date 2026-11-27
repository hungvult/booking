import { Controller, Get, Header } from "@nestjs/common";
import { HealthCheckResult, HealthService } from "./health.service";

@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  getHealth(): Promise<HealthCheckResult> {
    return this.healthService.check();
  }
}
