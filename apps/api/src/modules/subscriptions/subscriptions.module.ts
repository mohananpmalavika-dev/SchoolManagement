import { Module } from '@nestjs/common';

import { SubscriptionsScopeInterceptor } from './subscriptions-scope.interceptor';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, SubscriptionsScopeInterceptor],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
