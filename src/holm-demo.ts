import { preferredThemeId, preferredTheme } from './preferred-theme';

// Included only by the Holm homepage. The embedded widget itself is unchanged.
async function loadDemo() {
  const response = await fetch('/api/widget-config');
  if (!response.ok) return;
  const config: { repository?: string | null } = await response.json();
  if (!config.repository) return;
  const placeholder = document.getElementById('holm-demo');
  if (!placeholder) return;
  const script = document.createElement('script');
  script.src = new URL('/client.js', location.href).href;
  script.setAttribute('repo', config.repository);
  script.setAttribute('issue-term', 'homepage');
  const selected = (document.getElementById('theme') as HTMLSelectElement | null)?.value || 'github-light';
  script.setAttribute('theme', selected === preferredThemeId ? preferredTheme : selected);
  script.crossOrigin = 'anonymous';
  script.async = true;
  placeholder.insertAdjacentElement('beforebegin', script);
}

loadDemo().catch(() => {
  // Keep the existing configuration form usable if the optional demo is unavailable.
  console.warn('Utterances homepage demo is not configured or could not be loaded.');
});

export {};
