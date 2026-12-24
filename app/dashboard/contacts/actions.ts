'use server';

import { revalidatePath } from 'next/cache';
import { execute, queryOne } from '@/lib/db';

export async function updateContactTags(contactId: string, tags: string[]) {
  const contact = await queryOne<{ id: string }>(
    `SELECT id FROM contacts WHERE id = $1::uuid`,
    [contactId]
  );

  if (!contact) {
    throw new Error('Contact not found');
  }

  await execute(
    `UPDATE contacts SET tags = $1::text[] WHERE id = $2::uuid`,
    [tags, contactId]
  );

  revalidatePath('/dashboard/contacts');
  return { success: true };
}
