import { z } from 'zod';

/** Единственный допустимый состав секретов аккаунта биржи. Лишние поля — ошибка. */
export const credentialsSchema = z
  .object({
    apiKey: z.string().min(1),
    apiSecret: z.string().min(1),
  })
  .strict();

export type Credentials = z.infer<typeof credentialsSchema>;
