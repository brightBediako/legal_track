import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HearingReportsController } from './hearing-reports.controller';
import { HearingReportsService } from './hearing-reports.service';

@Module({
  imports: [AuthModule],
  controllers: [HearingReportsController],
  providers: [HearingReportsService],
})
export class HearingReportsModule {}
