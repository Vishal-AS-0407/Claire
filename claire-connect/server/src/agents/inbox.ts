// Gemini Enterprise App: Inbox (human approvals for odd cases like "Unit B counted 588, not 600")
// and Agent Designer scheduled agents (Monday trend brief, P90 late-lot watcher).
import { col } from '../db/index.js';
import { newId } from '../sc/repo.js';
import { assessLateRisk } from '../sc/p90.js';
import { generateWeeklyTrendBrief } from '../trends/trendsEngine.js';

export interface InboxItem {
  id: string;
  businessId: string;
  kind: 'count_mismatch' | 'late_lot_p90' | 'trend_brief' | 'low_confidence';
  title: string;
  detail: string;
  payload: Record<string, unknown>;
  status: 'needs_input' | 'approved' | 'rejected' | 'recount_requested';
  createdAt: number;
  decidedAt?: number;
  decidedBy?: string;
}

const memInbox = new Map<string, InboxItem>();

export async function pushInboxItem(
  item: Omit<InboxItem, 'id' | 'status' | 'createdAt'>,
): Promise<InboxItem> {
  const full: InboxItem = {
    ...item,
    id: newId('inb'),
    status: 'needs_input',
    createdAt: Date.now(),
  };
  memInbox.set(full.id, full);
  try {
    await col('agent_inbox').insertOne({ ...full, _id: full.id } as any);
  } catch {
    // Offline fallback
  }
  return full;
}

export async function listInboxItems(businessId: string): Promise<InboxItem[]> {
  try {
    const rows = await col('agent_inbox')
      .find({ businessId } as any)
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    if (rows.length) return rows as unknown as InboxItem[];
  } catch {
    // Fallback
  }
  return [...memInbox.values()]
    .filter((i) => i.businessId === businessId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function decideInboxItem(
  businessId: string,
  itemId: string,
  decision: 'approve' | 'reject' | 'recount',
  userId: string,
): Promise<InboxItem | null> {
  const status: InboxItem['status'] =
    decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'recount_requested';
  const decidedAt = Date.now();
  const mem = memInbox.get(itemId);
  if (mem && mem.businessId === businessId) {
    mem.status = status;
    mem.decidedAt = decidedAt;
    mem.decidedBy = userId;
  }
  try {
    const updated = await col('agent_inbox').findOneAndUpdate(
      { _id: itemId, businessId } as any,
      { $set: { status, decidedAt, decidedBy: userId } },
      { returnDocument: 'after' },
    );
    if (updated) return updated as unknown as InboxItem;
  } catch {
    // Fallback
  }
  return mem && mem.businessId === businessId ? mem : null;
}

/** Agent Designer scheduled action: runs the Monday weekly trend brief + P90 late-lot watcher. */
export async function runScheduledWatchers(businessId: string, lots: { lotLabel: string; daysHeld: number; daysPromised: number; partnerP90Days: number }[] = []) {
  const brief = await generateWeeklyTrendBrief();
  const lateAlerts = lots
    .map((lot) => ({ lot, risk: assessLateRisk(lot) }))
    .filter((x) => x.risk.status !== 'on_track');

  const created: InboxItem[] = [];
  for (const alert of lateAlerts) {
    created.push(
      await pushInboxItem({
        businessId,
        kind: 'late_lot_p90',
        title: `${alert.lot.lotLabel} flagged (${alert.risk.status.replace('_', ' ')})`,
        detail: `Held ${alert.risk.daysHeld} days (threshold ${alert.risk.thresholdDays} days, ${alert.risk.reason}).`,
        payload: { ...alert.lot, ...alert.risk },
      }),
    );
  }
  return { brief, lateAlerts, inboxCreated: created };
}
