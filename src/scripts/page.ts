// Starts a framework page: the theme switch, then the framework's own script (fetched only on a framework page).
import { initThemeToggle } from './theme';

document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((b) => initThemeToggle(b));
const framework = document.querySelector<HTMLElement>('[data-framework]');
if (framework) {
  import('./framework')
    .then((m) => m.initFramework(framework))
    .catch((err) => console.error('page: the framework failed to start', err));
}
