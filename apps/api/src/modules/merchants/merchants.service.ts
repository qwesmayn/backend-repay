import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DB, type Database, type DbTransaction } from '../../database/database.module.js';
import { type Merchant, merchants } from './schema/merchants.js';
import {
  publicUserColumns,
  type User,
  UserOmitPass,
  users,
} from './schema/users.js';

@Injectable()
export class MerchantsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async registerAccount(data: {
    email: string;
    passwordHash: string;
    name: string;
  }): Promise<{ user: UserOmitPass; merchant: Merchant } | undefined> {
    return this.db.transaction(async (tx) => {
      const user = await this.createUser(
        { email: data.email, passwordHash: data.passwordHash },
        tx,
      );
      if (!user) {
        return undefined;
      }
      const merchant = await this.createMerchant({ userId: user.id, name: data.name }, tx);
      return { user, merchant };
    });
  }

  async createUser(
    data: { email: string; passwordHash: string | null },
    tx: Database | DbTransaction = this.db,
  ): Promise<UserOmitPass | undefined> {
    const [created] = await tx
      .insert(users)
      .values({ email: data.email.toLowerCase(), passwordHash: data.passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning(publicUserColumns);
    return created;
  }

  async createMerchant(
    data: { userId: string; name: string },
    tx: Database | DbTransaction = this.db,
  ): Promise<Merchant> {
    const [merchant] = await tx.insert(merchants).values(data).returning();
    return merchant!;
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
