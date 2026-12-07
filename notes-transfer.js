/* Local JSON backups only: this module never makes network requests. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolkaNotesTransfer = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const STORAGE_KEY = 'polka-reader-v1';
  const BACKUP_KEY = STORAGE_KEY + '-notes-backup';
  const MAX_BYTES = 5 * 1024 * 1024;
  const MAX_NOTES = 10000;
  const CONTENT_FIELDS = ['book', 'b0', 's', 'b1', 'e', 'quote', 'text', 'label', 'pct'];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const record = o => o !== null && typeof o === 'object' && !Array.isArray(o);
  const safeId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id) &&
    !['__proto__', 'prototype', 'constructor'].includes(id);
  class TransferError extends Error {}
  function fail(message) { throw new TransferError(message); }
  function byteLength(text) { return new TextEncoder().encode(text).length; }

  // Rebuild every note from allowed fields. IDs are also used in HTML attributes
  // and selectors by the original reader, so arbitrary strings are not safe IDs.
  function validateNotes(items, books) {
    if (!Array.isArray(items) || items.length > MAX_NOTES) fail('Некорректный список заметок (не более 10 000).');
    const seen = new Set();
    return items.map(n => {
      if (!record(n) || !safeId(n.id) || seen.has(n.id)) fail('Некорректный или повторяющийся идентификатор заметки.');
      seen.add(n.id);
      if (typeof n.book !== 'string' || (n.book !== 'general' && (!own(books, n.book) || !Number.isSafeInteger(books[n.book])))) {
        fail('В файле есть заметка к неизвестной книге. Обновите приложение и проверьте файл.');
      }
      const result = { id: n.id, book: n.book };
      for (const field of ['quote', 'text', 'label']) {
        if (typeof n[field] !== 'string' || n[field].length > 1000000) fail('Некорректный текст заметки.');
        result[field] = n[field];
      }
      for (const field of ['created', 'updated']) {
        if (!Number.isSafeInteger(n[field]) || n[field] < 0 || n[field] > 8640000000000000) fail('Некорректная дата заметки.');
        result[field] = n[field];
      }
      for (const field of ['b0', 'b1']) {
        const value = n[field];
        if (value !== null && (!Number.isSafeInteger(value) || value < 0 || n.book === 'general' || value >= books[n.book])) {
          fail('Некорректная привязка заметки к тексту книги.');
        }
        result[field] = value;
      }
      if ((n.b0 === null) !== (n.b1 === null) || (n.b0 !== null && n.b1 < n.b0)) fail('Некорректный диапазон заметки.');
      for (const field of ['s', 'e']) {
        if (!Number.isSafeInteger(n[field]) || n[field] < 0 || n[field] > 1000000) fail('Некорректное выделение текста.');
        result[field] = n[field];
      }
      // Older notes can have their endpoints stored in reverse order. Offsets
      // can be reordered only when they refer to the same block.
      if (n.b0 !== null && n.b0 === n.b1 && result.e < result.s) [result.s, result.e] = [result.e, result.s];
      if (n.pct !== null && (typeof n.pct !== 'number' || !Number.isFinite(n.pct) || n.pct < 0 || n.pct > 1)) {
        fail('Некорректная позиция заметки.');
      }
      result.pct = n.pct;
      return result;
    });
  }
  const timeValid = t => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000;
  function validateMarks(items, books, ratings) {
    if (!record(items)) fail('Некорректный раздел оценок или отметок о прочтении.');
    const clean = {};
    for (const [key, mark] of Object.entries(items)) {
      if (!record(mark) || !timeValid(mark.t)) fail('Некорректная дата отметки.');
      if (ratings) {
        let id;
        try { id = JSON.parse(key); } catch { fail('Некорректный идентификатор цитаты.'); }
        if (!Array.isArray(id) || id.length !== 2 || typeof id[0] !== 'string' ||
            !(id[0] === 'general' || own(books, id[0])) || typeof id[1] !== 'string' || !id[1].trim() ||
            id[1].length > 1000000 || key !== JSON.stringify([id[0], id[1].replace(/\s+/g, ' ').trim()]) ||
            !['up','down',null].includes(mark.vote)) fail('Некорректная оценка цитаты.');
        clean[key] = {vote:mark.vote, t:mark.t};
      } else {
        if (!safeId(key) || !own(books,key) || typeof mark.on !== 'boolean') fail('Некорректная отметка о прочтении книги.');
        clean[key] = {on:mark.on, t:mark.t};
      }
    }
    return clean;
  }
  function localMarks(state, books) {
    // Earlier reader states can contain a timestamp without the "on" flag.
    const read = state.read === undefined ? {} : state.read;
    if (!record(read)) fail('Некорректные отметки о прочтении на устройстве.');
    const flags = Object.fromEntries(Object.entries(read).map(([id,m]) =>
      [id, record(m) && m.on === undefined ? {...m,on:false} : m]));
    return {read:validateMarks(flags,books,false), quoteRatings:validateMarks(state.quoteRatings === undefined ? {} : state.quoteRatings,books,true)};
  }
  function mergeMarks(local, incoming) {
    const result = {...local};
    for (const [key, mark] of Object.entries(incoming)) {
      if (!own(result,key) || mark.t > result[key].t) result[key] = mark;
    }
    return result;
  }
  function parseFile(text, books) {
    if (typeof text !== 'string' || byteLength(text) > MAX_BYTES) fail('Файл слишком большой. Максимальный размер — 5 МБ.');
    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch (_) { fail('Не удалось прочитать JSON. Выберите файл, созданный кнопкой «Выгрузить заметки».'); }
    if (!record(data) || data.format !== 'polka-notes' || ![1,2].includes(data.version) ||
        typeof data.exportedAt !== 'string' || !Number.isFinite(Date.parse(data.exportedAt))) {
      fail('Неподдерживаемый формат или версия файла. Нужна резервная копия «Полки» в формате JSON.');
    }
    const notes = validateNotes(data.notes, books);
    if (data.version === 1) return {notes};
    return {notes, read:validateMarks(data.read, books, false), quoteRatings:validateMarks(data.quoteRatings, books, true)};
  }
  function parseBackup(text, books) { return parseFile(text, books).notes; }
  function serializeBackup(notes, books, state) {
    const text = JSON.stringify({ format:'polka-notes', version:state ? 2 : 1,
      exportedAt:new Date().toISOString(), notes:validateNotes(notes,books),
      ...(state ? localMarks(state,books) : {}) }, null, 2) + '\n';
    if (byteLength(text) > MAX_BYTES) fail('Резервная копия превышает 5 МБ. Загрузка отменена.');
    return text;
  }
  const content = n => JSON.stringify(CONTENT_FIELDS.map(field => n[field]));
  const noteMap = notes => Object.fromEntries(notes.map(n => [n.id, n]));
  function mergeNotes(current, incoming) {
    const result = noteMap(current);
    let added = 0, conflicts = 0;
    for (const n of incoming) {
      if (!own(result, n.id)) { result[n.id] = { ...n }; added++; continue; }
      const signature = content(n);
      if (content(result[n.id]) === signature) continue;
      // A stable ID makes repeated imports of the same conflicting version safe.
      let hash = 2166136261;
      for (let i = 0; i < signature.length; i++) hash = Math.imul(hash ^ signature.charCodeAt(i), 16777619);
      const base = n.id.slice(0, 90) + '_import_' + (hash >>> 0).toString(16);
      let id = base, suffix = 1;
      while (own(result, id) && content(result[id]) !== signature) id = base + '_' + suffix++;
      if (own(result, id)) continue;
      result[id] = { ...n, id }; added++; conflicts++;
    }
    return { notes: result, added, conflicts };
  }
  function storedNotes(state, books) {
    const map = state.notes === undefined ? {} : state.notes;
    if (!record(map) || Object.entries(map).some(([id, n]) => !record(n) || n.id !== id)) {
      fail('Хранилище заметок повреждено. Загрузка отменена, существующие данные сохранены.');
    }
    return validateNotes(Object.values(map), books);
  }
  function readStoredState(raw) {
    let persisted = {};
    try { if (raw !== null) persisted = JSON.parse(raw); }
    catch (_) { fail('Не удалось прочитать данные устройства. Загрузка отменена, существующие данные сохранены.'); }
    if (!record(persisted)) fail('Некорректное хранилище устройства. Загрузка отменена.');
    return persisted;
  }
  function sameEntries(left, right) {
    return Object.keys(left).length === Object.keys(right).length &&
      Object.entries(left).every(([key, value]) => own(right, key) && JSON.stringify(value) === JSON.stringify(right[key]));
  }
  function snapshot(storage, state, books) {
    const raw = storage.getItem(STORAGE_KEY);
    const persisted = readStoredState(raw);
    const local = storedNotes(state, books);
    if (!sameEntries(noteMap(local), noteMap(storedNotes(persisted, books)))) {
      fail('Заметки в памяти и хранилище различаются. Выгрузите текущие заметки, затем откройте приложение заново.');
    }
    return { raw, state: { ...state, ...persisted }, notes: local };
  }
  function importNotes(storage, before, incoming, mode, books) {
    if (!['merge', 'replace'].includes(mode)) fail('Выберите объединение или замену заметок.');
    // Version 1 carries only notes. Missing sections must also be preserved in replace mode.
    const file = Array.isArray(incoming) ? {notes:incoming} : incoming;
    const validated = validateNotes(file.notes, books);
    const merged = mode === 'merge' ? mergeNotes(before.notes, validated) :
      { notes: noteMap(validated), added: validated.length, conflicts: 0 };
    validateNotes(Object.values(merged.notes), books);
    const changedMessage = 'Данные изменились в другом окне. Загрузка отменена. Выберите файл заново.';
    const raw = storage.getItem(STORAGE_KEY);
    const persisted = readStoredState(raw);
    // Repagination can save reading progress while the import dialog is open.
    // Use the latest state while checking the notes against the preview.
    if (raw !== before.raw && (raw === null ||
        !sameEntries(noteMap(before.notes), noteMap(storedNotes(persisted, books))))) fail(changedMessage);
    const current = { ...before.state, ...persisted };
    const next = { ...current, notes: merged.notes };
    if (own(file,'read') || own(file,'quoteRatings')) {
      const local = localMarks(current, books);
      if (mode === 'replace' && raw !== before.raw) {
        const preview = localMarks(before.state, books);
        if (!sameEntries(preview.read, local.read) || !sameEntries(preview.quoteRatings, local.quoteRatings)) fail(changedMessage);
      }
      for (const field of ['read','quoteRatings']) {
        const marks = validateMarks(file[field],books,field === 'quoteRatings');
        next[field] = mode === 'merge' ? mergeMarks(local[field],marks) : marks;
      }
    }
    const backup = serializeBackup(before.notes, books, current);
    const serialized = JSON.stringify(next);
    if (storage.getItem(STORAGE_KEY) !== raw) fail(changedMessage);
    try {
      // Never clear the store to make room. Quota/permission failures abort before
      // the atomic main-key write, leaving both saved notes and memory untouched.
      storage.setItem(BACKUP_KEY, backup);
      if (storage.getItem(BACKUP_KEY) !== backup) throw new Error('Backup verification failed');
    } catch (_) { fail('Не удалось создать резервную копию на устройстве. Загрузка отменена. Проверьте свободное место и разрешение на хранение данных.'); }
    if (storage.getItem(STORAGE_KEY) !== raw) fail(changedMessage);
    try { storage.setItem(STORAGE_KEY, serialized); }
    catch (_) { fail('Не удалось сохранить заметки. Исходные данные и резервная копия сохранены. Возможно, хранилище заполнено.'); }
    return { state: next, added: merged.added, conflicts: merged.conflicts };
  }

  function setup({ getState, books, refresh, hasDraft }) {
    const find = selector => document.querySelector(selector);
    const exportButton = find('[data-notes-export]');
    const importButton = find('[data-notes-import]');
    const recoveryButton = find('[data-notes-backup]');
    const fileInput = find('#notes-file');
    const dialog = find('#notes-import-dialog');
    const applyButton = find('#notes-import-apply');
    const status = find('#notes-transfer-status');
    let pending = null, busy = false;
    const message = text => { status.textContent = text; };
    const errorMessage = err => err instanceof TransferError ? err.message :
      'Не удалось обработать файл или открыть хранилище устройства. Заметки не изменены.';
    function recoveryAvailable() {
      try { recoveryButton.hidden = window.localStorage.getItem(BACKUP_KEY) === null; }
      catch (_) { recoveryButton.hidden = true; }
    }
    const folderChoose = find('#notes-folder-choose');
    const folderReset = find('#notes-folder-reset');
    const folderStatus = find('#notes-folder-status');
    const folderSupported = window.isSecureContext && typeof window.showDirectoryPicker === 'function';
    let directory = null;
    function folderPreference(value, write = false) {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open('polka-file-settings-v1', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('preferences');
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Хранилище настроек занято'));
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('preferences', write ? 'readwrite' : 'readonly');
          const store = tx.objectStore('preferences');
          const op = write ? (value === null ? store.delete('directory') : store.put(value, 'directory')) : store.get('directory');
          tx.oncomplete = () => { db.close(); resolve(write ? value : op.result || null); };
          tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Ошибка хранения папки')); };
        };
      });
    }
    function updateFolder() {
      folderChoose.hidden = !folderSupported;
      folderReset.hidden = !directory;
      folderStatus.textContent = directory ? `Папка сохранения: «${directory.name}» (запомнена).` :
        folderSupported ? 'Папка сохранения: загрузки браузера.' :
        'Этот браузер не поддерживает закрепление папки. Файлы сохраняются через загрузки браузера; место сохранения выбирается в его настройках.';
    }
    const folderReady = folderSupported ? folderPreference().then(handle => {
      directory = handle; updateFolder();
    }).catch(() => {
      updateFolder();
      message('Не удалось прочитать сохранённую папку. Пока используется скачивание браузера; выберите папку заново.');
    }) : Promise.resolve();
    updateFolder();
    folderChoose.addEventListener('click', async () => {
      folderChoose.disabled = true;
      try {
        const handle = await window.showDirectoryPicker({ id:'polka-notes', mode:'readwrite', ...(directory ? {startIn:directory} : {}) });
        await folderReady;
        await folderPreference(handle, true);
        directory = handle; updateFolder();
        message('Папка запомнена. Кнопка «Выгрузить заметки» будет сохранять JSON-копии в неё.');
      } catch (err) {
        if (err.name !== 'AbortError') message('Не удалось выбрать или запомнить папку. Прежнее место сохранения не изменено.');
      } finally { folderChoose.disabled = false; }
    });
    folderReset.addEventListener('click', async () => {
      folderReset.disabled = true;
      try {
        await folderReady;
        await folderPreference(null, true);
        directory = null; updateFolder();
        message('Закрепление папки отключено. Скачанные ранее файлы остаются в ней.');
      } catch (_) { message('Не удалось сбросить папку. Повторите попытку.'); }
      finally { folderReset.disabled = false; }
    });
    async function download(text, prefix) {
      await folderReady;
      const filename = prefix + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      if (directory) {
        const target = directory;
        try {
          let permission = await target.queryPermission({mode:'readwrite'});
          if (permission === 'prompt') permission = await target.requestPermission({mode:'readwrite'});
          if (permission !== 'granted') fail('Доступ к папке не разрешён. Разрешите доступ или выберите другую папку в настройках.');
          const file = await target.getFileHandle(filename, {create:true});
          const writer = await file.createWritable();
          try { await writer.write(text); await writer.close(); }
          catch (err) { try { await writer.abort(); } catch (_) {} throw err; }
          return `JSON-копия сохранена в папке «${target.name}»: ${filename}`;
        } catch (err) {
          if (err instanceof TransferError) throw err;
          fail('Не удалось записать JSON в выбранную папку. Проверьте доступ и свободное место или выберите папку заново. Заметки в приложении сохранены.');
        }
      }
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      try { link.click(); }
      finally {
        link.remove();
        // Android may consume the Blob after the click handler has returned.
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      return 'Скачивание JSON-копии начато. Сохраните файл и перенесите его на другое устройство.';
    }
    exportButton.addEventListener('click', async () => {
      try {
        const state = getState();
        message(await download(serializeBackup(storedNotes(state, books), books, state), 'polka-notes-'));
      } catch (err) { message(errorMessage(err)); }
    });
    recoveryButton.addEventListener('click', async () => {
      try {
        const text = window.localStorage.getItem(BACKUP_KEY);
        parseBackup(text, books);
        message((await download(text, 'polka-notes-before-import-')) + ' Для восстановления выберите этот файл через «Загрузить заметки».');
      } catch (err) { message(errorMessage(err)); }
    });
    importButton.addEventListener('click', () => {
      if (busy) return;
      if (hasDraft()) { message('Сначала сохраните или закройте редактируемую заметку.'); return; }
      fileInput.value = '';
      fileInput.click();
    });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (!file || busy) return;
      busy = true; importButton.disabled = true;
      try {
        if (file.size > MAX_BYTES) fail('Файл слишком большой. Максимальный размер — 5 МБ.');
        if (!/\.json$/i.test(file.name)) fail('Выберите резервную копию с расширением .json.');
        const text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reader.onabort = () => reject(new TransferError('Не удалось прочитать файл. Выберите его заново.'));
          reader.readAsText(file, 'UTF-8');
        });
        const incoming = parseFile(text, books);
        const before = snapshot(window.localStorage, getState(), books);
        if (hasDraft()) fail('Сначала сохраните или закройте редактируемую заметку.');
        pending = { incoming, before };
        const details = incoming.read ? `Отметок «Прочитано» — ${Object.values(incoming.read).filter(m => m.on).length}, оценок цитат — ${Object.values(incoming.quoteRatings).filter(m => m.vote).length}. Файл также учитывает снятые отметки.` : 'В этом файле только заметки. Оценки и отметки о прочтении на устройстве сохранятся.';
        find('#notes-import-summary').textContent = `Файл «${file.name}». Заметок в файле — ${incoming.notes.length}, на устройстве — ${before.notes.length}. ${details}`;
        find('input[name="notes-import-mode"][value="merge"]').checked = true;
        find('#notes-import-error').textContent = '';
        find('#app-settings')?.close();
        dialog.showModal();
      } catch (err) { pending = null; message(errorMessage(err)); }
      finally { busy = false; importButton.disabled = false; }
    });
    find('#notes-import-cancel').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { pending = null; });
    applyButton.addEventListener('click', () => {
      if (!pending || busy) return;
      const mode = find('input[name="notes-import-mode"]:checked').value;
      const warning = mode === 'replace' ?
        `Заменить все текущие заметки (${pending.before.notes.length}) заметками из файла (${pending.incoming.notes.length})?${pending.incoming.read ? ' Оценки цитат и отметки о прочтении также будут заменены.' : ''} ${pending.incoming.notes.length === 0 ? 'Список заметок станет пустым. ' : ''}` :
        'Объединить заметки? Разные версии одной заметки будут сохранены отдельно. ';
      if (!window.confirm(warning + 'Перед загрузкой будет создана резервная копия заметок, оценок и отметок о прочтении на этом устройстве.')) return;
      busy = true; applyButton.disabled = true;
      try {
        const result = importNotes(window.localStorage, pending.before, pending.incoming, mode, books);
        // Update the reader only after the persistent write succeeds. No reload
        // is needed, and bookmarks, reading progress and preferences stay intact.
        Object.assign(getState(), result.state);
        dialog.close();
        refresh();
        message(`Заметки загружены. Всего: ${Object.keys(result.state.notes).length}. Разных версий сохранено отдельно: ${result.conflicts}. Копия до загрузки доступна рядом.`);
      } catch (err) { find('#notes-import-error').textContent = errorMessage(err); }
      finally { busy = false; applyButton.disabled = false; recoveryAvailable(); }
    });
    recoveryAvailable();
  }
  return { STORAGE_KEY, BACKUP_KEY, MAX_BYTES, parseFile, parseBackup, serializeBackup, mergeNotes, snapshot, importNotes, setup };
});
