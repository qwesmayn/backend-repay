import { Module } from '@nestjs/common';
import { MerchantsModule } from '../merchants/merchants.module.js';

/**
 * Projects — проекты мерчанта, модерация (draft → pending_review → approved | rejected,
 * suspended), настройки (монеты, комиссия, автовывод, автоконвертация), API-ключи проекта
 * (только sha256, test/live; live — только у `approved`), лимиты по уровню онбординга.
 * Таблицы: projects, project_settings, api_keys.
 */
@Module({ imports: [MerchantsModule] })
export class ProjectsModule {}
