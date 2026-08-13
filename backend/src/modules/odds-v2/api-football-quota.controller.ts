import { Controller, Post } from '@nestjs/common';
import { ApiFootballQuotaRefreshService } from './api-football-quota-refresh.service';

@Controller('admin/odds-v2/quota')
export class ApiFootballQuotaController {
  constructor(private readonly refreshService: ApiFootballQuotaRefreshService) {}

  @Post('refresh')
  refresh() {
    return this.refreshService.refresh();
  }
}
