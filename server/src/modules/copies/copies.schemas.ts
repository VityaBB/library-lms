import { z } from 'zod';

export const copyConditionSchema = z.enum(['new', 'good', 'fair', 'poor']);

export const copyInputSchema = z
  .object({
    inventoryNumber: z
      .string()
      .trim()
      .min(1, 'Инвентарный номер обязателен')
      .max(50, 'Инвентарный номер слишком длинный'),
    condition: copyConditionSchema.default('good'),
  })
  .strict();

export type CopyInput = z.infer<typeof copyInputSchema>;

export const copyUpdateSchema = z
  .object({
    inventoryNumber: z
      .string()
      .trim()
      .min(1, 'Инвентарный номер не может быть пустым')
      .max(50, 'Инвентарный номер слишком длинный')
      .optional(),
    condition: copyConditionSchema.optional(),
    status: z
      .enum(['available', 'written_off'])
      .describe('Ручная смена статуса; статус loaned устанавливается только выдачей')
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.inventoryNumber !== undefined ||
      data.condition !== undefined ||
      data.status !== undefined,
    { message: 'Нужно указать хотя бы одно поле для изменения' },
  );

export type CopyUpdateInput = z.infer<typeof copyUpdateSchema>;
