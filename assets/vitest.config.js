import { defineConfig } from 'vitest/config';

// Tous les tests passent dans les trois fuseaux : celui du navigateur ne doit rien changer
const timezones = ['Europe/Paris', 'America/New_York', 'Asia/Tokyo'];

export default defineConfig({
    test: {
        environment: 'jsdom',
        setupFiles: ['./tests/setup.js'],
        include: ['tests/**/*.test.js'], // les tests de bout en bout (e2e/) passent par Playwright
        projects: timezones.map((timezone) => ({
            extends: true,
            test: { name: timezone, env: { TZ: timezone } },
        })),
    },
});
