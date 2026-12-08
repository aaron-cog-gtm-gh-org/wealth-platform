// Signs a Playwright page in to the modern app through the slice-006 sign-in gate, as the compare-* harnesses sign
// in to legacy Login.aspx. The session lives in that page's sessionStorage, so later goto()s stay signed in.
export async function signInModern(page, app, user = process.env.PV_USER ?? 'PVADMIN', pwd = process.env.PV_PWD ?? 'portfolio1') {
  await page.goto(`${app}/?screen=c360`);
  await page.fill('[data-testid=login-user]', user);
  await page.fill('[data-testid=login-pwd]', pwd);
  await Promise.all([page.waitForSelector('[data-testid=shell-user]', { timeout: 60000 }), page.click('[data-testid=login-submit]')]);
}
