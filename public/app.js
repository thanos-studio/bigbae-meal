import { addDays, dateKey, getSchoolDate, getUpcomingWeekdays, getWeekStart, getWeekdays, isoDate } from './dates.js';

const weekdayFormatter = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', weekday: 'short' });
const MINUTE = 60_000;
const NOTICE_KEY = 'bigbae-meal-notice';

const mealPlan = document.querySelector('#meal-plan');
const dateRanges = document.querySelectorAll('[data-date-range]');
const todayDate = document.querySelector('#today-date');
const todayCalories = document.querySelector('#today-calories');
const todayContent = document.querySelector('#today-content');
const lunchCountdown = document.querySelector('#lunch-countdown');
const loadError = document.querySelector('#load-error');
const retryButton = document.querySelector('#retry');
const retryToday = document.querySelector('#retry-today');
const previousWeek = document.querySelector('#previous-week');
const nextWeek = document.querySelector('#next-week');
const printButton = document.querySelector('#print');
const announcement = document.querySelector('#announcement');
const notice = document.querySelector('#notice');
const noticeClose = document.querySelector('#notice-close');
const pending = new Map();

let schoolDate;
let todayHasLunch = false;
let selectedWeek;
let weekRequest = 0;

function formatDate(date, padDay = false) {
  const day = String(date.getUTCDate());
  return `${date.getUTCMonth() + 1}월 ${padDay ? day.padStart(2, '0') : day}일`;
}

function renderDate(element, date) {
  const weekday = document.createElement('span');
  weekday.className = 'weekday';
  weekday.textContent = `(${weekdayFormatter.format(date)})`;
  element.dateTime = isoDate(date);
  element.replaceChildren(formatDate(date, true), ' ', weekday);
}

function renderMenu(container, lunch, message) {
  if (!lunch?.dishes.length) {
    const status = document.createElement('p');
    status.className = 'meal-status';
    status.textContent = message;
    container.replaceChildren(status);
    return;
  }

  const menu = document.createElement('ul');
  menu.className = 'dishes';
  menu.setAttribute('role', 'list');

  lunch.dishes.forEach((dish, index) => {
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = dish;
    item.append(name);

    const allergens = lunch.allergens?.[index];
    if (allergens?.length) {
      const numbers = document.createElement('small');
      const label = document.createElement('span');
      label.className = 'visually-hidden';
      label.textContent = '알레르기 번호 ';
      numbers.append(label, `(${allergens.join(', ')})`);
      item.append(numbers);
    }

    menu.append(item);
  });

  container.replaceChildren(menu);
}

function renderWeek(days, lunches, message) {
  mealPlan.replaceChildren(...days.map(date => {
    const column = document.createElement('article');
    column.className = isoDate(date) === isoDate(schoolDate) ? 'day-column is-today' : 'day-column';
    const heading = document.createElement('h3');
    heading.className = 'date-heading';
    const time = document.createElement('time');
    renderDate(time, date);
    heading.append(time);
    if (column.classList.contains('is-today')) {
      const badge = document.createElement('span');
      badge.className = 'today-badge';
      badge.textContent = '오늘';
      heading.append(badge);
    }

    const content = document.createElement('div');
    content.className = 'day-content';
    renderMenu(content, lunches?.[dateKey(date)], message);
    column.append(heading, content);
    return column;
  }));
  mealPlan.hidden = false;
}

function fetchMeals(query) {
  if (!pending.has(query)) {
    const request = fetch(`/api/meals?${query}`, { signal: AbortSignal.timeout(12000) })
      .then(response => {
        if (!response.ok) throw new Error(`Meal request failed: ${response.status}`);
        return response.json();
      })
      .finally(() => pending.delete(query));
    pending.set(query, request);
  }
  return pending.get(query);
}

