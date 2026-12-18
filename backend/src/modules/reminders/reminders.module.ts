import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RemindersController } from './reminders.controller';
import { ReminderService } from './reminder.service';

@Module({
  imports: [AuthModule],
  controllers: [RemindersController],
  providers: [ReminderService],
  exports: [ReminderService],
})
export class RemindersModule {}
