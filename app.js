'use strict';
const $ = id => document.getElementById(id);
const endpoint = 'https://gray-zone-warfare.fandom.com/api.php?action=parse&page=Ballistics&prop=text&format=json&formatversion=2&origin=*';
let rows = [], headers = [], sort = 0, direction = 1;
const collator = new Intl.Collator('en', {numeric:true, sensitivity:'base'});

const wiki = 'https://gray-zone-warfare.fandom.com';
const imageCache = 'gzw-ballistics-images-v1';
const ttl = 7 * 86400000;
const imageJobs = new Map();
const imageNames = new Map();
async function getImage(name) {
  const key = new URL('./image-cache/' + encodeURIComponent(name), location.href).href;
  const cache = await (globalThis.caches?.open(imageCache) ?? Promise.resolve(null)).catch(() => null);
  const hit = await cache?.match(key).catch(() => null);
  if (hit && Date.now() - Number(hit.headers.get('x-cached-at')) < ttl) {
    return URL.createObjectURL(await hit.blob());
  }
  const params = new URLSearchParams({action:'query', titles:'File:'+name+'_inspect.png', prop:'imageinfo', iiprop:'url', iiurlwidth:'320', format:'json', origin:'*', redirects:'1'});
  const response = await fetch(wiki+'/api.php?'+params, {credentials:'omit'});
  if (!response.ok) throw new Error('Image lookup failed');
  const data = await response.json();
  const info = Object.values(data.query?.pages ?? {})[0]?.imageinfo?.[0];
  const url = info?.thumburl || info?.url;
  if (!url || new URL(url).protocol !== 'https:') return null;
  try {
    const response = await fetch(url, {credentials:'omit'});
    if (!response.ok) throw new Error('Image download failed');
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) throw new Error('Invalid image');
    await cache?.put(key, new Response(blob, {headers:{'content-type':blob.type,'x-cached-at':String(Date.now())}})).catch(() => {});
    return URL.createObjectURL(blob);
  } catch { return url; }
}
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const img = entry.target;
    observer.unobserve(img);
    const name = img.dataset.imageName;
    if (!imageJobs.has(name)) imageJobs.set(name, getImage(name).catch(() => { imageJobs.delete(name); return null; }));
    imageJobs.get(name).then(url => {
      if (!img.isConnected) return;
      if (url) img.src = url;
      else img.replaceWith(document.createTextNode('—'));
    });
  }
}, {rootMargin:'150px'});
function appendPreview(cell, row) {
  const name = imageNames.get(row[1]) || row[1].replace(/\s+/g,'_');
  const img = document.createElement('img');
  img.alt = row[1]; img.className = 'preview';
  img.dataset.imageName = name;
  img.onerror = () => img.replaceWith(document.createTextNode('—'));
  cell.className = 'preview-cell'; cell.append(img); observer.observe(img);
}
function resizeTable() {
  const size = Number($('size').value);
  const scale = size / 100;
  const table = $('head').closest('table');
  table.style.setProperty('--preview-width', `${size}px`);
  table.style.setProperty('--table-font', `${15 * scale}px`);
  table.style.setProperty('--cell-padding', `${10 * scale}px`);
  $('size-value').textContent = `${size}%`;
  try { localStorage.setItem('gzw-table-size', String(size)); } catch {}
}
try { const saved = localStorage.getItem('gzw-table-size'); if (saved !== null) $('size').value = saved; } catch {}
$('size').oninput = resizeTable; resizeTable();

