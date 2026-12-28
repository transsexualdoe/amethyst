import { developerToken, expect, test } from './support/app';

test('signs in through Apple’s window, stays signed in, and signs out', async ({ launch }) => {
  const app = await launch();
  const { page, apple, sidebar } = app;
  await app.open('Songs');
  await expect(page.getByRole('heading', { name: 'Your library lives here' })).toBeVisible();

  const popup = await app.openSignIn();
  expect(new URL(popup.url()).host).toBe('authorize.music.apple.com');
  // Apple's page must not get the app's own powers.
  await expect(popup.locator('#bridge')).toHaveText('hidden');
  await popup.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/^80 songs/)).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Sunday Cleaning' })).toBeVisible();
  expect(app.electron.windows()).toHaveLength(1);
  const personal = apple.requests.filter(({ path }) => path.startsWith('/v1/me/library'));
  expect(new Set(personal.map(({ userToken }) => userToken))).toEqual(new Set(['test-user-token']));

  await app.restart();
  await expect(app.button('Apple Music Signed in')).toBeVisible();
  await app.openAdvancedSettings();
  await app.button('Sign Out').click();
  await app.page.keyboard.press('Escape');
  await expect(app.button('Sign In Playing previews only')).toBeVisible();
  await expect(app.sidebar.getByRole('button', { name: 'Sunday Cleaning' })).toBeHidden();
  await app.restart();
  await expect(app.button('Sign In Playing previews only')).toBeVisible();
});

test('copes with a sign-in that is not finished', async ({ launch }) => {
  const app = await launch();
  for (const ending of ['close', 'decline'] as const) {
    app.apple.signIn = ending;
    const popup = await app.openSignIn();
    // The click closes the window, sometimes before Playwright has finished clicking.
    const click = popup.getByRole('button', { name: 'Continue' }).click().catch(() => undefined);
    await Promise.all([popup.waitForEvent('close'), click]);
    await expect(app.button('Sign In Playing previews only')).toBeEnabled();
  }
  app.apple.signIn = 'accept';
  await app.signIn();
});

test('explains what an account without a subscription can play', async ({ launch }) => {
  const app = await launch({ isSignedIn: true, hasSubscription: false });
  await expect(app.button('Apple Music No subscription')).toBeVisible();
  await app.open('Songs');
  await app.row('Songs', 'Hedgerow').dblclick();
  await expect(app.page.getByText('Full songs need an active Apple Music subscription.')).toBeVisible();
  await app.open('Browse');
  await app.row('Top Songs', 'Violet Hour').dblclick();
  await expect(app.display).toContainText('PREVIEW');
});

test('replaces and removes the developer token', async ({ launch }) => {
  const app = await launch();
  const { page, apple } = app;
  const newer = developerToken({ days: 120 });
  await app.openAdvancedSettings();
  await app.button('Replace…').click();
  await page.getByLabel('Apple developer token').fill(newer);
  apple.requests.length = 0;
  await app.button('Save and Connect').click();
  await expect.poll(() => apple.requests.some(({ developerToken: sent }) => sent === `Bearer ${newer}`)).toBe(true);

  await expect(page.getByRole('heading', { name: 'Listen Now' })).toBeVisible();
  await app.openAdvancedSettings();
  await app.button('Remove').click();
  await expect(page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
});

test('returns to the setup when Apple refuses the token', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  app.apple.rejectsDeveloperToken = true;
  await app.openAdvancedSettings();
  await app.page.getByLabel('Apple developer token').fill(developerToken());
  await app.button('Save and Connect').click();
  const problem = app.page.getByRole('dialog', { name: 'Settings' }).getByRole('alert');
  await expect(problem).toContainText('Apple did not accept the developer token.');
  app.apple.rejectsDeveloperToken = false;
  await app.button('Replace…').click();
  await app.page.getByLabel('Apple developer token').fill(developerToken({ days: 120 }));
  await app.button('Save and Connect').click();
  await expect(problem).toBeHidden();
  await app.page.keyboard.press('Escape');
  await app.open('Listen Now');
  await expect(app.page.getByRole('heading', { name: 'Listen Now' })).toBeVisible();
});
