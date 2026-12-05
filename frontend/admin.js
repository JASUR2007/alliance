const signIn = document.querySelector('#sign-in');
const signOut = document.querySelector('#sign-out');
const dashboard = document.querySelector('#dashboard');
const error = document.querySelector('#error');
const projectForm = document.querySelector('#new-project');
const table = document.querySelector('#projects');
const rows = table.tBodies[0];
const statuses = ['Planned', 'Active', 'Completed'];
let token = '';
let projects = [];

function showError(message = '') {
  error.textContent = message;
  error.hidden = !message;
}

function lock() {
  token = '';
  projects = [];
  signIn.reset();
  signIn.hidden = false;
  signOut.hidden = true;
  dashboard.hidden = true;
  render();
}

async function api(path, method = 'GET', body) {
  const response = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) lock();
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}

function render() {
  document.querySelector('#total').textContent = projects.length;
  for (const status of statuses) {
    document.querySelector(`#${status.toLowerCase()}`).textContent =
      projects.filter(project => project.status === status).length;
  }
  rows.replaceChildren();
  for (const project of projects) {
    const row = rows.insertRow();
    row.insertCell().textContent = project.name;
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
  table.hidden = !projects.length;
  document.querySelector('#empty').hidden = Boolean(projects.length);
}

async function submit(control, action) {
  control.disabled = true;
  signOut.disabled = true;
  showError();
  try {
    await action();
  } catch (failure) {
    showError(failure.message);
  } finally {
    control.disabled = false;
    signOut.disabled = false;
  }
}

signIn.addEventListener('submit', async event => {
  event.preventDefault();
  token = document.querySelector('#token').value;
  await submit(event.submitter, async () => {
    projects = await api('/api/projects');
    signIn.reset();
    signIn.hidden = true;
    signOut.hidden = false;
    dashboard.hidden = false;
    render();
  });
});

signOut.addEventListener('click', () => {
  lock();
  showError();
});

projectForm.addEventListener('submit', async event => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(projectForm));
  await submit(event.submitter, async () => {
    projects.unshift(await api('/api/projects', 'POST', fields));
    projectForm.reset();
    render();
  });
});