async function loadWeek(monday) {
  selectedWeek = monday;
  const request = ++weekRequest;
  const days = getWeekdays(monday);
  const range = `${formatDate(monday)} ~ ${formatDate(days.at(-1))}`;
  dateRanges.forEach(element => { element.textContent = range; });
  document.title = `급식 식단표 ${isoDate(monday)} · 선린인터넷고등학교`;
  loadError.hidden = true;
  printButton.disabled = true;
  mealPlan.setAttribute('aria-busy', 'true');
  renderWeek(days, null, '불러오는 중');

  try {
    const lunches = await fetchMeals(`week=${isoDate(monday)}`);
    if (request !== weekRequest) return;

    renderWeek(days, lunches, '식단 없음');
    printButton.disabled = false;
    announcement.textContent = `${range} 식단표를 불러왔어요.`;
  } catch {
    if (request !== weekRequest) return;

    renderWeek(days, null, '불러오지 못했어요');
    loadError.hidden = false;
    announcement.textContent = '급식을 불러오지 못했어요.';
  } finally {
    if (request === weekRequest) mealPlan.removeAttribute('aria-busy');
  }
}

async function loadToday(date) {
  renderDate(todayDate, date);
  todayHasLunch = false;
  lunchCountdown.hidden = true;
  todayCalories.hidden = true;
  retryToday.hidden = true;
  renderMenu(todayContent, null, '불러오는 중');

  const weekday = date.getUTCDay();
  const query = weekday === 0 || weekday === 6 ? `date=${isoDate(date)}` : `week=${isoDate(getWeekStart(date))}`;
  try {
    const lunches = await fetchMeals(query);
    if (date !== schoolDate) return;

    const lunch = lunches[dateKey(date)];
    todayCalories.textContent = lunch?.calories ?? '';
    todayCalories.hidden = !todayCalories.textContent;
    renderMenu(todayContent, lunch, '오늘 식단 없음');
    todayHasLunch = Boolean(lunch?.dishes.length);
    renderCountdown();
  } catch {
    if (date !== schoolDate) return;

    renderMenu(todayContent, null, '급식을 불러오지 못했어요.');
    retryToday.hidden = false;
  }
}

function renderCountdown(now = new Date()) {
  const weekday = schoolDate.getUTCDay();
  const lunchTime = Date.parse(`${isoDate(schoolDate)}T12:30:00+09:00`);
  const minutesLeft = Math.ceil((lunchTime - now.getTime()) / MINUTE);
  lunchCountdown.hidden = !todayHasLunch || weekday === 0 || weekday === 6 || minutesLeft <= 0;
  if (lunchCountdown.hidden) return;

  const hours = Math.floor(minutesLeft / 60);
  const minutes = minutesLeft % 60;
  const parts = [];
  if (hours) parts.push(`${hours}시간`);
  if (minutes) parts.push(`${minutes}분`);
  lunchCountdown.textContent = `(${parts.join(' ')} 뒤)`;
}

function getDefaultWeek(date) {
  return getWeekStart(getUpcomingWeekdays(date)[0]);
}

function updateClock() {
  const now = new Date();
  const date = getSchoolDate(now);
  if (date.getTime() !== schoolDate?.getTime()) {
    const followDefaultWeek = !selectedWeek || selectedWeek.getTime() === getDefaultWeek(schoolDate).getTime();
    schoolDate = date;
    loadToday(date);
    loadWeek(followDefaultWeek ? getDefaultWeek(date) : selectedWeek);
  }
  renderCountdown(now);
}

function tick() {
  updateClock();
  setTimeout(tick, MINUTE - (Date.now() % MINUTE));
}

previousWeek.addEventListener('click', () => loadWeek(addDays(selectedWeek, -7)));
nextWeek.addEventListener('click', () => loadWeek(addDays(selectedWeek, 7)));
retryButton.addEventListener('click', () => loadWeek(selectedWeek));
retryToday.addEventListener('click', () => loadToday(schoolDate));
printButton.addEventListener('click', () => window.print());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateClock();
});
function showNotice() {
  try {
    if (localStorage.getItem(NOTICE_KEY)) return;
    localStorage.setItem(NOTICE_KEY, '1');
  } catch {}
  if (typeof notice.showModal === 'function') notice.showModal();
}

noticeClose.addEventListener('click', () => notice.close());
showNotice();
tick();
previousWeek.disabled = false;
nextWeek.disabled = false;
