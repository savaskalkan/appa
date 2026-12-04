// Small counts for the settings, recordings and backup screens.
import { db } from './db';

const count = (sql: string) => db.getFirstSync<{ n: number }>(sql)?.n ?? 0;

export const recordingCount = () => count('SELECT COUNT(*) AS n FROM recordings');
export const backupPendingCount = () => count("SELECT COUNT(*) AS n FROM recordings WHERE status = 'done' AND backed_up = 0");
