const savedKey = 'student-perks:saved';
const themeKey = 'student-perks:theme';

function read(key) {
  try {
    return globalThis.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    globalThis.localStorage.setItem(key, value);
  } catch {
    // The current page can still use its in-memory preferences.
  }
}

export function readSaved() {
  try {
    const data = JSON.parse(read(savedKey));
    return new Set(Array.isArray(data) ? data.filter(id => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export function writeSaved(saved) {
  write(savedKey, JSON.stringify([...saved]));
}

export function readTheme() {
  const theme = read(themeKey);
  return ['light', 'dark'].includes(theme) ? theme : null;
}

export function writeTheme(theme) {
  write(themeKey, theme);
}
