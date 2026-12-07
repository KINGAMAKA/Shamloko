/* SHAMLOKO BOOST + ZCEI additive integration.
   Watches the existing app's rendered pages and adds links only.
   It does not replace routes, modify existing functions, or access the main database. */
(function () {
  'use strict';
  function addBoostCard() {
    if (typeof S === 'undefined' || S.wmGameOpen) return;
    const shell = document.querySelector('.earn-shell');
    if (!shell || shell.querySelector('[data-addon="boost"]')) return;
    const heading = shell.querySelector('.earn-section-title');
    const wordCard = shell.querySelector('.earn-game-card');
    if (!heading || !wordCard) return;
    const card = document.createElement('article');
    card.className = 'earn-game-card';
    card.dataset.addon = 'boost';
    card.innerHTML = '<div class="earn-game-art" aria-hidden="true">🚀</div><div class="earn-game-copy"><span class="earn-game-label">CREATOR ECONOMY PLATFORM</span><h2>SHAMLOKO BOOST</h2><p>Discover artists, participate in creative activities and grow with the creator economy.</p><a class="official-service-open" href="./boost/index.html">Open Shamloko BOOST →</a></div>';
    heading.insertAdjacentElement('afterend', card);
  }
  function addZceiCard() {
    if (typeof S === 'undefined' || S.exploreMode !== 'official-services') return;
    const grid = document.querySelector('#res .official-services-grid');
    if (!grid || grid.querySelector('[data-addon="zcei"]')) return;
    const card = document.createElement('article');
    card.className = 'card official-service-card';
    card.dataset.addon = 'zcei';
    card.innerHTML = '<div class="official-service-icon">🇿🇲</div><div><span class="sm">CREATIVE ECONOMY INITIATIVE</span><h3>ZCEI</h3><p class="sm">Explore Zambia’s creative economy concept, research, sectors, proposed programmes and roadmap.</p><a class="official-service-open" href="./zcei/index.html">Open ZCEI →</a></div>';
    grid.appendChild(card);
  }
  function sync() {
    try { addBoostCard(); addZceiCard(); } catch (e) { console.warn('Shamloko add-on links could not be placed:', e); }
  }
  if (document.body && window.MutationObserver) {
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
  } else {
    document.addEventListener('DOMContentLoaded', sync, { once: true });
  }
})();
