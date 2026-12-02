/* PWA: pendaftaran service worker + tombol "Pasang aplikasi" di halaman login */
(function () {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  var btn = document.getElementById('installBtn'), hint = document.getElementById('installHint'), ev = null;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (!btn || standalone) return;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ev = e; btn.classList.remove('hidden'); });
  btn.addEventListener('click', function () {
    if (!ev) return;
    ev.prompt();
    ev.userChoice.then(function () { ev = null; btn.classList.add('hidden'); });
  });
  window.addEventListener('appinstalled', function () { btn.classList.add('hidden'); if (hint) hint.classList.add('hidden'); });
  /* iPhone/iPad (Safari) tidak punya tombol pasang otomatis: tampilkan petunjuk */
  var ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && hint) hint.classList.remove('hidden');
})();
