import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  publicUserColumns,
  type User,
  UserOmitPass,
  users,
} from './schema/users.js';

@Injectable()
export class MerchantsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async create(data: {
    email: string;
    passwordHash: string;
  }): Promise<UserOmitPass | undefined> {
    const [created] = await this.db
      .insert(users)
      .values({
        email: data.email.toLowerCase(),
        passwordHash: data.passwordHash,
      })
      .onConflictDoNothing({ target: users.email })
      .returning(publicUserColumns);
    return created;
  }

  async findByEmail(email: string): Promise<UserOmitPass | undefined> {
    const [user] = await this.db
      .select({ ...publicUserColumns })
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return user;
  }

  async findById(id: string): Promise<UserOmitPass | undefined> {
    const [user] = await this.db
      .select({ ...publicUserColumns })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return user;
  }

  async findByEmailWithPassword(email: string): Promise<User | undefined> {
    const [user] = await this.db
      .select({ ...publicUserColumns, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return user;
  }
}
