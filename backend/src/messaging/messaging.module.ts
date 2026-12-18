import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../modules/auth/auth.module';
import { MessagingController } from './messaging.controller';
import { MessagingService } from './messaging.service';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [MessagingController],
  providers: [MessagingService],
  exports: [MessagingService],
})
export class MessagingModule {}
