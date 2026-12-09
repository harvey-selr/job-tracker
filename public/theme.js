// Applies the "brand" section of config.json to the page: colours, font, radii, logo, favicon
// and title. Only values that are present are applied; anything left out keeps the default in
// styles.css. Rebranding is done in config.json, not here.

const COLOR_VARS = {
  ground: '--ground', card: '--card', fill: '--fill', ink: '--ink', muted: '--muted', line: '--line',
  accent: '--accent', accentPress: '--accent-press', accentTint: '--accent-tint', onAccent: '--on-accent',
  danger: '--danger', dark: '--dark', onDark: '--on-dark',
};

// A CSS value from config is only used if the browser accepts it, so a typo can't break the page.
const valid = (prop, value) => typeof value === 'string' && CSS.supports(prop, value);

export function applyBrand(config = {}) {
  const brand = config.brand || {};
  const app = config.app || {};
  const root = document.documentElement.style;

  for (const [key, cssVar] of Object.entries(COLOR_VARS)) {
    const value = brand.colors?.[key];
    if (valid('color', value)) root.setProperty(cssVar, value);
  }

  const font = brand.font || {};
  if (font.file) {
    const face = new FontFace('Brand', `url(${JSON.stringify(encodeURI(font.file))})`, { weight: font.weights || '100 900', display: 'swap' });
    face.load().then(loaded => document.fonts.add(loaded)).catch(() => console.warn(`Could not load the brand font ${font.file}`));
  }
  if (typeof font.family === 'string' && font.family) {
    // 'Brand' is the font file above; without a file the named family is used directly.
    const stack = [font.file ? "'Brand'" : null, JSON.stringify(font.family), 'system-ui', '-apple-system', "'Segoe UI'", 'sans-serif'];
    root.setProperty('--font', stack.filter(Boolean).join(', '));
  }
  if (Number.isFinite(font.headingWeight)) root.setProperty('--w-heading', String(font.headingWeight));
  if (Number.isFinite(font.bodyWeight)) root.setProperty('--w-body', String(font.bodyWeight));
  if (valid('letter-spacing', font.tracking)) root.setProperty('--track', font.tracking);
  if (valid('letter-spacing', font.headingTracking)) root.setProperty('--track-heading', font.headingTracking);

  for (const key of ['field', 'card', 'pill']) {
    const value = brand.radius?.[key];
    if (Number.isFinite(value) && value >= 0) root.setProperty(`--r-${key}`, `${value}px`);
  }
  document.documentElement.classList.toggle('no-dot', brand.buttonDot === false);

  const logo = document.getElementById('brand-logo');
  const name = document.getElementById('brand-name');
  if (brand.logo) {
    name.textContent = brand.name || app.name || 'Jobs';
    // If the logo file can't be found, fall back to the name as text.
    logo.onerror = () => { logo.hidden = true; name.hidden = false; console.warn(`Could not load the logo ${brand.logo}`); };
    logo.src = brand.logo;
    logo.alt = brand.name || app.name || '';
    logo.hidden = false;
    name.hidden = true;
    if (Number.isFinite(brand.logoHeight)) root.setProperty('--logo-h', `${brand.logoHeight}px`);
  } else {
    logo.hidden = true;
    logo.removeAttribute('src');
    name.hidden = false;
    name.textContent = brand.name || app.name || 'Jobs';
  }
  // The app's own name sits beside the brand, unless it would just repeat it.
  const appName = document.getElementById('app-name');
  appName.textContent = app.name || '';
  appName.hidden = !app.name || !brand.name || app.name === brand.name;
  if (brand.favicon) document.getElementById('favicon').href = brand.favicon;
  document.title = [app.name, brand.name].filter(Boolean).join(' · ') || 'Jobs';
}
