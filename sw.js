const CACHE_NAME = 'scorpio-edition-cache-v101';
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
    const attesa = new Promise((fine) => setTimeout(fine, 3000));

    return Promise.race([dallaRete, attesa.then(ricordata).then((pagina) => pagina || dallaRete)])
        .catch(() => ricordata().then((pagina) => pagina || Response.error()));
}

// ---- Solo per l'app Richieste di Maurizio: arriva una richiesta nuova, il numerino sull'icona si aggiorna ----
// L'avviso di Apple e' vuoto: quante richieste ci sono lo si chiede al Foglio.
const INDIRIZZO_FOGLIO = 'https://script.google.com/macros/s/AKfycbzwlPLgjXdJuuWqEY22ukf8MhQjFGWPneJZqStG3XGp33UCwvSioF1fGaFw7PWXd_9JQQ/exec';

self.addEventListener('push', (event) => event.waitUntil(richiestaNuova()));

async function richiestaNuova() {
    let quante = null, testo = "Apri l'app per vederla";
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
    try {
        const iscrizione = await self.registration.pushManager.getSubscription();
        const risposta = await fetch(INDIRIZZO_FOGLIO, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ azione: 'quante', indirizzo: iscrizione && iscrizione.endpoint }),
            signal: stop.signal
        });
        const dati = await risposta.json();
        if (dati.ok) {
            quante = dati.quante;
            if (dati.ultima) testo = dati.ultima;
        }
    } catch (e) {}
    clearTimeout(timer);
    if (quante !== null && self.navigator.setAppBadge) await self.navigator.setAppBadge(quante).catch(() => {});
    // Apple vuole che ogni avviso mostri qualcosa
    await self.registration.showNotification(quante > 1 ? quante + ' richieste da fare' : 'Una richiesta da fare', { body: testo, tag: 'richieste', icon: 'icona_richieste.png' });
}

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(self.clients.matchAll({ type: 'window' }).then((finestre) => {
        const aperta = finestre.find((f) => f.url.includes('richieste.html'));
        return aperta ? aperta.focus() : self.clients.openWindow('./richieste.html');
    }));
});
