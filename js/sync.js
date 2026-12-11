// ============================================================================
// PERSISTÊNCIA LOCAL, FILA OFFLINE E SINCRONIZAÇÃO FIREBASE REALTIME DB
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['sync'] = {
    // Firebase Config Embutido
                firebaseUrl: 'https://financas-paulo-isabela-default-rtdb.firebaseio.com',

    roomCode: '2325Ogros',

    cloudConnected: false,

    syncStatusText: 'Sincronizando...',

    lastUpdatedAt: parseInt(localStorage.getItem('financas_alves_updated_at') || '0', 10),

    initialCloudSynced: false,

    loadLocalData() {
                    try {
                        this.transactions = JSON.parse(localStorage.getItem('financas_alves_tx') || '[]');
                        this.cards = JSON.parse(localStorage.getItem('financas_alves_cards') || '[]');
                        this.savingsAccounts = JSON.parse(localStorage.getItem('financas_alves_accounts') || '[]');
                        this.customCategories = JSON.parse(localStorage.getItem('financas_alves_categories') || '[]');
                        this.globalBudgetLimit = parseFloat(localStorage.getItem('financas_alves_global_budget') || '0');
                        this.globalBudgetInput = this.globalBudgetLimit;
                        this.categoryBudgets = JSON.parse(localStorage.getItem('financas_alves_cat_budgets') || '{}');
                        this.quickFavorites = JSON.parse(localStorage.getItem('financas_alves_favorites') || '[]');
                        this.customCategoryRules = JSON.parse(localStorage.getItem('financas_alves_cat_rules') || '[]');
                        this.coupleSplitMode = localStorage.getItem('financas_alves_couple_split') || 'equal';
                    } catch (e) {}
                },

    saveAll(pushCloud = true) {
                    localStorage.setItem('financas_alves_tx', JSON.stringify(this.transactions));
                    localStorage.setItem('financas_alves_cards', JSON.stringify(this.cards));
                    localStorage.setItem('financas_alves_accounts', JSON.stringify(this.savingsAccounts));
                    localStorage.setItem('financas_alves_categories', JSON.stringify(this.customCategories));
                    localStorage.setItem('financas_alves_global_budget', String(this.globalBudgetLimit));
                    localStorage.setItem('financas_alves_cat_budgets', JSON.stringify(this.categoryBudgets));
                    localStorage.setItem('financas_alves_favorites', JSON.stringify(this.quickFavorites));
                    localStorage.setItem('financas_alves_cat_rules', JSON.stringify(this.customCategoryRules));
                    localStorage.setItem('financas_alves_couple_split', this.coupleSplitMode || 'equal');
                    // Mantém os lembretes nativos do Android em dia com as contas salvas/alteradas
                    if (typeof this.scheduleNativeReminderResync === 'function') this.scheduleNativeReminderResync();
                    if (pushCloud) {
                        this.lastUpdatedAt = Date.now();
                        localStorage.setItem('financas_alves_updated_at', String(this.lastUpdatedAt));
                        this.pushToCloud();
                    }
                    this.$nextTick(() => this.renderCharts());
                },

    // --- FILA DE SINCRONIZAÇÃO OFFLINE AO RECONECTAR ---
                SYNC_QUEUE_KEY: 'financas_alves_sync_queue_v1',

    isOnline: navigator.onLine,

    pendingSyncCount: 0,

    isFlushingQueue: false,

    initOfflineSyncQueue() {
                    this.isOnline = navigator.onLine;
                    this.updateQueueCount();

                    window.addEventListener('online', () => {
                        this.isOnline = true;
                        this.syncStatusText = 'Reconectado — enviando fila...';
                        this.flushSyncQueue();
                    });

                    window.addEventListener('offline', () => {
                        this.isOnline = false;
                        this.cloudConnected = false;
                        this.syncStatusText = 'Offline — alterações salvas na fila';
                    });

                    document.addEventListener('visibilitychange', () => {
                        if (document.visibilityState === 'visible' && navigator.onLine) {
                            this.isOnline = true;
                            this.flushSyncQueue();
                        }
                    });

                    if (this.isOnline && this.pendingSyncCount > 0) {
                        this.flushSyncQueue();
                    }
                },

    getSyncQueue() {
                    try {
                        const raw = localStorage.getItem(this.SYNC_QUEUE_KEY);
                        const parsed = raw ? JSON.parse(raw) : [];
                        return Array.isArray(parsed) ? parsed : [];
                    } catch (e) {
                        return [];
                    }
                },

    saveSyncQueue(queue) {
                    localStorage.setItem(this.SYNC_QUEUE_KEY, JSON.stringify(queue));
                    this.updateQueueCount();
                },

    updateQueueCount() {
                    this.pendingSyncCount = this.getSyncQueue().length;
                },

    buildCloudPayload(overridePayload = null) {
                    const updatedAt = Number(overridePayload?.updatedAt || this.lastUpdatedAt || Date.now());
                    return {
                        items: Array.isArray(overridePayload?.items) ? overridePayload.items : (this.transactions || []),
                        cards: Array.isArray(overridePayload?.cards) ? overridePayload.cards : (this.cards || []),
                        accounts: Array.isArray(overridePayload?.accounts) ? overridePayload.accounts : (this.savingsAccounts || []),
                        categories: Array.isArray(overridePayload?.categories) ? overridePayload.categories : (this.customCategories || []),
                        globalBudget: overridePayload?.globalBudget !== undefined ? Number(overridePayload.globalBudget) : (Number(this.globalBudgetLimit) || 0),
                        categoryBudgets: overridePayload?.categoryBudgets || this.categoryBudgets || {},
                        favorites: Array.isArray(overridePayload?.favorites) ? overridePayload.favorites : (this.quickFavorites || []),
                        categoryRules: Array.isArray(overridePayload?.categoryRules) ? overridePayload.categoryRules : (this.customCategoryRules || []),
                        coupleSplitMode: overridePayload?.coupleSplitMode || this.coupleSplitMode || 'equal',
                        updatedAt
                    };
                },

    enqueueCloudSync(payload = null) {
                    const normalized = this.buildCloudPayload(payload);
                    const queue = this.getSyncQueue();
                    queue.push({
                        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                        queuedAt: Date.now(),
                        payload: normalized
                    });
                    this.saveSyncQueue(queue);
                    this.cloudConnected = false;
                    this.syncStatusText = `Offline — ${this.pendingSyncCount} alteração(ões) na fila`;
                },

    async sendPayloadToFirebase(payload) {
                    const baseUrl = String(this.firebaseUrl || '').replace(/\/+$/, '');
                    const endpoint = getAuthDbUrl(`${baseUrl}/rooms/${encodeURIComponent(this.roomCode)}.json`);
                    const normalized = this.buildCloudPayload(payload);

                    const res = await fetch(endpoint, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(normalized)
                    });
                    if (!res.ok) {
                        throw new Error(`HTTP ${res.status}`);
                    }
                    return true;
                },

    async flushSyncQueue() {
                    if (this.isFlushingQueue || !navigator.onLine) return;
                    const queue = this.getSyncQueue();
                    if (!queue.length) {
                        this.updateQueueCount();
                        return;
                    }

                    this.isFlushingQueue = true;
                    try {
                        const latestEntry = queue[queue.length - 1];
                        const localTs = Number(localStorage.getItem('financas_alves_updated_at') || this.lastUpdatedAt || 0);
                        const candidate = this.buildCloudPayload(latestEntry.payload);
                        const payloadToSend = localTs > (candidate.updatedAt || 0)
                            ? this.buildCloudPayload({ updatedAt: localTs })
                            : candidate;

                        await this.sendPayloadToFirebase(payloadToSend);
                        this.saveSyncQueue([]);
                        this.isOnline = true;
                        this.cloudConnected = true;
                        this.initialCloudSynced = true;
                        this.syncStatusText = 'Sincronizado com Firebase';
                    } catch (e) {
                        this.isOnline = false;
                        this.cloudConnected = false;
                        this.syncStatusText = `Aguardando rede (${this.pendingSyncCount} na fila)`;
                    } finally {
                        this.isFlushingQueue = false;
                        this.updateQueueCount();
                    }
                },

    async initCloudSync() {
                    window.addEventListener('firebase-auth-ready', () => {
                        this.pullFromCloud();
                    });
                    if (firebaseAuthToken) {
                        await this.pullFromCloud();
                    }
                    setInterval(() => {
                        if (firebaseAuthToken) this.pullFromCloud();
                    }, 10000);
                },

    async pushToCloud(forceOverride = false) {
                    const payload = this.buildCloudPayload();

                    if (!navigator.onLine) {
                        this.isOnline = false;
                        this.enqueueCloudSync(payload);
                        return;
                    }

                    if (!this.initialCloudSynced && !forceOverride) {
                        await this.pullFromCloud();
                    }

                    try {
                        await this.sendPayloadToFirebase(payload);
                        this.isOnline = true;
                        this.cloudConnected = true;
                        this.initialCloudSynced = true;
                        this.syncStatusText = 'Sincronizado com Firebase';
                        if (this.pendingSyncCount > 0) {
                            await this.flushSyncQueue();
                        }
                    } catch (e) {
                        this.isOnline = false;
                        this.enqueueCloudSync(payload);
                    }
                },

    async pullFromCloud() {
                    if (!navigator.onLine) {
                        this.isOnline = false;
                        this.cloudConnected = false;
                        return;
                    }
                    if (this.pendingSyncCount > 0) {
                        await this.flushSyncQueue();
                    }
                    try {
                        const baseUrl = String(this.firebaseUrl || '').replace(/\/+$/, '');
                        const res = await fetch(getAuthDbUrl(`${baseUrl}/rooms/${encodeURIComponent(this.roomCode)}.json`));
                        if (!res.ok) return;
                        const data = await res.json();
                        this.isOnline = true;
                        this.cloudConnected = true;
                        this.initialCloudSynced = true;
                        this.syncStatusText = 'Sincronizado com Firebase';
                        if (data && (data.updatedAt || 0) > this.lastUpdatedAt) {
                            this.transactions = Array.isArray(data.items) ? data.items : [];
                            this.cards = Array.isArray(data.cards) ? data.cards : [];
                            this.savingsAccounts = Array.isArray(data.accounts) ? data.accounts : [];
                            this.customCategories = Array.isArray(data.categories) ? data.categories : [];
                            this.globalBudgetLimit = Number(data.globalBudget || 0);
                            this.globalBudgetInput = this.globalBudgetLimit;
                            this.categoryBudgets = data.categoryBudgets || {};
                            this.quickFavorites = Array.isArray(data.favorites) ? data.favorites : [];
                            if (Array.isArray(data.categoryRules)) this.customCategoryRules = data.categoryRules;
                            if (data.coupleSplitMode) this.coupleSplitMode = data.coupleSplitMode;
                            this.lastUpdatedAt = data.updatedAt;
                            localStorage.setItem('financas_alves_updated_at', String(this.lastUpdatedAt));
                            this.saveAll(false);
                            this.ensureContinuousRecurrences(false);
                        }
                    } catch (e) {
                        this.cloudConnected = false;
                    }
                },

    forceCloudSync() {
                    if (!navigator.onLine) {
                        this.isOnline = false;
                        this.syncStatusText = `Offline (${this.pendingSyncCount} na fila)`;
                        return;
                    }
                    this.flushSyncQueue()
                        .then(() => this.pullFromCloud())
                        .then(() => this.pushToCloud(true));
                }
};
