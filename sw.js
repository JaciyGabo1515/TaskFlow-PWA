// Service Worker - sw.js
const CACHE_NAME = 'taskflow-v1';
const urlsToCache = [
  '/',
  '/index.html',
  '/style.css', 
  '/app.js', 
  '/manifest.json'
];

// Install event - cache resources
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Cache abierto');
        return cache.addAll(urlsToCache);
      })
  );
  self.skipWaiting();
});

// Fetch event - serve from cache, fallback to network
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        // Cache hit - return response
        if (response) {
          return response;
        }
        
        // Clone the request
        const fetchRequest = event.request.clone();
        
        return fetch(fetchRequest).then(response => {
          // Check if valid response
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          
          // Clone the response
          const responseToCache = response.clone();
          
          caches.open(CACHE_NAME)
            .then(cache => {
              cache.put(event.request, responseToCache);
            });
          
          return response;
        }).catch(() => {
          // Offline fallback
          return new Response('Offline - No hay conexión', {
            status: 503,
            statusText: 'Service Unavailable'
          });
        });
      })
  );
});

// Activate event - clean old caches
self.addEventListener('activate', event => {
  const cacheWhitelist = [CACHE_NAME];
  
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  
  return self.clients.claim();
});

// Push notifications
self.addEventListener('push', event => {
  const options = {
    body: event.data ? event.data.text() : 'Nueva notificación',
    icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y="75" font-size="75">✓</text></svg>',
    badge: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y="75" font-size="75">✓</text></svg>',
    vibrate: [200, 100, 200],
    tag: 'taskflow-notification'
  };
  
  event.waitUntil(
    self.registration.showNotification('TaskFlow', options)
  );
});

// Notification click
self.addEventListener('notificationclick', event => {
  event.notification.close();
  
  event.waitUntil(
    clients.openWindow('/')
  );
});

// Background sync
self.addEventListener('sync', event => {
  if (event.tag === 'sync-tasks') {
    event.waitUntil(syncTasks());
  }
});


// Función para abrir IndexedDB (solo disponible en Service Worker)
function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('TaskFlowDB', 1);

        request.onerror = (e) => reject(e);

        request.onsuccess = (e) => resolve(e.target.result);

        // La lógica de onupgradeneeded debe estar también aquí, aunque ya se ejecutó en index.html
        request.onupgradeneeded = (e) => {
             const db = e.target.result;
             if (!db.objectStoreNames.contains('tasks')) {
                 db.createObjectStore('tasks', { keyPath: 'id', autoIncrement: true });
             }
        };
    });
}

// Implementación de la función syncTasks
async function syncTasks() {
    console.log('Sincronizando tareas en background...');

    let db;
    try {
        db = await openDB();
    } catch (error) {
        console.error('Error al abrir IndexedDB en SW:', error);
        throw error; // Reintenta el sync más tarde
    }

    const transaction = db.transaction(['tasks'], 'readwrite');
    const store = transaction.objectStore('tasks');
    const request = store.getAll();

    request.onsuccess = async (e) => {
        const tasksToSync = e.target.result.filter(task => !task.synced);

        if (tasksToSync.length === 0) {
            console.log('No hay tareas para sincronizar.');
            return; // No hay nada más que hacer
        }
        
        console.log(`Tareas pendientes de sincronizar: ${tasksToSync.length}`);

        for (const task of tasksToSync) {
            // SIMULACIÓN DE ENVÍO AL SERVIDOR REMOTO
            console.log(`Enviando tarea ${task.id}: ${task.title}`);
            
            await new Promise(r => setTimeout(r, 500)); 
            
            task.synced = true;
            const updateRequest = store.put(task);

            updateRequest.onsuccess = () => {
                console.log(`Tarea ${task.id} sincronizada y marcada en DB.`);
            };
        }
        
        // Cierra la transacción
        await transaction.complete;

        // --- INICIO DE LA MODIFICACIÓN ---
        // Después de que TODO se guardó en la DB, avisa a la UI.
        console.log('Sincronización completa. Notificando a la aplicación.');
        
        const clients = await self.clients.matchAll();
        clients.forEach(client => {
            client.postMessage({ type: 'SYNC_COMPLETE' });
        });
        // --- FIN DE LA MODIFICACIÓN ---
    };
    
    request.onerror = (e) => {
        console.error('Error al obtener tareas de IndexedDB en SW:', e);
        throw new Error('Sync failed due to DB error'); // Provoca reintento
    };
}