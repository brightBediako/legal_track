import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { MessagingService } from './messaging.service';

@Controller('messaging')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.admin)
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  /** Which channels have a provider (log until real providers are chosen). */
  @Get('channels')
  channels() {
    return this.messaging.configuredChannels();
  }

  @Get('deliveries')
  deliveries(
    @Query('limit') limit?: string,
    @Query('channel') channel?: string,
    @Query('status') status?: string,
  ) {
    return this.messaging.listDeliveries({
      limit: limit ? Number(limit) : undefined,
      channel: channel?.trim() || undefined,
      status: status?.trim() || undefined,
    });
  }
}
