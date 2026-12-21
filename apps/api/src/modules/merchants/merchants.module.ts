import { Module } from '@nestjs/common';
import { MerchantsController } from './merchants.controller.js';
import { MerchantsService } from './merchants.service.js';

/**
 * Merchants — пользователи и вход (email/пароль, Google, Telegram), 2FA (TOTP),
 * сессии (Redis), уровень онбординга, адресная книга вывода.
 * Таблицы: users, oauth_accounts, merchants, withdrawal_addresses.
 */
@Module({
  controllers: [MerchantsController],
  providers: [MerchantsService],
  exports: [MerchantsService],
})
export class MerchantsModule {}
