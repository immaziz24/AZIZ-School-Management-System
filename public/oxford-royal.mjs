// Oxford Royal: the signed-in look. Visual layer only. This file decides whether the theme is on; oxford-royal.css holds the styles.
// Every style rule is scoped to html[data-theme="oxford-royal"], so the public Black & Gold website, the sign-in screens, Super Admin
// and each school's own public website never see it. The attribute is set only after sign-in and removed on sign-out.

// Portals switched on for everybody. Empty on purpose: each portal is added here only after it has been checked live.
// Portal keys: 'tuition', 'coaching', 'school'.
export const ENABLED = [];

const KEY = 'aziz-oxford-preview';
const NAVY = '#142C50';

// Preview switch for the owner and testers: open any page with ?oxford=1 to turn it on in this browser, ?oxford=0 to turn it off again.
function previewOn() {
  try {
    const q = new URLSearchParams(location.search).get('oxford');
    if (q === '1') localStorage.setItem(KEY, '1');
    if (q === '0') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === '1';
  } catch { return false; }
}

export function oxfordWanted(portal) { return ENABLED.includes(portal) || previewOn(); }

let fontsAdded = false;
function addFonts() {
  if (fontsAdded || typeof document === 'undefined') return;
  fontsAdded = true;
  const add = (attrs) => { const l = document.createElement('link'); for (const [k, v] of Object.entries(attrs)) l.setAttribute(k, v); document.head.append(l); };
  add({ rel: 'preconnect', href: 'https://fonts.googleapis.com' });
  add({ rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' });
  add({ rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700&family=Noto+Sans+Bengali:wght@400;500;600&family=Noto+Sans+Devanagari:wght@400;500;600&display=swap' });
}

let savedColour = null;
// on = a user is signed in and inside a portal. Returns true when the theme is now active.
export function oxfordOn(on, portal) {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const active = !!on && oxfordWanted(portal);
  if (active) {
    root.setAttribute('data-theme', 'oxford-royal');
    addFonts();
    if (meta) { if (savedColour === null) savedColour = meta.getAttribute('content'); meta.setAttribute('content', NAVY); }
  } else {
    root.removeAttribute('data-theme');
    if (meta && savedColour !== null) { meta.setAttribute('content', savedColour); savedColour = null; }
  }
  return active;
}
