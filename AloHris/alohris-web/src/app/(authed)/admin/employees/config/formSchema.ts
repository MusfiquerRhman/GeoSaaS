import { z } from "zod";
export const formSchema = z.strictObject({
  name: z.string().trim().min(1, "Enter a name").max(160),
  employeeNo: z.string().trim().min(1, "Enter an employee number").max(50),
});
export const createSchema = formSchema.extend({ requestId: z.uuid() });
export const updateSchema = formSchema
  .pick({ name: true })
  .extend({ requestId: z.uuid(), employeeId: z.uuid(), expectedRevision: z.int().positive() });
export type FormValues = z.infer<typeof formSchema>;
