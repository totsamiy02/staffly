import type { QueryClient } from '@tanstack/react-query';

export function clearSessionQueries(client: QueryClient) {
  // Both endpoints omit credentials and contain no account/tenant data. Keep
  // their active readers alive while authentication is restored or cleared.
  const publicKeys = new Set(['public-content', 'public-guide-catalog', 'legal-operator', 'registration-documents']);
  client.removeQueries({ predicate: query => !publicKeys.has(String(query.queryKey[0])) });
  client.getMutationCache().clear();
}

// Announcements poll independently of the authenticated event stream.
// A reconnect still refreshes every private query, including newly added keys.
export function refreshLiveQueries(client: QueryClient) {
  return client.invalidateQueries({
    refetchType: 'active',
    predicate: query => query.queryKey[0] !== 'public-content'
      || query.queryKey[1] !== 'announcement'
      || query.isStaleByTime(30_000),
  });
}
