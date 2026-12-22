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
                        localStorage.setItem(this.SYNC_DIRTY_KEY, '1');
                        this.pushToCloud();
                    }
                    this.$nextTick(() => this.renderCharts());
                },

    // --- SINCRONIZAÇÃO COM MESCLAGEM ---
    // Compara 3 versões: a última sincronizada (base), a deste aparelho e a da nuvem.
    // Assim cada lado só altera o que realmente mudou, em vez de substituir tudo.
    SYNC_BASE_KEY: 'financas_alves_sync_base_v1',
    SYNC_DIRTY_KEY: 'financas_alves_sync_dirty',
    SYNC_QUEUE_KEY: 'financas_alves_sync_queue_v1', // fila antiga (até V3.64)

    isOnline: navigator.onLine,
    pendingSyncCount: 0,
    isFlushingQueue: false,
    syncAgain: false,

    initOfflineSyncQueue() {
        // Quem tinha fila pendente na versão antiga continua marcado como pendente
        const oldQueue = localStorage.getItem(this.SYNC_QUEUE_KEY);
        if (oldQueue && oldQueue !== '[]') localStorage.setItem(this.SYNC_DIRTY_KEY, '1');
        localStorage.removeItem(this.SYNC_QUEUE_KEY);
        this.updateQueueCount();

        window.addEventListener('online', () => {
            this.isOnline = true;
            this.syncStatusText = 'Reconectado — sincronizando...';
            this.syncNow();
        });
        window.addEventListener('offline', () => {
            this.isOnline = false;
            this.cloudConnected = false;
            this.syncStatusText = 'Offline — alterações salvas no aparelho';
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') this.syncNow();
        });
    },

    updateQueueCount() {
        this.pendingSyncCount = (!navigator.onLine && localStorage.getItem(this.SYNC_DIRTY_KEY)) ? 1 : 0;
    },

    buildCloudPayload() {
        // Cópia simples dos dados (sem os "proxies" do Alpine)
        return JSON.parse(JSON.stringify({
            items: this.transactions || [],
            cards: this.cards || [],
            accounts: this.savingsAccounts || [],
            categories: this.customCategories || [],
            globalBudget: Number(this.globalBudgetLimit) || 0,
            categoryBudgets: this.categoryBudgets || {},
            favorites: this.quickFavorites || [],
            categoryRules: this.customCategoryRules || [],
            coupleSplitMode: this.coupleSplitMode || 'equal'
        }));
    },

    // Texto padronizado para comparar (o Firebase apaga null e listas vazias e muda a ordem das chaves)
    canon(v) {
        if (v === null || v === undefined) return '';
        if (typeof v !== 'object') return JSON.stringify(v);
        if (Array.isArray(v)) return v.length ? '[' + v.map(x => this.canon(x)).join(',') + ']' : '';
        const parts = Object.keys(v).sort()
            .map(k => [k, this.canon(v[k])]).filter(p => p[1] !== '')
            .map(p => JSON.stringify(p[0]) + ':' + p[1]);
        return parts.length ? '{' + parts.join(',') + '}' : '';
    },

    samePayload(a, b) {
        const norm = p => this.canon(Object.fromEntries(Object.keys(this.buildCloudPayload()).map(k =>
            [k, Array.isArray(p?.[k]) ? p[k].map(x => this.canon(x)).sort() : p?.[k]])));
        return norm(a) === norm(b);
    },

    // Um valor: se este aparelho não mudou, vale o da nuvem; se mudou, vale o deste aparelho
    pick(base, local, remote) {
        return this.canon(local) === this.canon(base) ? remote : local;
    },

    // Objeto: decide campo a campo
    mergeFields(base, local, remote) {
        const out = {};
        new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]).forEach(k => {
            const v = this.pick(base?.[k], local?.[k], remote?.[k]);
            if (v !== undefined && v !== null) out[k] = v;
        });
        return out;
    },

    // Lista: decide item a item, identificando cada um pelo id (ou nome/palavra-chave)
    mergeList(base, local, remote, hasBase) {
        const index = list => {
            const map = new Map();
            (Array.isArray(list) ? list : Object.values(list || {})).filter(Boolean).forEach(x => {
                let key = String(x.id || x.name || x.keyword || this.canon(x));
                while (map.has(key)) key += '#';
                map.set(key, x);
            });
            return map;
        };
        const b = index(base), l = index(local), r = index(remote);
        const out = [];
        new Set([...r.keys(), ...l.keys()]).forEach(key => {
            const bi = b.get(key), li = l.get(key), ri = r.get(key);
            if (li && ri) out.push(this.mergeFields(bi, li, ri));
            else {
                const item = li || ri;
                // Existe só de um lado: é novo (ou foi editado) -> mantém; se está igual à base, foi excluído
                if (!hasBase || !bi || this.canon(item) !== this.canon(bi)) out.push(item);
            }
        });
        return out;
    },

    mergePayloads(base, local, remote) {
        const hasBase = Boolean(base);
        const out = {};
        ['items', 'cards', 'accounts', 'categories', 'favorites', 'categoryRules'].forEach(k => {
            out[k] = this.mergeList(base?.[k], local[k], remote?.[k], hasBase);
        });
        out.categoryBudgets = hasBase
            ? this.mergeFields(base.categoryBudgets, local.categoryBudgets, remote?.categoryBudgets)
            : { ...(remote?.categoryBudgets || {}), ...local.categoryBudgets };
        ['globalBudget', 'coupleSplitMode'].forEach(k => {
            const v = hasBase ? this.pick(base[k], local[k], remote?.[k]) : local[k];
            out[k] = v ?? local[k];
        });
        return out;
    },

    loadSyncBase() {
        try {
            const raw = localStorage.getItem(this.SYNC_BASE_KEY);
            return raw ? JSON.parse(LZString.decompressFromUTF16(raw)) : null;
        } catch (e) { return null; }
    },

    saveSyncBase(payload) {
        try {
            localStorage.setItem(this.SYNC_BASE_KEY, LZString.compressToUTF16(JSON.stringify(payload)));
        } catch (e) {
            localStorage.removeItem(this.SYNC_BASE_KEY);
        }
    },

    applyPayload(p) {
        this.transactions = p.items;
        this.cards = p.cards;
        this.savingsAccounts = p.accounts;
        this.customCategories = p.categories;
        this.globalBudgetLimit = p.globalBudget;
        this.globalBudgetInput = p.globalBudget;
        this.categoryBudgets = p.categoryBudgets;
        this.quickFavorites = p.favorites;
        this.customCategoryRules = p.categoryRules;
        this.coupleSplitMode = p.coupleSplitMode;
        this.saveAll(false);
        this.ensureContinuousRecurrences(false);
    },

    async syncNow() {
        if (!navigator.onLine) {
            this.isOnline = false;
            this.cloudConnected = false;
            this.updateQueueCount();
            return;
        }
        if (!firebaseAuthToken) return;
        // Uma sincronização por vez; pedidos durante ela viram uma nova rodada
        if (this.isFlushingQueue) { this.syncAgain = true; return; }
        this.isFlushingQueue = true;
        this.lastSyncCheck = Date.now();

        try {
            const baseUrl = String(this.firebaseUrl || '').replace(/\/+$/, '');
            const url = () => getAuthDbUrl(`${baseUrl}/rooms/${encodeURIComponent(this.roomCode)}.json`);
            let done = false;

            for (let attempt = 0; attempt < 5 && !done; attempt++) {
                const res = await fetch(url(), { headers: { 'X-Firebase-ETag': 'true' }, cache: 'no-store' });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const etag = res.headers.get('ETag');
                const remote = await res.json();

                const sent = this.buildCloudPayload();
                const base = this.loadSyncBase();
                const dirty = localStorage.getItem(this.SYNC_DIRTY_KEY);
                let merged;
                if (!remote) merged = sent;
                else if (!base && !dirty) merged = this.mergePayloads(sent, sent, remote); // primeira vez, sem nada pendente: vale a nuvem
                else merged = this.mergePayloads(base, sent, remote);

                if (!remote || !this.samePayload(merged, remote)) {
                    const headers = { 'Content-Type': 'application/json' };
                    if (etag) headers['if-match'] = etag; // só grava se a nuvem não mudou desde a leitura
                    const put = await fetch(url(), {
                        method: 'PUT',
                        headers,
                        // ...remote preserva o que não é gerenciado aqui (ex.: pushTokens)
                        body: JSON.stringify({ ...(remote || {}), ...merged, updatedAt: Date.now() })
                    });
                    if (put.status === 412) continue; // alguém gravou antes: lê e mescla de novo
                    if (!put.ok) throw new Error(`HTTP ${put.status}`);
                }

                // Mantém o que foi alterado neste aparelho enquanto a rede respondia
                const current = this.buildCloudPayload();
                const result = this.mergePayloads(sent, current, merged);
                this.saveSyncBase(merged);
                if (!this.samePayload(result, current)) this.applyPayload(result);
                if (this.samePayload(result, merged)) localStorage.removeItem(this.SYNC_DIRTY_KEY);
                else this.syncAgain = true;
                done = true;
            }
            if (!done) throw new Error('conflito');

            this.isOnline = true;
            this.cloudConnected = true;
            this.syncStatusText = 'Sincronizado com Firebase';
        } catch (e) {
            this.cloudConnected = false;
            this.syncStatusText = 'Falha ao sincronizar — tentando de novo';
        } finally {
            this.isFlushingQueue = false;
            this.updateQueueCount();
            if (this.syncAgain) {
                this.syncAgain = false;
                setTimeout(() => this.syncNow(), 500);
            }
        }
    },

    // --- ESCUTA EM TEMPO REAL ---
    // O Firebase avisa quando a sala muda; quem grava e mescla continua sendo o syncNow()
    listening: false,
    lastSyncCheck: 0,

    startListener() {
        if (this.listening || !firebaseAuthToken || typeof firebase === 'undefined' || !firebase.database) return;
        this.listening = true; // evita escutas duplicadas
        firebase.database().ref(`rooms/${this.roomCode}`).on('value',
            () => this.syncNow(),
            () => { this.listening = false; } // escuta cancelada (ex.: saiu da conta)
        );
    },

    async initCloudSync() {
        window.addEventListener('firebase-auth-ready', () => {
            this.startListener();
            this.syncNow();
        });
        // Reserva: a cada 60 s; a cada 10 s se a escuta caiu ou há alteração não enviada
        setInterval(() => {
            this.startListener();
            const urgent = !this.listening || !this.cloudConnected || localStorage.getItem(this.SYNC_DIRTY_KEY);
            if (urgent || Date.now() - this.lastSyncCheck >= 60000) this.syncNow();
        }, 10000);
        this.startListener();
        await this.syncNow();
    },

    pushToCloud() { return this.syncNow(); },

    forceCloudSync() { return this.syncNow(); }
};
