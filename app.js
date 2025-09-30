let tasks = [];
let videoStream = null;
let currentPhoto = null;
let db;

// Service Worker Registration
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
        .then(reg => console.log('SW registrado', reg))
        .catch(err => console.log('SW error', err));
}

// Listener para mensajes del Service Worker
navigator.serviceWorker.addEventListener('message', event => {
    // Nos aseguramos de que el mensaje es el que esperamos
    if (event.data && event.data.type === 'SYNC_COMPLETE') {
        console.log('Mensaje de SW recibido: Sincronización completa.');
        
        // Mostramos una alerta al usuario (opcional, pero buena UX)
        alert('¡Tus tareas pendientes se han sincronizado!');

        // Llamamos a loadTasks() para refrescar la lista en la pantalla
        loadTasks();
    }
});

// IndexedDB Setup
function initDB() {
    const request = indexedDB.open('TaskFlowDB', 1);

    request.onerror = () => console.error('Error opening DB');

    request.onsuccess = (e) => {
        db = e.target.result;
        loadTasks();
    };

    request.onupgradeneeded = (e) => {
        db = e.target.result;
        if (!db.objectStoreNames.contains('tasks')) {
            db.createObjectStore('tasks', { keyPath: 'id', autoIncrement: true });
        }
    };
}

// Load tasks from IndexedDB
function loadTasks() {
    const transaction = db.transaction(['tasks'], 'readonly');
    const store = transaction.objectStore('tasks');
    const request = store.getAll();

    request.onsuccess = () => {
        tasks = request.result;
        renderTasks();
    };
}

// Save task to IndexedDB
function saveTaskToDB(task) {
    const transaction = db.transaction(['tasks'], 'readwrite');
    const store = transaction.objectStore('tasks');
    store.add(task);

    transaction.oncomplete = () => {
        loadTasks();
    };
}

// Delete task from IndexedDB
function deleteTaskFromDB(id) {
    const transaction = db.transaction(['tasks'], 'readwrite');
    const store = transaction.objectStore('tasks');
    store.delete(id);

    transaction.oncomplete = () => {
        loadTasks();
    };
}

// Update task in IndexedDB
function updateTaskInDB(task) {
    const transaction = db.transaction(['tasks'], 'readwrite');
    const store = transaction.objectStore('tasks');
    store.put(task);

    transaction.oncomplete = () => {
        loadTasks();
    };
}

// Network status
function updateOnlineStatus() {
    const badge = document.getElementById('statusBadge');
    const syncInfo = document.getElementById('syncInfo');

    if (navigator.onLine) {
        badge.className = 'status-badge online';
        badge.textContent = '● Online';
        syncInfo.style.display = 'none';
        syncToServer();
    } else {
        badge.className = 'status-badge offline';
        badge.textContent = '● Offline';
        syncInfo.style.display = 'block';
    }
}

window.addEventListener('online', updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);

// Sync to server (simulado)
async function syncToServer() {
    if (!navigator.onLine) return;

    // Simulación de sync con servidor
    console.log('Sincronizando con servidor...', tasks);
    // En producción aquí harías fetch() a tu API
}

// Add Task
function addTask() {
    const title = document.getElementById('taskTitle').value;
    const desc = document.getElementById('taskDesc').value;
    const reminder = document.getElementById('taskReminder').value;

    if (!title.trim()) {
        alert('Por favor ingresa un título');
        return;
    }

    const task = {
        title: title,
        description: desc,
        reminder: reminder,
        photo: currentPhoto,
        completed: false,
        createdAt: new Date().toISOString(),
        synced: navigator.onLine
    };

    if (!navigator.onLine) {
        task.synced = false; // La tarea se marcó como NO sincronizada

        // REGISTRAR BACKGROUND SYNC
        if ('serviceWorker' in navigator && 'SyncManager' in window) {
            navigator.serviceWorker.ready.then(reg => {
                // Registra un evento de sincronización con la etiqueta 'sync-tasks'
                reg.sync.register('sync-tasks')
                    .then(() => console.log('Background Sync registrado!'))
                    .catch(err => console.error('Error al registrar Background Sync:', err));
            });
        }
    }

    saveTaskToDB(task);

    // Schedule notification
    if (reminder && 'Notification' in window && Notification.permission === 'granted') {
        scheduleNotification(task);
    }

    // Clear inputs
    document.getElementById('taskTitle').value = '';
    document.getElementById('taskDesc').value = '';
    document.getElementById('taskReminder').value = '';
    currentPhoto = null;
    document.getElementById('photoPreview').style.display = 'none';
}

