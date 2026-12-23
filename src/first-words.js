// Runs inside the page before anything is drawn, so an English link is English from the first moment. vite.config.js puts it there, with the words from save-text.js.
export const firstWords = (WORDS) => {
  const root = document.documentElement, $ = (id) => document.getElementById(id); let kept = null; try { kept = localStorage.getItem('lang'); } catch { /* private window */ }
  const speak = (to) => {
    const w = WORDS[to]; root.lang = to; document.title = w.title;
    for (const el of document.querySelectorAll('[data-text]')) el.textContent = w[el.dataset.text];
    $('start').textContent = w.loading; $('lang').textContent = w.switch; $('lang').lang = to === 'es' ? 'en' : 'es'; $('pause').setAttribute('aria-label', w.pause); $('sound').setAttribute('aria-label', w.mute);
  };
  const asked = new URLSearchParams(location.search).get('lang') || (root.lang === 'en' ? 'en' : kept); speak(asked === 'en' ? 'en' : 'es');
  $('lang').onclick = () => { speak(root.lang === 'es' ? 'en' : 'es'); try { localStorage.setItem('lang', root.lang); } catch { /* private window */ } }; // until the game takes over
};
