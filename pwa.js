/* Progressive Web App controls. No changes to notes or the reading-progress store. */
(() => {
  'use strict';
  const textStatus = document.getElementById('pwa-status');
  const installButton = document.querySelector('[data-pwa-install]');
  const checkButton = document.querySelector('[data-pwa-check]');
  // Keep proofreading outside the reader and its offline cache.
  if (checkButton && !document.querySelector('[data-mixaproof]')) {
    const proof = document.createElement('button');
    proof.type = 'button';
    proof.dataset.mixaproof = '';
    proof.textContent = 'Корректор';
    proof.addEventListener('click', () => {
      const id = location.hash.slice(1).split('@')[0];
      const target = Object.prototype.hasOwnProperty.call(window.__BOOKS || {}, id) ? '#' + encodeURIComponent(id) : '';
      window.open('https://mixalood.github.io/MixaProof/' + target, '_blank', 'noopener,noreferrer');
    });
    checkButton.after(proof);
  }
  const nativeStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installEvent = null;
  let registration = null;
  let registering = false;
  let checking = false;
  let announceCheck = false;
  let installing = null;
  let lastCheck = 0;
  let notice = null;
  let doReloadAfterActivation = false;
  let dismissedWorker = null;

  function status(message) { if (textStatus) textStatus.textContent = message; }
  function noticeBar(message, actions) {
    if (!notice) {
      notice = document.createElement('aside');
      notice.className = 'pwa-notice';
      notice.setAttribute('role', 'status');
      notice.setAttribute('aria-live', 'polite');
      document.body.appendChild(notice);
    }
    notice.replaceChildren();
    const msg = document.createElement('div');
    msg.className = 'pwa-notice__message';
    msg.textContent = message;
    notice.appendChild(msg);
    const buttonWrap = document.createElement('div');
    buttonWrap.className = 'pwa-notice__actions';
    for (const {title, primary, click} of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = title;
      if (primary) b.classList.add('pwa-primary');
      b.addEventListener('click', click);
      buttonWrap.appendChild(b);
    }
    notice.appendChild(buttonWrap);
    notice.hidden = false;
  }
  function hideNotice() { if (notice) notice.hidden = true; }
  function offerUpdate(worker) {
    if (!navigator.serviceWorker.controller || dismissedWorker === worker) return;
    document.getElementById('app-settings')?.close();
    status('Новая версия готова к установке.');
    noticeBar('Вышло обновление «Полки». Оно уже загружено. Обновить приложение сейчас?', [
      {title:'Обновить', primary:true, click:() => {
        // Reloads can discard an unfinished note draft even though saved notes survive.
        if (!window.confirm('Обновление перезагрузит страницу. Сохраните незаписанные заметки перед продолжением. Обновить сейчас?')) return;
        doReloadAfterActivation = true;
        worker.postMessage({type:'SKIP_WAITING'});
        status('Устанавливаем обновление…');
        hideNotice();
      }},
      {title:'Позже', click:() => { dismissedWorker = worker; hideNotice(); status('Обновление готово. Чтобы установить, нажмите «Проверить обновления».'); }}
    ]);
  }
  function watchInstall(worker) {
    if (!worker || worker === installing) return;
    installing = worker;
    const isUpdate = !!registration.active;
    status(isUpdate ? 'Загружаем обновление… Можно продолжать чтение.' : 'Сохраняем библиотеку для чтения без интернета…');
    function onStateChange() {
      if (worker.state === 'installing') return;
      worker.removeEventListener('statechange', onStateChange);
      if (installing !== worker) return;
      installing = null;
      if (worker.state === 'redundant') {
        if (!isUpdate) registration = null;
        status(isUpdate ? 'Не удалось загрузить обновление. Сохранена прежняя версия. Повторите проверку.'
          : 'Не удалось сохранить книги для чтения без интернета. Повторите проверку.');
      } else if (isUpdate && worker.state === 'installed') {
        offerUpdate(worker);
      }
    }
    worker.addEventListener('statechange', onStateChange);
    onStateChange();
  }

  function showPendingUpdate() {
    if (registration.installing) {
      watchInstall(registration.installing);
      return true;
    }
    if (!registration.waiting) return false;
    offerUpdate(registration.waiting);
    return true;
  }

  async function checkForUpdates(announce = false) {
    if (doReloadAfterActivation) return;
    if (!registration) {
      if (navigator.onLine) registerLibrary();
      else if (announce) status('Вы не в сети. Проверьте обновления после подключения.');
      return;
    }
    if (announce) dismissedWorker = null;
    // A downloaded update can be applied even without a connection.
    if (showPendingUpdate()) return;
    if (!navigator.onLine) {
      if (announce) status('Вы не в сети. Проверьте обновления после подключения.');
      return;
    }
    if (announce) {
      announceCheck = true;
      status('Проверяем обновления…');
    }
    if (checking) return;
    checking = true;
    lastCheck = Date.now();
    try {
      // update() finishes checking the script before installation completes.
      await registration.update();
      if (!showPendingUpdate() && announceCheck) status('Установлена актуальная версия.');
    } catch (err) {
      if (announceCheck) status('Не удалось проверить обновления. Проверьте соединение и повторите попытку.');
      console.warn('Не удалось проверить обновления:', err);
    } finally {
      checking = false;
      announceCheck = false;
    }
  }

  if (installButton) {
    if (isIOS && !nativeStandalone) installButton.hidden = false;
    installButton.addEventListener('click', async () => {
      if (installEvent) {
        const event = installEvent;
        installEvent = null;
        installButton.hidden = true;
        await event.prompt();
        try { await event.userChoice; } catch (_) {}
      } else if (isIOS) {
        noticeBar('Чтобы установить «Полку»: откройте меню «Поделиться» в браузере и выберите «На экран Домой».', [
          {title:'Понятно', click:hideNotice}
        ]);
      } else {
        noticeBar('Откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран».', [
          {title:'Понятно', click:hideNotice}
        ]);
      }
    });
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    if (installButton && !nativeStandalone) installButton.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    if (installButton) installButton.hidden = true;
    status('«Полка» установлена на устройство.');
  });
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    status('Для установки и автономной работы откройте сайт по HTTPS или на localhost.');
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (doReloadAfterActivation) window.location.reload();
    else {
      hideNotice();
      status('Библиотека доступна без интернета.');
    }
  });
  async function registerLibrary() {
    if (registering) return;
    registering = true;
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', {scope:'./', updateViaCache:'none'});
      registration = reg;
      reg.addEventListener('updatefound', () => watchInstall(reg.installing));
      if (showPendingUpdate()) return;
      if (reg.active) {
        status('Библиотека доступна без интернета.');
        checkForUpdates();
      }
    } catch (err) {
      status('Не удалось подготовить офлайн-доступ. Проверьте соединение.');
      console.warn('Ошибка регистрации автономной библиотеки:', err);
    } finally {
      registering = false;
    }
  }
  registerLibrary();
  checkButton?.addEventListener('click', () => checkForUpdates(true));
  window.addEventListener('online', () => checkForUpdates());
  window.addEventListener('offline', () => {
    if (!registration?.waiting) status(registration?.active ? 'Нет сети. Книги доступны офлайн.' : 'Нет сети. Загрузка библиотеки не завершена.');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheck > 60000) checkForUpdates();
  });
  window.setInterval(() => checkForUpdates(), 60 * 60 * 1000);
})();
