'use strict';
const $ = id => document.getElementById(id);
const endpoint = 'https://gray-zone-warfare.fandom.com/api.php?action=parse&page=Ballistics&prop=text&format=json&formatversion=2&origin=*';
let rows = [], headers = [], sort = 0, direction = 1;
const collator = new Intl.Collator('en', {numeric:true, sensitivity:'base'});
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
  $('head').replaceChildren(); $('body').replaceChildren();
  const hr = $('head').insertRow();
  headers.forEach((h,i) => {
    const th = document.createElement('th'); const button = document.createElement('button');
    th.scope = 'col'; th.setAttribute('aria-sort', i === sort ? (direction === 1 ? 'ascending':'descending') : 'none');
    button.textContent = h + (i === sort ? (direction === 1 ? ' ↑':' ↓') : '');
    button.onclick = () => { direction = sort === i ? -direction : 1; sort = i; render(); };
    th.append(button); hr.append(th);
  });
  let previous;
  for (const row of filtered) {
    if (grouped && previous !== row[0]) { const c = $('body').insertRow().insertCell(); c.colSpan = headers.length; c.className = 'group'; c.textContent = row[0]; previous = row[0]; }
    const tr = $('body').insertRow();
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
