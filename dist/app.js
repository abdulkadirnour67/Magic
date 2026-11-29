(() => {
  const days = ['Sabti', 'Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimco'];
  const months = ['Jannaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luulyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofeembar', 'Diseembar'];
  const categories = {
    'Jaamacad': ['#7745e4', '#efe7ff', '#492599'],
    'Waxbarasho': ['#3674d8', '#e8f1ff', '#23559e'],
    'Shaqo': ['#be690b', '#fff0da', '#854702'],
    'Gym': ['#208565', '#e2f6ed', '#145c46'],
    'Kubad': ['#c0467f', '#fbe7f2', '#8e2f5c'],
    'Shakhsi': ['#657086', '#eef0f5', '#414d65'],
    'Nasasho': ['#16717c', '#ddf3f6', '#12545d']
  };
  const paths = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    print: '<path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7zM17 11h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
    filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
    save: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>'
  };
  const key = 'magic.weekly.v1';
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

  function studentTasks() {
    return [
      ['Fasallada jaamacadda', 'Jaamacad', 1, '07:00', '15:00'],
      ['Fasallada jaamacadda', 'Jaamacad', 2, '07:00', '11:00'],
      ['Fasallada jaamacadda', 'Jaamacad', 3, '07:00', '15:00'],
      ['Fasallada jaamacadda', 'Jaamacad', 4, '07:00', '15:00'],
      ['Jimicsi', 'Gym', 0, '17:00', '18:00'],
      ['Jimicsi', 'Gym', 2, '17:00', '18:00'],
      ['Ciyaar kubad', 'Kubad', 5, '16:30', '18:00'],
      ['Ciyaar kubad', 'Kubad', 6, '16:00', '17:30']
    ].map(([title, category, day, start, end], index) => ({ id: 'sample-' + index, title, category, day, start, end }));
  }

  function load() {
    try {
      const stored = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(stored)) {
        preview = false;
        return stored;
      }
    } catch {
      // The sample is available even when storage is unavailable.
    }
    return studentTasks();
  }

  let tasks = load();

  function commit(next, message) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      get('status').textContent = 'Biraawsarku ma kaydin karo jadwalka.';
      return false;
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
    get('count').textContent = visible.length + ' hawlood';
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
        const badge = element('span', 'today-badge', 'Maanta');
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
        button.setAttribute('aria-label', 'Wax ka beddel ' + task.title + ', ' + name + ', ' + task.start + ' – ' + task.end);
        button.append(element('strong', '', task.title), element('span', 'task-time', task.start + ' – ' + task.end), element('span', 'task-category', task.category));
        button.addEventListener('click', () => openEditor(day, task, button));
        body.append(button);
      }
      if (!list.length) body.append(element('p', 'empty', filter ? 'Qaybtan hawl kama jirto' : 'Hawl ma jirto'));
      const add = element('button', 'day-add');
      add.type = 'button';
      add.dataset.day = day;
      add.setAttribute('aria-label', 'Ku dar hawl maalinta ' + name);
      add.innerHTML = icon('plus');
      add.addEventListener('click', () => openEditor(day, null, add));
      body.append(add);
      card.append(head, body);
      return card;
    }));
  }

  function openEditor(day, task, button) {
    editId = task?.id ?? null;
    opener = button;
    get('editor-title').textContent = task ? 'Wax ka beddel hawsha' : 'Ku dar hawl';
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
  form.addEventListener('submit', event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const candidate = { ...values, title: values.title.trim(), day: Number(values.day) };
    if (!candidate.title) return showError('Geli magaca hawsha.');
    if (candidate.start >= candidate.end) return showError('Saacadda dhammaadku waa inay ka dambaysaa saacadda bilowga.');
    const conflict = tasks.find(task => task.id !== editId && task.day === candidate.day && candidate.start < task.end && candidate.end > task.start);
    if (conflict) return showError('Waxay isku dhacayaan hawsha “' + conflict.title + '” (' + conflict.start + ' – ' + conflict.end + '). Dooro waqti kale.');
    const id = editId ?? (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
    const next = [...tasks.filter(task => task.id !== editId), { ...candidate, id }];
    if (!commit(next, 'Hawsha waa la kaydiyey.')) return showError('Hawsha lama kaydin. Hubi in biraawsarku oggol yahay kaydinta.');
    opener = Array.from(week.querySelectorAll('[data-task]')).find(button => button.dataset.task === id) ?? get('add');
    editor.close();
  });

  get('remove').addEventListener('click', () => {
    const day = get('day').value;
    if (!commit(tasks.filter(task => task.id !== editId), 'Hawsha waa la tirtiray.')) return showError('Hawsha lama tirtirin. Biraawsarku ma kaydin karo isbeddelka.');
    opener = week.querySelector('[data-day="' + day + '"]');
    editor.close();
  });

  for (const id of ['close', 'cancel']) get(id).addEventListener('click', () => editor.close());
  editor.addEventListener('close', () => (opener?.isConnected ? opener : get('add')).focus());
  get('add').addEventListener('click', () => openEditor(today, null, get('add')));
  get('print').addEventListener('click', () => window.print());
  get('blank').addEventListener('click', () => {
    if (commit([], 'Jadwal madhan ayaa diyaar ah.')) get('add').focus();
  });
  get('sample').addEventListener('click', () => {
    if (commit(studentTasks(), 'Tusaalaha ardayga waa la kaydiyey.')) get('add').focus();
  });

  for (const [index, day] of days.entries()) get('day').add(new Option(day, index));
  const filters = get('filters');
  for (const category of ['', ...Object.keys(categories)]) {
    if (category) get('category').add(new Option(category, category));
    const button = element('button', 'filter');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(!category));
    if (category) {
      const dot = element('span', 'dot');
      dot.style.color = categories[category][0];
      button.append(dot);
    }
    button.append(document.createTextNode(category || 'Dhammaan'));
    button.addEventListener('click', () => {
      filter = category;
      filters.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      render();
    });
    filters.append(button);
  }

  document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });
  render();
  function refreshDate() {
    const previous = calendarStamp;
    calendar();
    if (previous !== calendarStamp) render();
  }
  setInterval(refreshDate, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshDate();
  });
})();
