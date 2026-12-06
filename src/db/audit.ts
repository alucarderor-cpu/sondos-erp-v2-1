import { db } from './index.ts';
import { auditLogs } from './schema.ts';

export interface AuditEntryInput {
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  tableName: string;
  recordId: string | number;
  summaryAr: string;
  beforeData?: unknown;
  afterData?: unknown;
}

export async function writeAuditLog(entry: AuditEntryInput): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUid: entry.actorUid,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      action: entry.action,
      tableName: entry.tableName,
      recordId: String(entry.recordId),
      summaryAr: entry.summaryAr,
      beforeData: entry.beforeData !== undefined ? JSON.stringify(entry.beforeData) : '',
      afterData: entry.afterData !== undefined ? JSON.stringify(entry.afterData) : '',
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
    throw new Error('Audit logging failed.', { cause: error });
  }
}
