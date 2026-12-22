/**
 * Adds the Google Fonts of a menu design without holding up the page: a <link> in
 * index.html would keep the screen blank for as long as Google takes to answer.
 */
export function loadFonts(families: string) {
  const href = `https://fonts.googleapis.com/css2?family=${families}&display=swap`;
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}
