import { defineConfig, devices } from '@playwright/test';

// Tests de bout en bout : une petite application Symfony (tests/E2E) servie par `php -S`,
// avec AssetMapper, Turbo et un Live Component, dans un vrai navigateur.
const port = Number(process.env.CRENO_E2E_PORT ?? 8133);
// Remplace Mercure, voir e2e/hub.js
const hub = `http://127.0.0.1:${port + 1000}`;
process.env.CRENO_E2E_HUB = hub;

export default defineConfig({
    testDir: './e2e',
    fullyParallel: false,
    workers: 1, // `php -S` ne traite qu'une requête à la fois
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    timeout: 20_000,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        baseURL: `http://127.0.0.1:${port}`,
        locale: 'en-US',
        trace: 'retain-on-failure',
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: [{
        command: `node e2e/hub.js ${port + 1000}`,
        url: `${hub}/health`,
        reuseExistingServer: !process.env.CI,
    }, {
        command: `php -S 127.0.0.1:${port} -t ../tests/E2E/public ../tests/E2E/public/index.php`,
        url: `http://127.0.0.1:${port}/other`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        stderr: 'ignore', // une ligne par connexion
    }],
});
