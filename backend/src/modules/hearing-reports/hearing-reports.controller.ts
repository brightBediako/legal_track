import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateHearingReportDto } from './dto/create-hearing-report.dto';
import { UpdateHearingReportDto } from './dto/update-hearing-report.dto';
import { HearingReportsService } from './hearing-reports.service';

/**
 * Post-hearing reports. Everyone with case access can read (clients: published
 * only, without internal notes); only admins and the case's assigned lawyer write.
 */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class HearingReportsController {
  constructor(private readonly reports: HearingReportsService) {}

  @Get('cases/:caseId/hearing-reports')
  @Roles(Role.admin, Role.lawyer, Role.clerk, Role.client)
  list(@Param('caseId') caseId: string, @CurrentUser() user?: AuthUserPayload) {
    return this.reports.listForCase(caseId, { userId: user?.sub, role: user?.role });
  }

  @Post('cases/:caseId/hearing-reports')
  @Roles(Role.admin, Role.lawyer)
  create(
    @Param('caseId') caseId: string,
    @Body() body: CreateHearingReportDto,
    @CurrentUser() user?: AuthUserPayload,
  ) {
    return this.reports.create(caseId, body, { userId: user?.sub, role: user?.role });
  }

  @Get('hearing-reports/:id')
  @Roles(Role.admin, Role.lawyer, Role.clerk, Role.client)
  getById(@Param('id') id: string, @CurrentUser() user?: AuthUserPayload) {
    return this.reports.getById(id, { userId: user?.sub, role: user?.role });
  }

  @Patch('hearing-reports/:id')
  @Roles(Role.admin, Role.lawyer)
  update(
    @Param('id') id: string,
    @Body() body: UpdateHearingReportDto,
    @CurrentUser() user?: AuthUserPayload,
  ) {
    return this.reports.update(id, body, { userId: user?.sub, role: user?.role });
  }

  @Post('hearing-reports/:id/publish')
  @HttpCode(200)
  @Roles(Role.admin, Role.lawyer)
  publish(@Param('id') id: string, @CurrentUser() user?: AuthUserPayload) {
    return this.reports.publish(id, { userId: user?.sub, role: user?.role });
  }

  @Delete('hearing-reports/:id')
  @Roles(Role.admin, Role.lawyer)
  remove(@Param('id') id: string, @CurrentUser() user?: AuthUserPayload) {
    return this.reports.remove(id, { userId: user?.sub, role: user?.role });
  }
}
