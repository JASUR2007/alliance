const dashboard = document.querySelector('#dashboard');
const loading = document.querySelector('#loading');
const error = document.querySelector('#error');
const projectForm = document.querySelector('#new-project');
const table = document.querySelector('#projects');
const rows = table.tBodies[0];
const search = document.querySelector('#search');
const theme = document.querySelector('#theme');
const chart = document.querySelector('#activity-chart');
const breakdown = document.querySelector('#status-breakdown');
const statuses = ['Planned', 'Active', 'Completed'];
let projects = [];

function showError(message = '') {
  error.textContent = message;
  error.hidden = !message;
}

async function api(path, method = 'GET', body) {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}

function render() {
  document.querySelector('#total').textContent = projects.length;
  breakdown.replaceChildren();
  for (const status of statuses) {
    const count = projects.filter(project => project.status === status).length;
    document.querySelector(`#${status.toLowerCase()}`).textContent = count;
    const label = document.createElement('label');
    label.textContent = `${status} · ${count}`;
    const progress = document.createElement('progress');
    progress.max = Math.max(1, projects.length);
    progress.value = count;
    label.append(progress);
    breakdown.append(label);
  }
  renderActivity();
  renderRows();
}

function renderActivity() {
  const now = new Date();
  const monthLabel = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1));
    const key = date.toISOString().slice(0, 7);
    return {
      label: monthLabel.format(date),
      count: projects.filter(project => project.created_at.startsWith(key)).length,
    };
  });
  const max = Math.max(1, ...months.map(month => month.count));
  chart.replaceChildren();
  for (const month of months) {
    const item = document.createElement('li');
    const bar = document.createElement('span');
    bar.className = 'bar';
    bar.style.setProperty('--height', `${(month.count / max) * 100}%`);
    bar.textContent = month.count;
    item.append(bar, month.label);
    chart.append(item);
  }
}

function renderRows() {
  const query = search.value.trim().toLowerCase();
  const matching = projects.filter(project =>
    project.name.toLowerCase().includes(query) || project.status.toLowerCase().includes(query));
  rows.replaceChildren();
  for (const project of matching) {
    const row = rows.insertRow();
    row.insertCell().textContent = project.name;
    row.insertCell().textContent = project.created_at.slice(0, 10);
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Status for ${project.name}`);
    for (const status of statuses) select.add(new Option(status, status, false, project.status === status));
    select.addEventListener('change', async () => {
      await submit(select, async () => {
        const saved = await api(`/api/projects/${project.id}`, 'PATCH', { status: select.value });
        Object.assign(project, saved);
        render();
      });
      select.value = project.status;
    });
    row.insertCell().append(select);
  }
  table.hidden = !matching.length;
  const empty = document.querySelector('#empty');
  empty.textContent = projects.length ? 'No matching projects.' : 'No projects yet.';
  empty.hidden = Boolean(matching.length);
}

async function submit(control, action) {
  control.disabled = true;
  showError();
  try {
    await action();
  } catch (failure) {
    showError(failure.message);
  } finally {
    control.disabled = false;
  }
}

projectForm.addEventListener('submit', async event => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(projectForm));
  await submit(event.submitter, async () => {
    projects.unshift(await api('/api/projects', 'POST', fields));
    projectForm.reset();
    render();
  });
});

search.addEventListener('input', renderRows);

function setTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  theme.setAttribute('aria-pressed', String(dark));
}

setTheme(localStorage.getItem('alliance-theme') === 'dark');
theme.addEventListener('click', () => {
  const dark = !document.documentElement.classList.contains('dark');
  setTheme(dark);
  localStorage.setItem('alliance-theme', dark ? 'dark' : 'light');
});

try {
  projects = await api('/api/projects');
  render();
  dashboard.hidden = false;
  search.disabled = false;
} catch (failure) {
  showError(failure.message);
} finally {
  loading.hidden = true;
}
