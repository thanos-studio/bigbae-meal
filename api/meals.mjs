import { handleMeals } from '../server/meals.js';

export default {
  fetch(request) {
    return handleMeals(request, { apiKey: process.env.NEIS_API_KEY, allowSamples: true });
  },
};
