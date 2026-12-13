const root = document.getElementById('app-root');
const logoutBtn = document.getElementById('logout-btn');
const themeToggle = document.getElementById('theme-toggle');
const navNodes = document.getElementById('nav-nodes');
const navRuns = document.getElementById('nav-runs');

const state = {
  user: null,
  nodes: [],
  runs: [],
};

// Dark mode preference
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('kp_theme', theme);
  themeToggle.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
}

const savedTheme = localStorage.getItem('kp_theme') || 'light';
applyTheme(savedTheme);

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function apiFetch(url, options = {}) {
  let res;
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
  } catch {
    throw new Error('Could not reach KernelPulse right now. Check your network connection and try again.');
  }

  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok) {
    const msg = data && typeof data.error === 'string'
      ? data.error
      : `Request could not be completed (status ${res.status}). Please try again.`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

function updateNav(pathname) {
  const signedIn = Boolean(state.user);
  logoutBtn.classList.toggle('hidden', !signedIn);
  navNodes.setAttribute('aria-current', pathname === '/nodes' ? 'page' : 'false');
  navRuns.setAttribute('aria-current', pathname.startsWith('/runs') ? 'page' : 'false');
}

function navigate(pathname) {
  if (window.location.pathname !== pathname) {
    window.history.pushState({}, '', pathname);
  }
  renderRoute();
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[data-route]');
  if (link) {
    e.preventDefault();
    navigate(link.getAttribute('data-route'));
  }
});

window.addEventListener('popstate', renderRoute);

logoutBtn.addEventListener('click', async () => {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Clear client state even if offline
  }
  state.user = null;
  navigate('/login');
});

async function loadCurrentUser() {
  try {
    state.user = await apiFetch('/api/auth/me');
  } catch {
    state.user = null;
  }
}

function renderLogin(urlError = '') {
  updateNav('/login');
  root.innerHTML = `
    <section class="card" style="max-width: 480px; margin: 0 auto;">
      <h1>Sign in to KernelPulse</h1>
      <p class="muted">Track CPU, CUDA, and embedded benchmark telemetry with TDP wattage guardrails.</p>
      <div id="auth-status" role="status" class="${urlError ? 'banner banner-error' : 'hidden'}">${escapeHtml(urlError)}</div>

      <form id="auth-form">
        <div class="form-group">
          <label for="auth-email">Email address</label>
          <input id="auth-email" name="email" type="email" autocomplete="email" required>
        </div>
        <div class="form-group">
          <label for="auth-password">Password</label>
          <input id="auth-password" name="password" type="password" autocomplete="current-password" required>
        </div>
        <div class="stack-sm">
          <button type="submit" class="btn btn-primary" id="login-submit">Sign in</button>
          <button type="button" class="btn" id="register-submit">Create account</button>
        </div>
      </form>

      <hr style="border: 0; border-top: 1px solid var(--color-border); margin: var(--space-5) 0;">
      <p class="muted">Or continue with a verified social account:</p>
      <div class="stack-sm">
        <a class="btn" href="/api/auth/google">Sign in with Google</a>
        <a class="btn" href="/api/auth/github">Sign in with GitHub</a>
      </div>
    </section>
  `;

  const form = document.getElementById('auth-form');
  const statusEl = document.getElementById('auth-status');
  const loginBtn = document.getElementById('login-submit');
  const regBtn = document.getElementById('register-submit');

  async function submitAuth(endpoint) {
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    statusEl.className = 'banner';
    statusEl.innerHTML = '<span class="spinner" aria-hidden="true"></span>Signing you in...';
    loginBtn.disabled = true;
    regBtn.disabled = true;

    try {
      state.user = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      navigate('/nodes');
    } catch (err) {
      statusEl.className = 'banner banner-error';
      statusEl.textContent = err.message;
      loginBtn.disabled = false;
      regBtn.disabled = false;
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitAuth('/api/auth/login');
  });

  regBtn.addEventListener('click', () => {
    if (form.reportValidity()) {
      submitAuth('/api/auth/register');
    }
  });
}

