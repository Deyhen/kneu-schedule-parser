import { load } from 'cheerio';
import fetchCookie from 'fetch-cookie';
import { EnvController } from '../controllers/EnvController';

const envController = EnvController.init();

const scheduleUrl = new URL('https://rozklad.kneu.edu.ua/current');
const authOrigin = 'https://auth.kneu.edu.ua';

export async function getScheduleHtml() {
  const username = envController.get('USER_LOGIN');
  const password = envController.get('USER_PASSWORD');
  if (!username || !password) {
    throw new Error('Set USER_LOGIN and USER_PASSWORD to sign in to KNEU');
  }

  const fetchWithCookie = fetchCookie(fetch);
  const loginPage = await fetchWithCookie(scheduleUrl.href);
  if (!loginPage.ok) {
    throw new Error(`Could not open the KNEU schedule (HTTP ${loginPage.status})`);
  }

  const loginUrl = new URL(loginPage.url);
  if (loginUrl.origin === scheduleUrl.origin && loginUrl.pathname === scheduleUrl.pathname) {
    return loginPage.text();
  }
  if (loginUrl.origin !== authOrigin || loginUrl.pathname !== '/oauth') {
    throw new Error('The KNEU schedule redirected to an unexpected login page');
  }

  const $ = load(await loginPage.text());
  const loginForm = $('input[name="LoginForm[password]"]').closest('form');
  const csrfInput = loginForm
    .find('input[type="hidden"][name="_token"], input[type="hidden"][name="csrf_token"]')
    .first();
  const tokenName = csrfInput.attr('name');
  const tokenValue = csrfInput.val();
  if (!tokenName || typeof tokenValue !== 'string' || !tokenValue.trim()) {
    throw new Error('The KNEU login form is missing a CSRF token');
  }

  const loginAction = new URL(loginForm.attr('action') || loginPage.url, loginUrl);
  if (loginAction.origin !== authOrigin || loginAction.pathname !== '/oauth') {
    throw new Error('The KNEU login form has an unexpected submission URL');
  }

  const body = new URLSearchParams({
    [tokenName]: tokenValue,
    'LoginForm[username]': username,
    'LoginForm[password]': password,
    'LoginForm[rememberMe]': '1',
  });

  const loginResult = await fetchWithCookie(loginAction.href, { method: 'POST', body });
  if (!loginResult.ok) {
    throw new Error(`KNEU login failed (HTTP ${loginResult.status})`);
  }

  const schedule = await fetchWithCookie(scheduleUrl.href);
  if (!schedule.ok) {
    throw new Error(`Could not fetch the KNEU schedule (HTTP ${schedule.status})`);
  }
  const resultUrl = new URL(schedule.url);
  if (resultUrl.origin !== scheduleUrl.origin || resultUrl.pathname !== scheduleUrl.pathname) {
    throw new Error('KNEU did not return the schedule after login');
  }

  return schedule.text();
}
