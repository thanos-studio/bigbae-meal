import { handleMeals } from './server/meals.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/meals') {
      return handleMeals(request, { apiKey: env.NEIS_API_KEY, allowSamples: true });
    }
    return env.ASSETS.fetch(request);
  },
};
