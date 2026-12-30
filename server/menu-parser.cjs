/**
 * Parse the public Galaxia lunch-menu HTML without a DOM dependency.
 * Keep only explicitly named meals; incomplete offerings are legitimate.
 */

const CODES = ['A', 'B', 'C', 'D'];

function decodeEntities(value) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  };
  return value
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (whole, code) => {
      if (code[0] === '#') {
        const number = code[1].toLowerCase() === 'x'
          ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isInteger(number) && number >= 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff)
          ? String.fromCodePoint(number) : '\ufffd';
      }
      return named[code.toLowerCase()] ?? whole;
    });
}

function textContent(fragment) {
  return decodeEntities(fragment
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()).replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function cellValue(cell) {
  const weightMatch = cell.match(/(?:Gramáž|Gramaz)\s*:\s*([^<]+)/i);
  const weight = weightMatch ? textContent(weightMatch[1]) : '';
  const withoutWeight = cell.replace(/<span\b[^>]*class=["'][^"']*gramaz[^"']*["'][^>]*>[\s\S]*?<\/span\s*>/i, '');
  return { name: textContent(withoutWeight), weight };
}

function parseDay(block, date) {
  const header = block.match(/<div\b[^>]*class=["'][^"']*day-header[^"']*["'][^>]*>([\s\S]*?)<\/div\s*>/i);
  const label = header ? textContent(header[1]) : date;
  const rows = [...block.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)];
  const meals = new Map();
  let duplicateMeal = false;
  let soup;
  let extra;
  for (const match of rows) {
    const cells = [...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td\s*>/gi)].map((m) => m[1]);
    if (cells.length < 2) continue;
    const caption = textContent(cells[0]);
    const value = cellValue(cells[1]);
    if (/^polievka\b/i.test(caption)) soup = value;
    else if (/^obloha\b/i.test(caption)) {
      const price = textContent(cells[0]).match(/(\d+[,.]\d{2})\s*€/);
      extra = { ...value, ...(price ? { price: `${price[1].replace(',', '.')} €` } : {}) };
    } else {
      const code = caption.match(/^([ABCD])\b/i)?.[1]?.toUpperCase();
      if (code) {
        if (meals.has(code)) duplicateMeal = true;
        const name = value.name.replace(/^FIT\s+/i, '').trim();
        const fit = /\bFIT\b/i.test(caption) || /^FIT\s+/i.test(value.name);
        meals.set(code, { code, name, weight: value.weight, ...(fit ? { fit: true } : {}) });
      }
    }
  }
  if (duplicateMeal) return null;
  const offered = CODES.map((code) => meals.get(code)).filter((meal) => meal?.name && !/^[-–—]+$/.test(meal.name));
  if (!offered.length) {
    // A greeting or missing day alone is not evidence that the restaurant is closed.
    if (/(?:^|\s)(?:zatvorené|nevaríme|nerozvážame)(?=\s|[.!,:;]|$)/iu.test(rows.map(row => textContent(row[1])).join(" "))) return { date, label, closed: true, soup: null, meals: [] };
    return null;
  }
  return { date, label, soup: soup?.name ? soup : null, meals: offered, ...(extra?.name ? { extra } : {}) };
}

function parseMenuHtml(html) {
  if (typeof html !== 'string') throw new TypeError('html must be a string');
  const safe = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  const scopeMatch = safe.match(/<div\b[^>]*id=["']obedne-menu["'][^>]*>([\s\S]*)/i);
  const scope = scopeMatch ? scopeMatch[1] : '';
  const starts = [...scope.matchAll(/<div\b[^>]*class=["'][^"']*menu-day[^"']*["'][^>]*datum_obedneho_menu=["']([^"']+)["'][^>]*>/gi)];
  const days = [];
  starts.forEach((match, index) => {
    const date = match[1];
    if (!validDate(date)) return;
    const start = match.index + match[0].length;
    const end = index + 1 < starts.length ? starts[index + 1].index : scope.length;
    const day = parseDay(scope.slice(start, end), date);
    if (day) days.push(day);
  });
  // Keep every real date, including shortened current weeks alongside older
  // complete weeks. Duplicate date blocks are ambiguous; never select one by accident.
  const counts = new Map();
  for (const match of starts) counts.set(match[1], (counts.get(match[1]) || 0) + 1);
  return days.filter(day => counts.get(day.date) === 1).sort((a, b) => a.date.localeCompare(b.date));
}

function menuDayFingerprint(day) {
  return JSON.stringify(day);
}


module.exports = { parseMenuHtml, menuDayFingerprint };
