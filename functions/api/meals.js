import { handleMeals } from '../../server/meals.js';

export async function onRequest({ request, env, waitUntil }) {
  const options = { apiKey: env.NEIS_API_KEY, allowSamples: true };
  const url = new URL(request.url);
  const week = url.searchParams.get('week');
  const cache = globalThis.caches?.default;
  if (request.method !== 'GET' || !options.apiKey || week === null || !cache) {
    return handleMeals(request, options);
  }

  url.search = new URLSearchParams({ week });
  const cached = await cache.match(url.href).catch(() => undefined);
  if (cached) return cached;

  const response = await handleMeals(request, options);
  if (response.ok) waitUntil(cache.put(url.href, response.clone()).catch(() => {}));
  return response;
}
