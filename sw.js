const CACHE_NAME = 'scorpio-edition-cache-v91';
const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './catalogo.html',
    './manifest.json',
    './logo_scorpio.png',
    './scorpio_database.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            // 'reload': prende i file da GitHub e non dalla memoria del browser, che per 10 minuti puo' dare quelli vecchi
            return cache.addAll(ASSETS_TO_CACHE.map((file) => new Request(file, { cache: 'reload' })));
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key !== CACHE_NAME) {
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Serve alle pagine per sapere se c'e' una versione nuova: sempre dalla rete
    if (url.pathname.endsWith('/sw.js')) return;

    // Le pagine: prima la versione piu' nuova dalla rete, quella ricordata solo se la rete manca o e' lenta
    if (event.request.mode === 'navigate') {
        event.respondWith(paginaAggiornata(event));
        return;
    }

    if (url.pathname.includes('scorpio_database.json')) {
        event.respondWith(
            fetch(event.request)
                .then((networkResponse) => {
                    return caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, networkResponse.clone());
                        return networkResponse;
                    });
                })
                .catch(() => caches.match(event.request))
        );
        return;
    }

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            if (cachedResponse) {
                return cachedResponse;
            }
            return fetch(event.request).then((networkResponse) => {
                if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
                    return networkResponse;
                }
                const responseToCache = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => {
                    cache.put(event.request, responseToCache);
                });
                return networkResponse;
            });
        }).catch(() => {
            if (event.request.mode === 'navigate') {
                return caches.match('./catalogo.html');
            }
        })
    );
});

function paginaAggiornata(event) {
    const ricordata = () => caches.match(event.request, { ignoreSearch: true })
        .then((pagina) => pagina || caches.match('./catalogo.html'));

    const rete = fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' });
    // Ricorda la pagina nuova anche se la rete e' lenta e intanto si mostra quella di prima
    event.waitUntil(rete.then((risposta) => {
        if (!risposta.ok || risposta.redirected) return;
        const copia = risposta.clone();
        return caches.open(CACHE_NAME).then((cache) => cache.put(event.request.url.split('?')[0], copia));
    }).catch(() => {}));
    const dallaRete = rete.then((risposta) => risposta.redirected ? Response.redirect(risposta.url) : risposta);
    const attesa = new Promise((fine) => setTimeout(fine, 5000));

    return Promise.race([dallaRete, attesa.then(ricordata).then((pagina) => pagina || dallaRete)])
        .catch(() => ricordata().then((pagina) => pagina || Response.error()));
}
