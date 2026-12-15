import { fetchPendingDispatchesForBoot } from '../db/queries.js';
import { cadenceQueue, enqueueDispatchJob } from './cadenceQueue.js';

export async function reconcilePendingDispatches(): Promise<void> {
  const pendingRows = await fetchPendingDispatchesForBoot();
  let restoredCount = 0;

  for (const row of pendingRows) {
    const existingJob = await cadenceQueue.getJob(row.id);
    if (!existingJob) {
      await enqueueDispatchJob(row.id, new Date(row.scheduled_for));
      restoredCount++;
    }
  }

  console.log(
    `[Reconciler] Verified ${pendingRows.length} pending dispatches (${restoredCount} re-enqueued)`
  );
}