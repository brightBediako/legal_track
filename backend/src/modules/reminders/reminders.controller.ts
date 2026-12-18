import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ReminderService } from './reminder.service';

@Controller('reminders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.admin)
export class RemindersController {
  constructor(private readonly reminders: ReminderService) {}

  /** Run the reminder check now instead of waiting for the schedule. Already-sent reminders are skipped. */
  @Post('run')
  @HttpCode(200)
  run() {
    return this.reminders.run();
  }
}
