import { AppShell } from '../../_components/AppShell';
import SchedulerClient from './SchedulerClient';

export const dynamic = 'force-dynamic';

export default function SchedulerPage() {
  return (
    <AppShell variant="dashboard" activeNav="scheduler">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
        <div className="mb-8">
          <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Content Publishing
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Reel &amp; Story Scheduler
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Upload to cloud storage, schedule Reels or Stories for automated GitHub Actions publishing, or repost an already-posted Reel as a Story.
          </p>
        </div>

        <SchedulerClient />
      </div>
    </AppShell>
  );
}
