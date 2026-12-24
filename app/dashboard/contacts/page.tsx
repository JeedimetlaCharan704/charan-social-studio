import Link from 'next/link';
import { query } from '@/lib/db';
import ContactsTable from './ContactsTable';
import { AppShell } from '../../_components/AppShell';
import { Users, AlertCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

type Contact = {
  id: string;
  account_id: string;
  igsid: string;
  username: string;
  profile_pic_url: string | null;
  follows_business: boolean | null;
  email: string | null;
  phone: string | null;
  tags: string[];
  created_at: string;
  last_interaction_at: string;
};

type AccountRow = {
  id: string;
  ig_username: string;
  ig_user_id: string;
};

export default async function ContactsPage({
  searchParams = {},
}: {
  searchParams?: { accountId?: string };
}) {
  try {
    const accountId = searchParams?.accountId;
    const accounts = await query<AccountRow>(
      `SELECT id, ig_username, ig_user_id FROM accounts ORDER BY created_at DESC`
    );

    if (!accounts || accounts.length === 0) {
      return (
        <AppShell variant="dashboard" activeNav="contacts">
          <div className="mx-auto flex max-w-3xl flex-col items-center px-5 py-24 text-center sm:px-8">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
              <Users className="h-6 w-6 text-neutral-600 dark:text-neutral-400" />
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
              No connected accounts
            </h2>
            <p className="mt-2 max-w-sm text-sm text-neutral-600 dark:text-neutral-400">
              Connect your Instagram Creator or Business account in settings (or seed a sandbox in Simulator) to start collecting contacts.
            </p>
            <Link href="/dashboard/settings" className="btn-primary mt-6 px-5 py-2.5 text-sm">
              Go to settings
            </Link>
          </div>
        </AppShell>
      );
    }

    const activeAccount =
      accounts.find((acc) => acc.id === accountId) || accounts[0];

    const contacts = await query<Contact>(
      `SELECT * FROM contacts WHERE account_id = $1::uuid ORDER BY last_interaction_at DESC`,
      [activeAccount.id]
    );

    const typedContacts: Contact[] = contacts.map((c) => ({
      ...c,
      tags: Array.isArray(c.tags) ? c.tags : [],
    }));

    return (
      <AppShell variant="dashboard" activeNav="contacts">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Lead capture
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
                Contacts
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Every person who commented, tapped follow, or DM&apos;d your account.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Stored in Neon Postgres
            </div>
          </div>

          <ContactsTable
            contacts={typedContacts}
            accountId={activeAccount.id}
            accounts={accounts}
          />
        </div>
      </AppShell>
    );
  } catch (err) {
    return (
      <AppShell variant="dashboard" activeNav="contacts">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
          <div className="rounded-2xl border border-red-200 bg-red-50/60 p-6 dark:border-red-900/40 dark:bg-red-950/20">
            <AlertCircle className="mb-2 h-8 w-8 text-red-500" />
            <h1 className="text-lg font-semibold text-neutral-900 dark:text-white">
              Database error
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              {err instanceof Error ? err.message : String(err)}
            </p>
          </div>
        </div>
      </AppShell>
    );
  }
}