async function renderNodes() {
  updateNav('/nodes');
  // Immediate loading skeleton (reserves card height so nothing jumps)
  root.innerHTML = `
    <section>
      <div class="stack-sm" style="justify-content: space-between; margin-bottom: var(--space-4);">
        <div>
          <h1>Active Hardware Nodes</h1>
          <p class="muted">Signed in as ${escapeHtml(state.user.email)} (${escapeHtml(state.user.role)})</p>
        </div>
        <a href="/runs/new" data-route="/runs/new" class="btn btn-primary">Log Benchmark Run</a>
      </div>
      <div id="nodes-feedback" role="status"></div>
      <div id="nodes-list" class="card-grid">
        <div class="skeleton-card" aria-hidden="true"></div>
        <div class="skeleton-card" aria-hidden="true"></div>
        <div class="skeleton-card" aria-hidden="true"></div>
      </div>
    </section>
  `;

  const listEl = document.getElementById('nodes-list');
  const feedbackEl = document.getElementById('nodes-feedback');

  try {
    const nodes = await apiFetch('/api/nodes');
    state.nodes = nodes;
    if (!nodes.length) {
      listEl.innerHTML = '';
      feedbackEl.className = 'card';
      feedbackEl.innerHTML = `
        <h2>No active hardware nodes registered</h2>
        <p class="muted">This directory lists compute targets available for CUDA, CPU, and embedded profiling runs. Seed or register an active node to start logging runs.</p>
      `;
      return;
    }

    listEl.innerHTML = nodes
      .map(
        (n) => `
      <article class="node-card">
        <div>
          <h2>${escapeHtml(n.name)}</h2>
          <p class="muted">${escapeHtml(n.architecture)} &middot; ${escapeHtml(n.memory_gb)} GB memory</p>
        </div>
        <div class="stack-sm" style="justify-content: space-between;">
          <span class="badge">Max TDP: ${escapeHtml(n.max_watts)}W</span>
          <a href="/runs/new" data-route="/runs/new" class="btn">Use node</a>
        </div>
      </article>`
      )
      .join('');
  } catch (err) {
    listEl.innerHTML = '';
    feedbackEl.className = 'banner banner-error';
    feedbackEl.innerHTML = `
      <p>${escapeHtml(err.message)}</p>
      <button type="button" class="btn" id="retry-nodes">Retry loading nodes</button>
    `;
    document.getElementById('retry-nodes').addEventListener('click', renderNodes);
  }
}

