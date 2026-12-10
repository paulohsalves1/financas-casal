// ============================================================================
// NOTIFICAÇÕES PUSH (FCM NATIVO + WEB) E LEMBRETES LOCAIS EXATOS (CAPACITOR)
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

    scheduledRemindersCount: 0,

    nextReminderSummary: '',

    fcmRemoteStatus: localStorage.getItem('financas_native_fcm_token')
        ? 'Conectado ao servidor (FCM ativo) ✅'
        : 'Aguardando sincronização no APK',

    pushStatus: (
        localStorage.getItem('financas_native_notif_enabled') === '1'
            ? 'Ativado no APK (Alarme Exato + Push Nuvem) ✅'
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

    getNativePushNotifications() {
        try {
            const cap = window.Capacitor;
            if (!cap) return null;
            const isNative = typeof cap.isNativePlatform === 'function'
                ? cap.isNativePlatform()
                : (typeof cap.getPlatform === 'function' && cap.getPlatform() !== 'web');
            if (!isNative) return null;
            return (cap.Plugins && cap.Plugins.PushNotifications)
                || (typeof cap.registerPlugin === 'function' ? cap.registerPlugin('PushNotifications') : null);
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
        } catch (e) {}
    },

    async refreshScheduledCount() {
        const localNotif = this.getNativeLocalNotifications();
        if (!localNotif) {
            this.scheduledRemindersCount = 0;
            this.nextReminderSummary = 'Disponível apenas no APK Android instalado';
            return;
        }
        try {
            const pending = await localNotif.getPending();
            const list = (pending && Array.isArray(pending.notifications)) ? pending.notifications : [];
            const realReminders = list.filter(n => n.id !== 999900 && n.id !== 999901);
            this.scheduledRemindersCount = realReminders.length;

            if (realReminders.length > 0) {
                const sorted = [...realReminders].sort((a, b) => {
                    const ta = new Date(a.schedule?.at || 0).getTime();
                    const tb = new Date(b.schedule?.at || 0).getTime();
                    return ta - tb;
                });
                const first = sorted[0];
                const dt = first.schedule && first.schedule.at ? new Date(first.schedule.at) : null;
                if (dt && !isNaN(dt.getTime())) {
                    const dd = String(dt.getDate()).padStart(2, '0');
                    const mm = String(dt.getMonth() + 1).padStart(2, '0');
                    const hh = String(dt.getHours()).padStart(2, '0');
                    const mi = String(dt.getMinutes()).padStart(2, '0');
                    this.nextReminderSummary = `Próximo: ${dd}/${mm} às ${hh}:${mi} — ${first.title}`;
                } else {
                    this.nextReminderSummary = first.title || 'Agendado no sistema Android';
                }
            } else {
                this.nextReminderSummary = 'Nenhuma conta pendente nos próximos 60 dias';
            }
        } catch (e) {
            this.nextReminderSummary = 'Não foi possível ler a fila do Android';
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
                        body: `Teste concluído! Lembretes ativos para às ${this.notifTime} (${this.scheduledRemindersCount} agendado(s)).`,
                        channelId: 'financas_lembretes',
                        schedule: { at: new Date(Date.now() + 2000), allowWhileIdle: true },
                        smallIcon: 'ic_launcher'
                    }
                ]
            });
            alert('Notificação de teste enviada! Aguarde 2 segundos e confira a barra superior do celular.');
        } catch (err) {
            console.error(err);
            alert('Erro ao testar notificação nativa: ' + (err.message || err));
        }
    },

    async savePushTokenToFirebase(token, platformLabel = 'web') {
        if (!token) return;
        const cleanId = btoa(token).slice(-20).replace(/[^a-zA-Z0-9]/g, '');
        const payload = {
            token,
            platform: platformLabel,
            updatedAt: Date.now(),
            ua: navigator.userAgent.slice(0, 60)
        };
        const url = getAuthDbUrl(`https://financas-paulo-isabela-default-rtdb.firebaseio.com/rooms/2325Ogros/pushTokens/${cleanId}.json`);
        await fetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    },

    async registerNativeFcmPush(showAlert = false) {
        const pushPlugin = this.getNativePushNotifications();
        if (!pushPlugin) {
            this.fcmRemoteStatus = 'Disponível apenas no APK Android';
            if (showAlert) alert('O Push Remoto nativo funciona dentro do APK instalado no Android.');
            return;
        }

        try {
            let perm = await pushPlugin.checkPermissions();
            if (perm.receive !== 'granted') {
                perm = await pushPlugin.requestPermissions();
            }
            if (perm.receive !== 'granted') {
                this.fcmRemoteStatus = 'Permissão de Push negada no Android';
                if (showAlert) alert('Libere as notificações nas configurações do Android para receber avisos da nuvem.');
                return;
            }

            if (!this._fcmListenersBound) {
                this._fcmListenersBound = true;

                pushPlugin.addListener('registration', async (tokenObj) => {
                    const token = tokenObj && tokenObj.value;
                    if (token) {
                        localStorage.setItem('financas_native_fcm_token', token);
                        this.fcmRemoteStatus = 'Conectado ao servidor (FCM ativo) ✅';
                        try {
                            await this.savePushTokenToFirebase(token, 'android-apk');
                        } catch (e) {
                            console.warn('Falha ao enviar token FCM ao Firebase:', e);
                        }
                    }
                });

                pushPlugin.addListener('registrationError', (err) => {
                    console.warn('Erro no registro FCM nativo:', err);
                    this.fcmRemoteStatus = 'Falha no registro FCM (verifique google-services.json)';
                });

                pushPlugin.addListener('pushNotificationReceived', async (notification) => {
                    const localNotif = this.getNativeLocalNotifications();
                    if (localNotif) {
                        await this.ensureNativeNotificationChannel(localNotif);
                        await localNotif.schedule({
                            notifications: [{
                                id: Math.floor(100000 + Math.random() * 800000),
                                title: notification.title || 'Finanças Alves',
                                body: notification.body || 'Você tem contas pendentes para conferir.',
                                channelId: 'financas_lembretes',
                                schedule: { at: new Date(Date.now() + 500), allowWhileIdle: true },
                                smallIcon: 'ic_launcher'
                            }]
                        });
                    }
                });
            }

            await pushPlugin.register();

            // Reenvia token já salvo caso o evento registration não dispare novamente
            const cachedToken = localStorage.getItem('financas_native_fcm_token');
            if (cachedToken) {
                this.fcmRemoteStatus = 'Conectado ao servidor (FCM ativo) ✅';
                await this.savePushTokenToFirebase(cachedToken, 'android-apk');
            }

            if (showAlert) {
                alert('Push Remoto sincronizado! O servidor enviará avisos automáticos às 08h00 mesmo se o aplicativo ficar fechado por vários dias.');
            }
        } catch (err) {
            console.warn('registerNativeFcmPush erro:', err);
            this.fcmRemoteStatus = 'Plugin FCM aguardando novo APK';
            if (showAlert) {
                alert('Instale o novo APK V3.56 para ativar o receptor nativo de Push Remoto (FCM).');
            }
        }
    },

    async syncNativeLocalReminders(showWelcome = false) {
        const localNotif = this.getNativeLocalNotifications();
        if (!localNotif || !this.nativeNotifEnabled) return;

        try {
            const perm = await localNotif.checkPermissions();
            if (perm.display !== 'granted') return;

            await this.ensureNativeNotificationChannel(localNotif);

            // Cancela agendamentos anteriores para evitar duplicidade
            const pending = await localNotif.getPending();
            if (pending && Array.isArray(pending.notifications) && pending.notifications.length > 0) {
                await localNotif.cancel({ notifications: pending.notifications });
            }

            const [hh, mm] = (this.notifTime || '08:00').split(':').map(n => parseInt(n, 10) || 0);
            const now = new Date();
            const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            const maxFuture = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 60);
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

            const notificationsToSchedule = [];
            let seqId = 1001;

            if (showWelcome) {
                notificationsToSchedule.push({
                    id: 999900,
                    title: 'Finanças Alves ✅',
                    body: `Notificações ativadas! Avisaremos sobre vencimentos todos os dias às ${this.notifTime}.`,
                    channelId: 'financas_lembretes',
                    schedule: { at: new Date(Date.now() + 2000), allowWhileIdle: true },
                    smallIcon: 'ic_launcher'
                });
            }

            // Lembrete consolidado para contas atrasadas (próximo horário HH:MM disponível)
            if (overdueItems.length > 0) {
                let nextOverdueAlert = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
                if (nextOverdueAlert.getTime() <= Date.now() + 5000) {
                    nextOverdueAlert = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hh, mm, 0);
                }
                const totalOverdue = overdueItems.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
                const sampleNames = overdueItems.slice(0, 3).map(i => i.description).join(', ');
                notificationsToSchedule.push({
                    id: seqId++,
                    title: `⚠️ ${overdueItems.length} conta(s) atrasada(s) (${this.formatCurrency(totalOverdue)})`,
                    body: overdueItems.length > 3 ? `${sampleNames} e mais ${overdueItems.length - 3}...` : sampleNames,
                    channelId: 'financas_lembretes',
                    schedule: { at: nextOverdueAlert, allowWhileIdle: true },
                    smallIcon: 'ic_launcher'
                });
            }

            // Lembretes por data de vencimento (hoje e próximos 60 dias)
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
                    schedule: { at: triggerAt, allowWhileIdle: true },
                    smallIcon: 'ic_launcher'
                });
            });

            if (notificationsToSchedule.length > 0) {
                await localNotif.schedule({ notifications: notificationsToSchedule });
            }

            await this.refreshScheduledCount();
        } catch (err) {
            console.warn('Falha ao agendar lembretes nativos:', err);
        }
    },

    async enablePushNotifications() {
        try {
            // 1. Ambiente APK Android (Capacitor Nativo) -> Alarme Local Exato + Push Remoto FCM
            const localNotif = this.getNativeLocalNotifications();
            if (localNotif) {
                const perm = await localNotif.requestPermissions();
                if (perm.display !== 'granted') {
                    this.pushStatus = 'Permissão negada no Android';
                    alert('Permissão negada. Libere as notificações em Configurações > Aplicativos > Finanças Alves.');
                    return;
                }
                this.isCapacitorNative = true;
                this.nativeNotifEnabled = true;
                localStorage.setItem('financas_native_notif_enabled', '1');
                localStorage.setItem('financas_notif_time', this.notifTime || '08:00');
                this.pushStatus = 'Ativado no APK (Alarme Exato + Push Nuvem) ✅';
                await this.syncNativeLocalReminders(true);
                await this.registerNativeFcmPush(false);
                alert(`Notificações ativadas com sucesso! ${this.scheduledRemindersCount} lembrete(s) agendado(s) no Android + Push Remoto sincronizado.`);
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
                await this.savePushTokenToFirebase(token, 'web-pwa');
                localStorage.setItem('financas_push_token', token);
                this.pushStatus = 'Ativado neste aparelho ✅';
                alert('Notificações push ativadas com sucesso neste navegador!');
            }
        } catch (err) {
            console.error(err);
            alert('Erro ao ativar notificações: ' + (err.message || err));
        }
    },

    initForegroundPushListener() {
        try {
            // Reagenda alarmes locais e sincroniza FCM sempre que o app volta para o primeiro plano ou autentica
            if (this.isCapacitorNative) {
                window.addEventListener('firebase-auth-ready', () => {
                    if (this.nativeNotifEnabled) {
                        this.syncNativeLocalReminders(false);
                        this.registerNativeFcmPush(false);
                    }
                });
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible' && this.nativeNotifEnabled) {
                        this.syncNativeLocalReminders(false);
                    }
                });
                this.refreshScheduledCount();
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