// Render Tasks
function renderTasks() {
    const container = document.getElementById('tasksList');

    if (tasks.length === 0) {
        container.innerHTML = '<p style="color:#9ca3af;text-align:center;">No hay tareas aún. ¡Crea tu primera tarea!</p>';
        return;
    }

    container.innerHTML = tasks.map(task => `
        <div class="task-card ${task.completed ? 'completed' : ''}">
            <div class="task-header">
                <div>
                    <div class="task-title">${task.completed ? '✓' : ''} ${task.title}</div>
                    ${task.description ? `<div class="task-description">${task.description}</div>` : ''}
                    <div class="task-meta">
                        <span>📅 ${new Date(task.createdAt).toLocaleDateString()}</span>
                        ${task.reminder ? `<span>⏰ ${new Date(task.reminder).toLocaleString()}</span>` : ''}
                        ${!task.synced ? '<span>⚠️ Sin sincronizar</span>' : ''}
                    </div>
                    ${task.photo ? `<img src="${task.photo}" class="task-image" />` : ''}
                </div>
                <div class="task-actions">
                    <button class="btn btn-secondary" onclick="toggleComplete(${task.id})">
                        ${task.completed ? '↶' : '✓'}
                    </button>
                    <button class="btn btn-danger" onclick="deleteTask(${task.id})">🗑</button>
                </div>
            </div>
        </div>
    `).join('');
}

// Toggle Complete
function toggleComplete(id) {
    const task = tasks.find(t => t.id === id);
    if (task) {
        task.completed = !task.completed;
        updateTaskInDB(task);
    }
}

// Delete Task
function deleteTask(id) {
    if (confirm('¿Eliminar esta tarea?')) {
        deleteTaskFromDB(id);
    }
}

// Camera Functions
async function toggleCamera() {
    const video = document.getElementById('video');
    const captureBtn = document.getElementById('captureBtn');

    if (videoStream) {
        videoStream.getTracks().forEach(track => track.stop());
        videoStream = null;
        video.style.display = 'none';
        captureBtn.style.display = 'none';
    } else {
        try {
            videoStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment' }
            });
            video.srcObject = videoStream;
            video.style.display = 'block';
            captureBtn.style.display = 'inline-block';
        } catch (err) {
            alert('No se pudo acceder a la cámara: ' + err.message);
        }
    }
}

function capturePhoto() {
    const video = document.getElementById('video');
    const canvas = document.getElementById('canvas');
    const preview = document.getElementById('photoPreview');

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);

    currentPhoto = canvas.toDataURL('image/jpeg', 0.8);
    preview.src = currentPhoto;
    preview.style.display = 'block';

    toggleCamera(); // Close camera
}

// Notifications
function requestNotificationPermission() {
    if (!('Notification' in window)) {
        alert('Este navegador no soporta notificaciones');
        return;
    }

    Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
            document.getElementById('notifBadge').style.display = 'inline-block';
            new Notification('¡Notificaciones activadas!', {
                body: 'Te avisaremos sobre tus tareas pendientes',
                icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y="75" font-size="75">✓</text></svg>'
            });
        }
    });
}

function scheduleNotification(task) {
    const reminderTime = new Date(task.reminder).getTime();
    const now = Date.now();
    const delay = reminderTime - now;

    if (delay > 0) {
        setTimeout(() => {
            new Notification('⏰ Recordatorio: ' + task.title, {
                body: task.description || 'Tienes una tarea pendiente',
                icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y="75" font-size="75">✓</text></svg>',
                tag: 'task-' + task.id
            });
        }, delay);
    }
}

// Initialize
window.onload = () => {
    initDB();
    updateOnlineStatus();
};

