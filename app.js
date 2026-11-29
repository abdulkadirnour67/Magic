(() => {
  const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const categories = {
    'Jaamacad': ['#7340c4', '#eddeff', '#42147c'],
    'Waxbarasho': ['#1c6baa', '#dcedfc', '#114780'],
    'Shaqo': ['#b46412', '#ffe9c5', '#744004'],
    'Gym': ['#117d65', '#d8f3e9', '#07523e'],
    'Kubad': ['#bd3f62', '#ffe1e9', '#8a2446'],
    'Shakhsi': ['#596780', '#e4eaf3', '#344259'],
    'Nasasho': ['#16717c', '#ddf3f6', '#12545d']
  };
  const categoryLabels = { Jaamacad: 'University', Waxbarasho: 'Study', Shaqo: 'Work', Gym: 'Gym', Kubad: 'Football', Shakhsi: 'Personal', Nasasho: 'Break' };
  const paths = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    print: '<path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7zM17 11h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
    filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
    save: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>'
  };
  const get = id => document.getElementById(id);
  const week = get('week');
  const editor = get('editor');
  const form = get('task-form');
  const error = get('form-error');
  let filter = '';
  let editId = null;
  let opener = null;
  let today = 0;
  let calendarStamp = '';
  let preview = true;
  let account = null;
  let revision = null;
  let loadingSession = true;
  let saving = false;

  async function api(path, data) {
    if (location.protocol === 'file:') {
      throw new Error('Open http://127.0.0.1:8000 to use your account.');
    }
    const response = await fetch('/api/' + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(15000)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Open the planner through the Magic server to use your account.');
    }
    const result = await response.json();
    if (!response.ok) {
      const failure = new Error(result.error || 'The server could not complete this request.');
      failure.status = response.status;
      throw failure;
    }
    return result;
  }

  function studentTasks() {
    return [
      ['University classes', 'Jaamacad', 1, '07:00', '15:00'],
      ['University classes', 'Jaamacad', 2, '07:00', '11:00'],
      ['University classes', 'Jaamacad', 3, '07:00', '15:00'],
      ['University classes', 'Jaamacad', 4, '07:00', '15:00'],
      ['Workout', 'Gym', 0, '17:00', '18:00'],
      ['Workout', 'Gym', 2, '17:00', '18:00'],
      ['Football practice', 'Kubad', 5, '16:30', '18:00'],
      ['Football practice', 'Kubad', 6, '16:00', '17:30']
    ].map(([title, category, day, start, end], index) => ({ id: 'sample-' + index, title, category, day, start, end }));
  }

  let tasks = [];

  async function commit(next, message) {
    if (!account || saving || authenticating) return false;
    saving = true;
    try {
      const result = await api('schedule', { accountId: account.id, revision, tasks: next });
      revision = result.revision;
    } catch (failure) {
      const message = failure.message;
      get('status').textContent = message;
      if (editor.open) showError(message);
      return false;
    } finally {
      saving = false;
    }
    tasks = next;
    preview = false;
    render();
    get('status').textContent = message;
    return true;
  }

  function element(tag, className, content) {
    const node = document.createElement(tag);
    node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function icon(name) {
    return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>';
  }

  function calendar() {
    const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Mogadishu', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
    const value = type => Number(stamp.find(part => part.type === type).value);
    const date = new Date(Date.UTC(value('year'), value('month') - 1, value('day')));
    today = (date.getUTCDay() + 1) % days.length;
    calendarStamp = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() - today);
    return days.map((_, index) => new Date(date.getTime() + index * 86400000));
  }

  function shortDate(date) {
    return date.getUTCDate() + ' ' + months[date.getUTCMonth()];
  }

  function render() {
    const dates = calendar();
    const first = dates[0];
    const last = dates[6];
    const firstLabel = first.getUTCFullYear() === last.getUTCFullYear() ? shortDate(first) : shortDate(first) + ' ' + first.getUTCFullYear();
    get('week-range').textContent = firstLabel + ' – ' + shortDate(last) + ' ' + last.getUTCFullYear();
    const visible = tasks.filter(task => !filter || task.category === filter).sort((a, b) => a.start.localeCompare(b.start));
    get('count').textContent = visible.length + (visible.length === 1 ? ' task' : ' tasks');
    get('start').hidden = !preview;

    week.replaceChildren(...days.map((name, day) => {
      const card = element('section', day === today ? 'day today' : 'day');
      const head = element('div', 'day-head');
      const title = element('div', '');
      const date = element('time', '', shortDate(dates[day]));
      date.dateTime = dates[day].toISOString().slice(0, 10);
      title.append(element('h3', '', name), date);
      head.append(title);
      if (day === today) {
        const badge = element('span', 'today-badge', 'Today');
        badge.setAttribute('aria-current', 'date');
        head.append(badge);
      }
      const body = element('div', 'day-body');
      const list = visible.filter(task => task.day === day);
      for (const task of list) {
        const button = element('button', 'task');
        button.type = 'button';
        const [accent, tint, ink] = categories[task.category];
        button.style.setProperty('--accent', accent);
        button.style.setProperty('--tint', tint);
        button.style.setProperty('--ink', ink);
        button.dataset.task = task.id;
        button.setAttribute('aria-label', 'Edit ' + task.title + ', ' + name + ', ' + task.start + ' – ' + task.end);
        button.append(element('strong', '', task.title), element('span', 'task-time', task.start + ' – ' + task.end), element('span', 'task-category', categoryLabels[task.category]));
        button.addEventListener('click', () => openEditor(day, task, button));
        body.append(button);
      }
      if (!list.length) body.append(element('p', 'empty', filter ? 'No tasks in this category' : 'No tasks'));
      const add = element('button', 'day-add');
      add.type = 'button';
      add.dataset.day = day;
      add.setAttribute('aria-label', 'Add task on ' + name);
      add.innerHTML = icon('plus');
      add.addEventListener('click', () => openEditor(day, null, add));
      body.append(add);
      card.append(head, body);
      return card;
    }));
  }

  function openEditor(day, task, button) {
    if (!account || saving || authenticating) return;
    editId = task?.id ?? null;
    opener = button;
    get('editor-title').textContent = task ? 'Edit task' : 'Add task';
    get('task-name').value = task?.title ?? '';
    get('category').value = task?.category ?? (filter || 'Jaamacad');
    get('day').value = task?.day ?? day;
    get('begin').value = task?.start ?? '';
    get('end').value = task?.end ?? '';
    get('remove').hidden = !task;
    error.hidden = true;
    editor.showModal();
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  form.addEventListener('input', () => { error.hidden = true; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const candidate = { ...values, title: values.title.trim(), day: Number(values.day) };
    if (!candidate.title) return showError('Enter a task name.');
    if (candidate.start >= candidate.end) return showError('End time must be after start time.');
    const conflict = tasks.find(task => task.id !== editId && task.day === candidate.day && candidate.start < task.end && candidate.end > task.start);
    if (conflict) return showError('This overlaps with “' + conflict.title + '” (' + conflict.start + ' – ' + conflict.end + '). Choose another time.');
    const id = editId ?? (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
    const next = [...tasks.filter(task => task.id !== editId), { ...candidate, id }];
    if (!await commit(next, 'Task saved.')) return;
    opener = Array.from(week.querySelectorAll('[data-task]')).find(button => button.dataset.task === id) ?? get('add');
    editor.close();
  });

  get('remove').addEventListener('click', async () => {
    const day = get('day').value;
    if (!await commit(tasks.filter(task => task.id !== editId), 'Task deleted.')) return;
    opener = week.querySelector('[data-day="' + day + '"]');
    editor.close();
  });

  for (const id of ['close', 'cancel']) get(id).addEventListener('click', () => {
    if (!saving) editor.close();
  });
  editor.addEventListener('cancel', event => {
    if (saving) event.preventDefault();
  });
  editor.addEventListener('close', () => (opener?.isConnected ? opener : get('add')).focus());
  get('add').addEventListener('click', () => openEditor(today, null, get('add')));
  get('print').addEventListener('click', () => window.print());
  get('blank').addEventListener('click', async () => {
    if (await commit([], 'Blank schedule ready.')) get('add').focus();
  });
  get('sample').addEventListener('click', async () => {
    if (await commit(studentTasks(), 'Student example saved.')) get('add').focus();
  });

  for (const [index, day] of days.entries()) get('day').add(new Option(day, index));
  const filters = get('filters');
  for (const category of ['', ...Object.keys(categories)]) {
    if (category) get('category').add(new Option(categoryLabels[category], category));
    const button = element('button', 'filter');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(!category));
    if (category) {
      const dot = element('span', 'dot');
      dot.style.color = categories[category][0];
      button.append(dot);
    }
    button.append(document.createTextNode(categoryLabels[category] || 'All'));
    button.addEventListener('click', () => {
      filter = category;
      filters.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      render();
    });
    filters.append(button);
  }

  document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });
  const accountDialog = get('account-dialog');
  const accountForm = get('account-form');
  const accountError = get('account-error');
  const accountSubmit = get('account-submit');
  const accountSwitch = get('account-switch');
  let creatingAccount = false;
  let authenticating = false;

  function renderAccount() {
    get('sign-in').disabled = loadingSession;
    get('sign-up').disabled = loadingSession;
    get('sign-in').hidden = !!account;
    get('sign-up').hidden = !!account;
    get('sign-out').hidden = !account;
    get('account-name').hidden = !account?.name;
    get('account-name').textContent = account?.name ?? '';
    get('add-profile-name').hidden = !account || !!account.name;
    get('account-required').hidden = loadingSession || !!account;
    get('planner').hidden = !account;
    get('save-note').hidden = !account;
  }

  function showSchedule(state, message) {
    account = state.account;
    revision = state.revision;
    preview = !!account && state.tasks === null;
    tasks = state.tasks ?? (account ? studentTasks() : []);
    filters.firstElementChild.click();
    renderAccount();
    get('status').textContent = message;
  }

  function setAccountMode(signUp) {
    creatingAccount = signUp;
    const label = signUp ? 'Sign up' : 'Sign in';
    get('account-title').textContent = label;
    accountSubmit.textContent = label;
    accountSwitch.textContent = signUp ? 'Sign in' : 'Sign up';
    get('forgot-password').hidden = signUp;
    get('signup-name').hidden = !signUp;
    const name = get('new-account-name');
    name.disabled = !signUp;
    name.required = signUp;
    const password = get('account-password');
    password.value = '';
    password.autocomplete = signUp ? 'new-password' : 'current-password';
    password.minLength = signUp ? 8 : 0;
    get('account-note').textContent = signUp
      ? 'Enter your name and Gmail address, then create a Magic password with at least 8 characters.'
      : 'Use the email address and Magic password you signed up with.';
    accountError.hidden = true;
  }

  function openAccount(signUp) {
    if (loadingSession || saving || authenticating) return;
    accountForm.reset();
    setAccountMode(signUp);
    accountDialog.showModal();
  }

  function showAccountError(message) {
    accountError.textContent = message;
    accountError.hidden = false;
  }

  get('sign-in').addEventListener('click', () => openAccount(false));
  get('sign-up').addEventListener('click', () => openAccount(true));
  get('account-close').addEventListener('click', () => accountDialog.close());
  accountDialog.addEventListener('cancel', event => {
    if (authenticating) event.preventDefault();
  });
  accountDialog.addEventListener('close', () => accountForm.reset());
  accountSwitch.addEventListener('click', () => setAccountMode(!creatingAccount));
  accountForm.addEventListener('input', () => { accountError.hidden = true; });
  accountForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (authenticating) return;
    const email = get('account-email').value.trim().toLowerCase();
    const password = get('account-password').value;
    if (creatingAccount && password.length < 8) return showAccountError('Use at least 8 characters for your password.');
    authenticating = true;
    accountSubmit.disabled = accountSwitch.disabled = get('account-close').disabled = true;
    try {
      const credentials = { email, password };
      if (creatingAccount) credentials.name = get('new-account-name').value.trim();
      const state = await api(creatingAccount ? 'sign-up' : 'sign-in', credentials);
      accountDialog.close();
      showSchedule(state, creatingAccount ? 'Account created. You’re signed in.' : 'Signed in.');
      get(account.name ? 'sign-out' : 'add-profile-name').focus();
    } catch (failure) {
      if (creatingAccount && failure.status === 409) {
        setAccountMode(false);
        get('account-password').focus();
      }
      showAccountError(failure.message);
    } finally {
      authenticating = false;
      accountSubmit.disabled = accountSwitch.disabled = get('account-close').disabled = false;
    }
  });
  const resetDialog = get('reset-dialog');
  const resetForm = get('reset-form');
  const resetEmail = get('reset-email');
  const resetPassword = get('reset-password');
  const resetFeedback = get('reset-feedback');
  const resetSubmit = get('reset-submit');
  const resetClose = get('reset-close');
  let resetToken = null;

  function openReset(token) {
    resetToken = token;
    resetForm.reset();
    resetEmail.disabled = get('reset-email-fields').hidden = !!token;
    resetPassword.disabled = get('reset-password-fields').hidden = !token;
    resetSubmit.textContent = token ? 'Set new password' : 'Send reset link';
    resetFeedback.hidden = true;
    resetDialog.showModal();
    (token ? resetPassword : resetEmail).focus();
  }

  get('forgot-password').addEventListener('click', () => {
    if (authenticating) return;
    const email = get('account-email').value;
    accountDialog.close();
    openReset(null);
    resetEmail.value = email;
  });
  resetClose.addEventListener('click', () => resetDialog.close());
  resetDialog.addEventListener('cancel', event => {
    if (resetSubmit.disabled) event.preventDefault();
  });
  resetDialog.addEventListener('close', () => resetForm.reset());
  resetForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (resetSubmit.disabled) return;
    resetSubmit.disabled = resetClose.disabled = true;
    resetFeedback.hidden = true;
    try {
      const result = resetToken
        ? await api('reset-password', { token: resetToken, password: resetPassword.value })
        : await api('forgot-password', { email: resetEmail.value.trim() });
      if (resetToken) {
        history.replaceState(null, '', location.pathname + location.search);
        resetToken = null;
        resetDialog.close();
        const state = await api('session').catch(() => ({ account: null, tasks: null, revision: null }));
        showSchedule(state, result.message);
        get(account ? 'sign-out' : 'sign-in').focus();
      } else {
        resetFeedback.textContent = result.message;
        resetFeedback.hidden = false;
      }
    } catch (failure) {
      resetFeedback.textContent = failure.message;
      resetFeedback.hidden = false;
    } finally {
      resetSubmit.disabled = resetClose.disabled = false;
    }
  });

  const profileDialog = get('profile-dialog');
  const profileForm = get('profile-form');
  const profileError = get('profile-error');
  const profileSave = get('profile-save');
  const profileCancel = get('profile-cancel');
  get('add-profile-name').addEventListener('click', () => {
    if (!account || authenticating || saving) return;
    profileForm.reset();
    profileError.hidden = true;
    profileDialog.showModal();
  });
  profileCancel.addEventListener('click', () => profileDialog.close());
  profileDialog.addEventListener('cancel', event => {
    if (authenticating) event.preventDefault();
  });
  profileForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!account || authenticating) return;
    authenticating = profileSave.disabled = profileCancel.disabled = true;
    try {
      const result = await api('profile', { accountId: account.id, name: get('profile-name').value.trim() });
      account.name = result.name;
      profileDialog.close();
      renderAccount();
      get('sign-out').focus();
      get('status').textContent = 'Name saved.';
    } catch (failure) {
      profileError.textContent = failure.message;
      profileError.hidden = false;
    } finally {
      authenticating = profileSave.disabled = profileCancel.disabled = false;
    }
  });
  get('sign-out').addEventListener('click', async event => {
    if (saving || authenticating) return;
    const button = event.currentTarget;
    button.disabled = true;
    authenticating = true;
    try {
      const state = await api('sign-out', {});
      showSchedule(state, 'Signed out. Select Sign up to create a new account.');
      get('sign-up').focus();
    } catch (failure) {
      get('status').textContent = failure.message;
    } finally {
      button.disabled = false;
      authenticating = false;
    }
  });

  api('session').then(state => showSchedule(state, '')).catch(failure => {
    get('status').textContent = failure.message;
  }).finally(() => {
    loadingSession = false;
    renderAccount();
    const token = new URLSearchParams(location.hash.slice(1)).get('reset');
    if (token) openReset(token);
  });
  function refreshDate() {
    if (!account) return;
    const previous = calendarStamp;
    calendar();
    if (previous !== calendarStamp) render();
  }
  setInterval(refreshDate, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshDate();
  });

  const installButton = get('install-app');
  let installPrompt;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });
  installButton.addEventListener('click', async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    installButton.hidden = true;
    await prompt.prompt().catch(() => {});
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installButton.hidden = true;
  });
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(error => {
      console.warn('Magic service worker registration failed.', error);
    });
  }
})();