function expand(table) {
  const grid = [];
  [...table.rows].forEach((row, i) => {
    grid[i] ??= [];
    let j = 0;
    for (const cell of row.cells) {
      while (grid[i][j] !== undefined) j++;
      for (let r = i; r < i + cell.rowSpan; r++) {
        grid[r] ??= [];
        for (let c = j; c < j + cell.colSpan; c++) grid[r][c] = cell.textContent.trim().replace(/\s+/g,' ');
      }
      j += cell.colSpan;
    }
  });
  return grid;
}
function render() {
  const query = $('search').value.toLowerCase();
  const category = $('category').value;
  const grouped = $('group').checked;
  const filtered = rows.filter(r => (!category || r[0] === category) && r.join(' ').toLowerCase().includes(query));
  filtered.sort((a,b) => {
    if (grouped && a[0] !== b[0]) return collator.compare(a[0],b[0]);
    const x = a[sort], y = b[sort];
    if (!x || !y) return x ? -1 : y ? 1 : 0;
    const nx = parseFloat(x), ny = parseFloat(y);
    return direction * (sort >= 2 && Number.isFinite(nx) && Number.isFinite(ny) ? nx-ny : collator.compare(x,y));
  });
  observer.disconnect();
  $('head').replaceChildren(); $('body').replaceChildren();
  const hr = $('head').insertRow();
  const previewHeader = document.createElement('th'); previewHeader.textContent = 'Preview'; previewHeader.scope = 'col'; hr.append(previewHeader);
  headers.forEach((h,i) => {
    const th = document.createElement('th'); const button = document.createElement('button');
    th.scope = 'col'; th.setAttribute('aria-sort', i === sort ? (direction === 1 ? 'ascending':'descending') : 'none');
    button.textContent = h + (i === sort ? (direction === 1 ? ' ↑':' ↓') : '');
    button.onclick = () => { direction = sort === i ? -direction : 1; sort = i; render(); };
    th.append(button); hr.append(th);
  });
  let previous;
  for (const row of filtered) {
    if (grouped && previous !== row[0]) { const c = $('body').insertRow().insertCell(); c.colSpan = headers.length + 1; c.className = 'group'; c.textContent = row[0]; previous = row[0]; }
    const tr = $('body').insertRow();
    appendPreview(tr.insertCell(), row);
    row.forEach((value,i) => { const td = tr.insertCell(); td.textContent = value || '—'; if(i >= 5 && /^[012]$/.test(value)) td.className = 'rating-'+value; });
  }
  $('status').textContent = `${filtered.length} / ${rows.length} entries`;
}
async function load() {
  $('refresh').disabled = true; $('status').textContent = 'Loading live data…';
  try {
    const response = await fetch(endpoint, {cache:'no-store', credentials:'omit'});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (data.error) throw new Error(data.error.info);
    const doc = new DOMParser().parseFromString(data.parse.text,'text/html');
    const table = [...doc.querySelectorAll('table')].find(t => /Caliber/i.test(t.rows[0]?.textContent) && /Name/i.test(t.rows[0]?.textContent));
    if (!table) throw new Error('Source table not found');
    imageNames.clear();
    for (const tr of table.rows) {
      const cells = [...tr.cells].filter(c => c.tagName === 'TD');
      const cell = cells.length === 13 ? cells[1] : cells.length === 12 ? cells[0] : null;
      const href = cell?.querySelector('a[href^="/wiki/"]')?.getAttribute('href');
      if (href) {
        try { imageNames.set(cell.textContent.trim().replace(/\s+/g,' '), decodeURIComponent(href.slice(6).split(/[?#]/)[0])); } catch {}
      }
    }
    const grid = expand(table);
    const count = [...table.rows].findIndex(r => [...r.cells].some(c => c.tagName === 'TD'));
    if (count < 1) throw new Error('No data rows');
    headers = grid[count-1]; rows = grid.slice(count).filter(r => r.length === headers.length && r.every(v => typeof v === 'string'));
    if (!rows.length) throw new Error('No matching data');
    const selected = $('category').value;
    $('category').replaceChildren(new Option('All',''));
    [...new Set(rows.map(r => r[0]))].sort(collator.compare).forEach(v => $('category').add(new Option(v,v)));
    $('category').value = [...$('category').options].some(o => o.value === selected) ? selected : '';
    render();
  } catch(e) { $('status').textContent = `Unable to load live data: ${e.message}. Try refreshing or visit the source.`; }
  finally { $('refresh').disabled = false; }
}
$('search').oninput = render; $('category').onchange = render; $('group').onchange = render; $('refresh').onclick = load; load();
