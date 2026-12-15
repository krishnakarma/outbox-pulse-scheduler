import { DISPATCH_INDEX, elasticClient } from '../config/elastic.js';
import { DispatchRow } from '../db/queries.js';

interface ElasticSearchBody<T> {
  hits: {
    hits: Array<{
      _source?: T;
    }>;
  };
}

export async function indexDispatchDocument(row: DispatchRow): Promise<void> {
  try {
    await elasticClient.index({
      index: DISPATCH_INDEX,
      id: row.id,
      refresh: true,
      body: {
        id: row.id,
        user_id: row.user_id,
        sender_id: row.sender_id,
        recipient_email: row.recipient_email,
        subject: row.subject,
        body: row.body,
        status: row.status,
        scheduled_for: row.scheduled_for,
        sent_at: row.sent_at,
        preview_url: row.preview_url,
      },
    });
  } catch (err) {
    console.error('[Elastic] Document index failed:', (err as Error).message);
  }
}

export async function searchUserDispatches(
  userId: string,
  queryText: string,
  statusFilter?: string
): Promise<DispatchRow[]> {
  const mustClauses: Record<string, unknown>[] = [{ term: { user_id: userId } }];

  if (statusFilter && statusFilter !== 'ALL') {
    mustClauses.push({ term: { status: statusFilter } });
  }

  if (queryText.trim()) {
    mustClauses.push({
      multi_match: {
        query: queryText.trim(),
        fields: ['recipient_email^3', 'subject^2', 'body'],
        fuzziness: 'AUTO',
      },
    });
  }

  const result = await elasticClient.search({
    index: DISPATCH_INDEX,
    size: 100,
    body: {
      query: {
        bool: {
          must: mustClauses,
        },
      },
      sort: [{ scheduled_for: { order: 'desc' } }],
    },
  });

  const body = result.body as ElasticSearchBody<DispatchRow>;

  return body.hits.hits
    .map((hit) => hit._source)
    .filter((doc): doc is DispatchRow => Boolean(doc));
}