async function renderRuns() {
  updateNav('/runs/new');
  root.innerHTML = `
    <section class="card">
      <h1>Log Benchmark Run</h1>
      <p class="muted">Paste raw profiler logs for AI extraction, or enter execution time and wattage manually.</p>

      <div class="form-group">
        <label for="profiler-log">Raw profiler output (optional — sent to Gemini 3.5 Flash-Lite)</label>
        <textarea id="profiler-log" placeholder="Example: nvprof kernel_gemm runtime: 14.2ms avg_power: 185W"></textarea>
      </div>
      <div class="stack-sm" style="margin-bottom: var(--space-4);">
        <button type="button" class="btn" id="parse-btn">Extract metrics with Gemini</button>
        <span class="muted">Only the pasted log text is sent; no account data leaves the app.</span>
      </div>
      <div id="parse-status" role="status" class="hidden"></div>

      <form id="run-form">
        <div class="form-row">
          <div class="form-group">
            <label for="run-node">Hardware node</label>
            <select id="run-node" name="nodeId" required>
              <option value="">Loading hardware nodes...</option>
            </select>
          </div>
          <div class="form-group">
            <label for="run-runtime">Execution runtime (ms)</label>
            <input id="run-runtime" name="runtimeMs" type="number" step="any" min="0.001" required>
          </div>
          <div class="form-group">
            <label for="run-wattage">Peak power draw (W)</label>
            <input id="run-wattage" name="wattage" type="number" step="any" min="0.1" required>
          </div>
        </div>
        <div id="run-submit-status" role="status" class="hidden"></div>
        <button type="submit" class="btn btn-primary" id="run-submit-btn">Log Benchmark Run</button>
      </form>
    </section>

    <section>
      <h2>Recorded Benchmark Runs</h2>
      <div id="runs-feedback" role="status"></div>
      <div id="runs-list" class="card-grid">
        <div class="skeleton-card" aria-hidden="true"></div>
        <div class="skeleton-card" aria-hidden="true"></div>
      </div>
    </section>
  `;

  const nodeSelect = document.getElementById('run-node');
  const parseBtn = document.getElementById('parse-btn');
  const parseStatus = document.getElementById('parse-status');
  const runForm = document.getElementById('run-form');
  const runSubmitBtn = document.getElementById('run-submit-btn');
  const runSubmitStatus = document.getElementById('run-submit-status');
  const runsFeedback = document.getElementById('runs-feedback');
  const runsList = document.getElementById('runs-list');

  function paintRuns(runs) {
    state.runs = runs;
    if (!runs.length) {
      runsList.innerHTML = '';
      runsFeedback.className = 'card';
      runsFeedback.innerHTML = `
        <h3>No benchmark runs logged yet</h3>
        <p class="muted">This list shows your recorded execution times and wattage checks. Submit the form above to record your first benchmark run.</p>
      `;
      return;
    }
    runsFeedback.className = '';
    runsFeedback.innerHTML = '';
    runsList.innerHTML = runs
      .map(
        (r) => `
      <article class="run-card" data-run-id="${escapeHtml(r.id)}">
        <div>
          <h3>Run #${escapeHtml(r.id)} &mdash; ${escapeHtml(r.node_name || 'Node ' + r.node_id)}</h3>
          <p class="muted">Runtime: <strong>${escapeHtml(r.runtime_ms)} ms</strong> &middot; Power: <strong>${escapeHtml(r.wattage)}W</strong></p>
        </div>
        <div class="stack-sm" style="justify-content: space-between;">
          <span class="badge">User #${escapeHtml(r.user_id)}</span>
          <button type="button" class="btn btn-danger delete-run-btn" data-id="${escapeHtml(r.id)}">Delete run</button>
        </div>
      </article>`
      )
      .join('');

    runsList.querySelectorAll('.delete-run-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        btn.disabled = true;
        btn.textContent = 'Deleting...';
        try {
          await apiFetch(`/api/runs/${id}`, { method: 'DELETE' });
          paintRuns(state.runs.filter((item) => String(item.id) !== String(id)));
          runSubmitStatus.className = 'banner banner-ok';
          runSubmitStatus.textContent = `Benchmark run #${id} was deleted.`;
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Delete run';
          runSubmitStatus.className = 'banner banner-error';
          runSubmitStatus.textContent = err.message;
        }
      });
    });
  }

  // Load nodes and runs in parallel
  try {
    const [nodes, runs] = await Promise.all([apiFetch('/api/nodes'), apiFetch('/api/runs')]);
    state.nodes = nodes;
    if (nodes.length) {
      nodeSelect.innerHTML = nodes
        .map((n) => `<option value="${escapeHtml(n.id)}">${escapeHtml(n.name)} (max ${escapeHtml(n.max_watts)}W)</option>`)
        .join('');
    } else {
      nodeSelect.innerHTML = '<option value="">No active nodes available</option>';
    }
    paintRuns(runs);
  } catch (err) {
    runsList.innerHTML = '';
    runsFeedback.className = 'banner banner-error';
    runsFeedback.innerHTML = `
      <p>${escapeHtml(err.message)}</p>
      <button type="button" class="btn" id="retry-runs">Retry loading runs</button>
    `;
    document.getElementById('retry-runs').addEventListener('click', renderRuns);
  }

  parseBtn.addEventListener('click', async () => {
    const rawText = document.getElementById('profiler-log').value.trim();
    if (!rawText) {
      parseStatus.className = 'banner banner-warn';
      parseStatus.textContent = 'Paste a profiler log snippet first, or type runtime and wattage manually below.';
      return;
    }

    parseBtn.disabled = true;
    parseStatus.className = 'banner';
    parseStatus.innerHTML = '<span class="spinner" aria-hidden="true"></span>Thinking &mdash; parsing profiler log (a sleeping free server may take up to 50 seconds)...';

    try {
      const result = await apiFetch('/api/runs/parse', {
        method: 'POST',
        body: JSON.stringify({ rawText }),
      });
      document.getElementById('run-runtime').value = result.runtimeMs;
      document.getElementById('run-wattage').value = result.wattage;

      if (result.source === 'fallback') {
        parseStatus.className = 'banner banner-warn';
        parseStatus.innerHTML = `<strong>Fallback rule suggestion (verify before saving):</strong> Gemini was unavailable, so the local parser suggested ${escapeHtml(result.runtimeMs)} ms and ${escapeHtml(result.wattage)}W. Review or edit the fields before saving.`;
      } else {
        parseStatus.className = 'banner banner-ok';
        parseStatus.innerHTML = `<strong>Model suggestion (verify before saving):</strong> Gemini 3.5 Flash-Lite suggested ${escapeHtml(result.runtimeMs)} ms and ${escapeHtml(result.wattage)}W. Nothing is saved until you click Log Benchmark Run.`;
      }
    } catch (err) {
      parseStatus.className = 'banner banner-warn';
      parseStatus.textContent = `Model extraction failed: ${err.message} You can still enter runtime and wattage manually below.`;
    } finally {
      parseBtn.disabled = false;
    }
  });

  runForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    runSubmitBtn.disabled = true;
    runSubmitStatus.className = 'banner';
    runSubmitStatus.innerHTML = '<span class="spinner" aria-hidden="true"></span>Validating wattage envelope and saving run...';

    try {
      const created = await apiFetch('/api/runs', {
        method: 'POST',
        body: JSON.stringify({
          nodeId: Number(nodeSelect.value),
          runtimeMs: Number(document.getElementById('run-runtime').value),
          wattage: Number(document.getElementById('run-wattage').value),
        }),
      });
      const node = state.nodes.find((n) => Number(n.id) === Number(created.nodeId));
      const nextRuns = [
        {
          id: created.id,
          user_id: created.userId,
          node_id: created.nodeId,
          runtime_ms: created.runtimeMs,
          wattage: created.wattage,
          node_name: node ? node.name : `Node ${created.nodeId}`,
        },
        ...state.runs,
      ];
      paintRuns(nextRuns);
      runSubmitStatus.className = 'banner banner-ok';
      runSubmitStatus.textContent = `Saved benchmark run #${created.id} (${created.runtimeMs} ms at ${created.wattage}W).`;
      document.getElementById('run-runtime').value = '';
      document.getElementById('run-wattage').value = '';
    } catch (err) {
      runSubmitStatus.className = 'banner banner-error';
      runSubmitStatus.textContent = err.message;
    } finally {
      runSubmitBtn.disabled = false;
    }
  });
}

async function renderRoute() {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const urlError = params.get('error') || '';

  if (!state.user) {
    await loadCurrentUser();
  }

  if (path === '/login' || (!state.user && path === '/')) {
    renderLogin(urlError);
    return;
  }

  if (!state.user) {
    navigate('/login');
    return;
  }

  if (path === '/runs' || path === '/runs/new') {
    await renderRuns();
    return;
  }

  await renderNodes();
}

renderRoute();
