// @ts-ignore
import { Client } from '@elastic/elasticsearch';
import { env } from './env.js';
export const DISPATCH_INDEX = 'outbox_dispatches';

export const elasticClient = new Client({
  node: env.elasticUrl,
  ssl: { rejectUnauthorized: false },
} as Record<string, unknown>);

export async function ensureDispatchIndex(): Promise<void> {
  try {
    const existsRes = await elasticClient.indices.exists({ index: DISPATCH_INDEX });
    const exists = Boolean(existsRes.body);

    if (!exists) {
      await elasticClient.indices.create({
        index: DISPATCH_INDEX,
        body: {
          mappings: {
            properties: {
              id: { type: 'keyword' },
              user_id: { type: 'keyword' },
              sender_id: { type: 'keyword' },
              recipient_email: { type: 'text', fields: { raw: { type: 'keyword' } } },
              subject: { type: 'text' },
              body: { type: 'text' },
              status: { type: 'keyword' },
              scheduled_for: { type: 'date' },
              sent_at: { type: 'date' },
              preview_url: { type: 'keyword' },
            },
          },
        },
      });
      console.log(`[Elastic] Created index "${DISPATCH_INDEX}"`);
    } else {
      console.log(`[Elastic] Index "${DISPATCH_INDEX}" ready`);
    }
  } catch (err) {
    console.error('[Elastic] Index init warning:', (err as Error).message);
  }
}