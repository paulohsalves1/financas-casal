// ============================================================================
// NOTIFICAÇÕES PUSH (WEB FCM) E LEMBRETES NATIVOS (CAPACITOR ANDROID)
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['push'] = {
    isCapacitorNative: Boolean(
        window.Capacitor && (
            (typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) ||
            (typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() !== 'web')
        )
    ),

    nativeNotifEnabled: localStorage.getItem('financas_native_notif_enabled') === '1',

    notifTime: localStorage.getItem('financas_notif_time') || '08:00',

    pushStatus: (
        localStorage.getItem('financas_native_notif_enabled') === '1'
            ? 'Ativado no APK (Nativo Android) ✅'
            : (localStorage.getItem('financas_push_token') ? 'Ativado neste aparelho ✅' : 'Desativado')
    ),

    getNativeLocalNotifications() {
        try {
            const cap = window.Capacitor;
            if (!cap) return null;
            const isNative = typeof cap.isNativePlatform === 'function'
                ? cap.isNativePlatform()
                : (typeof cap.getPlatform === 'function' && cap.getPlatform() !== 'web');
            if (!isNative) return null;
            return (cap.Plugins && cap.Plugins.LocalNotifications)
                || (typeof cap.registerPlugin === 'function' ? cap.registerPlugin('LocalNotifications') : null);
        } catch (e) {
            return null;
        }
    },

    async ensureNativeNotificationChannel(localNotif) {
        try {
            if (localNotif && typeof localNotif.createChannel === 'function') {
                await localNotif.createChannel({
                    id: 'financas_lembretes',
                    name: 'Lembretes de Contas e Vencimentos',
                    description: 'Avisos diários de contas vencendo hoje ou atrasadas',
                    importance: 4,
                    visibility: 1,
                    sound: 'default',
                    vibration: true
                });
            }
        } catch (e) {
            console.warn('Canal de notificação já existente ou indisponível:', e);
        }
    },

    updateNotifTime() {
        if (!this.notifTime) this.notifTime = '08:00';
        localStorage.setItem('financas_notif_time', this.notifTime);
        if (this.nativeNotifEnabled) {
            this.syncNativeLocalReminders(false);
        }
    },

    async testNativeNotification() {
        const localNotif = this.getNativeLocalNotifications();
        if (!localNotif) {
            alert('O teste nativo está disponível apenas dentro do aplicativo APK instalado no Android.');
            return;
        }
        try {
            const perm = await localNotif.requestPermissions();
            if (perm.display !== 'granted') {
                alert('Permissão de notificação negada nas configurações do Android.');
                return;
            }
            await this.ensureNativeNotificationChannel(localNotif);
            await localNotif.schedule({
                notifications: [
                    {
                        id: 999901,
                        title: 'Finanças Alves ✅',
                        body: `Teste concluído! Seus lembretes estão ativos para às ${this.notifTime}.`,
                        channelId: 'financas_lembretes',
                        largeIcon: 'ic_notif_large',
                        schedule: { at: new Date(Date.now() + 2000), allowWhileIdle: true }
                    }
                ]
            });
            alert('Notificação de teste enviada! Aguarde 2 segundos e confira a barra superior do celular.');
        } catch (err) {
            console.error(err);
            alert('Erro ao testar notificação nativa: ' + (err.message || err));
        }
    },

    // null = não verificado/indisponível; true = alarmes exatos liberados; false = bloqueados no Android
    exactAlarmGranted: null,

    async refreshExactAlarmStatus(localNotif) {
        try {
            const ln = localNotif || this.getNativeLocalNotifications();
            if (!ln || typeof ln.checkExactNotificationSetting !== 'function') return;
            const st = await ln.checkExactNotificationSetting();
            this.exactAlarmGranted = Boolean(st && st.exact_alarm === 'granted');
        } catch (e) {
            this.exactAlarmGranted = null;
        }
    },

    async openExactAlarmSettings() {
        const ln = this.getNativeLocalNotifications();
        if (!ln) return;
        try {
            if (typeof ln.changeExactNotificationSetting === 'function') {
                await ln.changeExactNotificationSetting();
            } else {
                alert('Abra Configurações do Android > Aplicativos > Finanças Alves > Alarmes e lembretes e permita.');
            }
        } catch (e) {
            alert('Abra Configurações do Android > Aplicativos > Finanças Alves > Alarmes e lembretes e permita.');
        }
    },

    // Teste real de segundo plano: agenda para daqui a 1 minuto, com o app fechado e a tela bloqueada
    async testBackgroundNotification() {
        const localNotif = this.getNativeLocalNotifications();
        if (!localNotif) {
            alert('O teste nativo está disponível apenas dentro do aplicativo APK instalado no Android.');
            return;
        }
        try {
            const perm = await localNotif.requestPermissions();
            if (perm.display !== 'granted') {
                alert('Permissão de notificação negada nas configurações do Android.');
                return;
            }
            await this.ensureNativeNotificationChannel(localNotif);
            await localNotif.schedule({
                notifications: [{
                    id: 999902,
                    title: 'Finanças Alves ✅',
                    body: 'Teste em segundo plano funcionou! Os lembretes chegam com o app fechado.',
                    channelId: 'financas_lembretes',
                    largeIcon: 'ic_notif_large',
                    schedule: { at: new Date(Date.now() + 60000), allowWhileIdle: true }
                }]
            });
            await this.refreshExactAlarmStatus(localNotif);
            alert('Teste agendado para daqui a 1 minuto. Agora FECHE o app, bloqueie a tela e aguarde. Se a notificação chegar, está tudo certo.');
        } catch (err) {
            console.error(err);
            alert('Erro ao agendar o teste: ' + (err.message || err));
        }
    },

    // Controle interno do reagendamento (evita execuções simultâneas e rajadas)
    _remindersSyncing: false,
    _remindersResyncPending: false,
    _remindersWelcomePending: false,
    _remindersDebounceTimer: null,
    _lastRemindersSyncAt: 0,
    _nativeReminderListenersBound: false,

    // Reagenda os lembretes nativos; se já houver um reagendamento em andamento, enfileira só mais um
    async syncNativeLocalReminders(showWelcome = false) {
        const localNotif = this.getNativeLocalNotifications();
        if (!localNotif || !this.nativeNotifEnabled) return;

        if (this._remindersSyncing) {
            this._remindersResyncPending = true;
            if (showWelcome) this._remindersWelcomePending = true;
            return;
        }

        this._remindersSyncing = true;
        try {
            await this._executeNativeReminderSync(localNotif, showWelcome);
        } finally {
            this._remindersSyncing = false;
            this._lastRemindersSyncAt = Date.now();
        }

        if (this._remindersResyncPending) {
            const welcome = this._remindersWelcomePending;
            this._remindersResyncPending = false;
            this._remindersWelcomePending = false;
            await this.syncNativeLocalReminders(welcome);
        }
    },

    // Agenda um reagendamento com atraso (agrupa várias alterações seguidas em uma só execução)
    scheduleNativeReminderResync(delayMs = 1500) {
        if (!this.nativeNotifEnabled || !this.isCapacitorNative) return;
        clearTimeout(this._remindersDebounceTimer);
        this._remindersDebounceTimer = setTimeout(() => {
            this.syncNativeLocalReminders(false);
        }, delayMs);
    },

    async _executeNativeReminderSync(localNotif, showWelcome = false) {
        try {
            const perm = await localNotif.checkPermissions();
            if (perm.display !== 'granted') return;

            await this.ensureNativeNotificationChannel(localNotif);

            // Sempre usa allowWhileIdle: acorda o aparelho mesmo em economia de energia (Doze).
            // Sem a permissão de alarme exato o Android pode atrasar alguns minutos, mas entrega com o app fechado.
            await this.refreshExactAlarmStatus(localNotif);

            // Cancela agendamentos anteriores para evitar duplicidade
            const pending = await localNotif.getPending();
            if (pending && Array.isArray(pending.notifications) && pending.notifications.length > 0) {
                await localNotif.cancel({ notifications: pending.notifications });
            }

            const [hh, mm] = (this.notifTime || '08:00').split(':').map(n => parseInt(n, 10) || 0);
            const now = new Date();
            const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            const maxFuture = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30);
            const maxFutureStr = `${maxFuture.getFullYear()}-${String(maxFuture.getMonth() + 1).padStart(2, '0')}-${String(maxFuture.getDate()).padStart(2, '0')}`;

            const overdueItems = [];
            const byDate = {};

            (this.transactions || []).forEach(t => {
                if (t.status === 'completed' || t.type !== 'expense' || !t.date) return;
                if (t.date < todayStr) {
                    overdueItems.push(t);
                } else if (t.date <= maxFutureStr) {
                    if (!byDate[t.date]) byDate[t.date] = [];
                    byDate[t.date].push(t);
                }
            });

            const buildSchedule = (dateObj) => ({ at: dateObj, allowWhileIdle: true });

            const notificationsToSchedule = [];
            let seqId = 1001;

            if (showWelcome) {
                notificationsToSchedule.push({
                    id: 999900,
                    title: 'Finanças Alves ✅',
                    body: `Notificações ativadas! Avisaremos sobre vencimentos todos os dias às ${this.notifTime}.`,
                    channelId: 'financas_lembretes',
                    largeIcon: 'ic_notif_large',
                    schedule: { at: new Date(Date.now() + 2000), allowWhileIdle: true }
                });
            }

            // Lembrete diário fixo: repete sozinho todo dia no horário escolhido, mesmo que o app não seja aberto
            notificationsToSchedule.push({
                id: 1000,
                title: '🔔 Hora de conferir suas contas',
                body: overdueItems.length > 0
                    ? 'Abra o Finanças Alves para ver os vencimentos e as contas atrasadas.'
                    : 'Abra o Finanças Alves e confira se há contas pendentes.',
                channelId: 'financas_lembretes',
                largeIcon: 'ic_notif_large',
                schedule: { on: { hour: hh, minute: mm }, allowWhileIdle: true }
            });

            // Lembretes por data de vencimento (hoje e próximos 30 dias)
            Object.keys(byDate).sort().forEach(dateStr => {
                const items = byDate[dateStr];
                const [y, m, d] = dateStr.split('-').map(Number);
                const triggerAt = new Date(y, m - 1, d, hh, mm, 0);
                if (triggerAt.getTime() <= Date.now() + 5000) return;

                const totalDay = items.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
                const names = items.slice(0, 3).map(i => i.description).join(', ');
                notificationsToSchedule.push({
                    id: seqId++,
                    title: `🔔 ${items.length} conta(s) vence(m) hoje (${this.formatCurrency(totalDay)})`,
                    body: items.length > 3 ? `${names} e mais ${items.length - 3}...` : names,
                    channelId: 'financas_lembretes',
                    largeIcon: 'ic_notif_large',
                    schedule: buildSchedule(triggerAt)
                });
            });

            if (notificationsToSchedule.length > 0) {
                await localNotif.schedule({ notifications: notificationsToSchedule });
            }
        } catch (err) {
            console.warn('Falha ao agendar lembretes nativos:', err);
        }
    },

    async enablePushNotifications() {
        try {
            // 1. Ambiente APK Android (Capacitor Nativo) -> usa @capacitor/local-notifications
            const localNotif = this.getNativeLocalNotifications();
            if (localNotif) {
                const perm = await localNotif.requestPermissions();
                if (perm.display !== 'granted') {
                    this.pushStatus = 'Permissão negada no Android';
                    alert('Permissão negada. Libere as notificações em Configurações > Aplicativos > Finanças Alves.');
                    return;
                }
                await this.ensureNativeNotificationChannel(localNotif);
                this.isCapacitorNative = true;
                this.nativeNotifEnabled = true;
                localStorage.setItem('financas_native_notif_enabled', '1');
                localStorage.setItem('financas_notif_time', this.notifTime || '08:00');
                this.pushStatus = 'Ativado no APK (Nativo Android) ✅';
                await this.syncNativeLocalReminders(true);
                alert('Notificações nativas ativadas com sucesso neste celular!');
                return;
            }

            // 2. Ambiente Navegador Web / PWA (Chrome / Desktop) -> usa Firebase Web Push
            if (!('Notification' in window) || !('serviceWorker' in navigator)) {
                alert('Este navegador não suporta notificações push.');
                return;
            }
            const permission = await Notification.requestPermission();
            if (permission !== 'granted') {
                this.pushStatus = 'Permissão negada no navegador';
                return;
            }
            const firebaseConfig = {
                apiKey: "AIzaSyBODcAfLJ1gOw35KgYNPw8TTwP9XO2rbCI",
                authDomain: "financas-paulo-isabela.firebaseapp.com",
                databaseURL: "https://financas-paulo-isabela-default-rtdb.firebaseio.com",
                projectId: "financas-paulo-isabela",
                storageBucket: "financas-paulo-isabela.firebasestorage.app",
                messagingSenderId: "851470825434",
                appId: "1:851470825434:web:5ebd4d84747cfb5e0cf2e3"
            };
            if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
            const messaging = firebase.messaging();
            const reg = await navigator.serviceWorker.ready;
            const token = await messaging.getToken({
                vapidKey: 'BJPtdD5je_MAvpNyQwkGjDPrpGNE_AvOEe4XEJMD969gyPyf9P09q6ldXmkGF-EKUV8BU6_5pJHb5SWvvG1MfMY',
                serviceWorkerRegistration: reg
            });
            if (token) {
                const deviceId = btoa(token).slice(-16).replace(/[^a-zA-Z0-9]/g, '');
                await fetch(getAuthDbUrl(`https://financas-paulo-isabela-default-rtdb.firebaseio.com/rooms/2325Ogros/pushTokens/${deviceId}.json`), {
                    method: 'PUT',
                    body: JSON.stringify({ token, updatedAt: Date.now(), ua: navigator.userAgent.slice(0, 50) })
                });
                localStorage.setItem('financas_push_token', token);
                this.pushStatus = 'Ativado neste aparelho ✅';
                alert('Notificações push ativadas com sucesso neste celular!');
            }
        } catch (err) {
            console.error(err);
            alert('Erro ao ativar notificações: ' + (err.message || err));
        }
    },

    initForegroundPushListener() {
        try {
            // Reagenda os lembretes nativos ao autenticar e sempre que o app volta para o primeiro plano
            if (this.isCapacitorNative && !this._nativeReminderListenersBound) {
                this._nativeReminderListenersBound = true;
                window.addEventListener('firebase-auth-ready', () => {
                    this.scheduleNativeReminderResync(500);
                });
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState !== 'visible') return;
                    if (Date.now() - this._lastRemindersSyncAt < 60000) return;
                    this.scheduleNativeReminderResync(500);
                });
            }

            if (!('Notification' in window) || typeof firebase === 'undefined') return;
            const firebaseConfig = {
                apiKey: "AIzaSyBODcAfLJ1gOw35KgYNPw8TTwP9XO2rbCI",
                authDomain: "financas-paulo-isabela.firebaseapp.com",
                databaseURL: "https://financas-paulo-isabela-default-rtdb.firebaseio.com",
                projectId: "financas-paulo-isabela",
                storageBucket: "financas-paulo-isabela.firebasestorage.app",
                messagingSenderId: "851470825434",
                appId: "1:851470825434:web:5ebd4d84747cfb5e0cf2e3"
            };
            if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
            const messaging = firebase.messaging();
            messaging.onMessage((payload) => {
                const title = (payload.notification && payload.notification.title) || (payload.data && payload.data.title) || 'Finanças Alves';
                const body = (payload.notification && payload.notification.body) || (payload.data && payload.data.body) || 'Você tem uma atualização pendente.';
                if (Notification.permission === 'granted' && 'serviceWorker' in navigator) {
                    navigator.serviceWorker.ready.then((reg) => {
                        reg.showNotification(title, {
                            body,
                            icon: './icon-192.png',
                            badge: './icon-192.png',
                            tag: 'financas-alves-foreground'
                        });
                    }).catch(() => {});
                }
            });
        } catch (e) {
            console.warn('Foreground push listener não inicializado:', e);
        }
    }
};
