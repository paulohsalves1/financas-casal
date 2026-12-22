// ============================================================================
// LANÇAMENTOS, RECORRÊNCIAS, AGRUPAMENTO DIÁRIO E ALERTAS DE VENCIMENTO
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['transacoes'] = {
    // Dados Principais
                transactions: [],

    // Filtros Transações
                searchQuery: '',

    filterType: 'all',

    filterCategory: '',

    filterCardId: '',

    selectedTxIds: [],

    selectionMode: false,

    // Alteração de data em lote (não altera lançamentos de cartão)
    bulkDateModal: { open: false, date: '', complete: false },

    // Modais & Formulários
                isModalOpen: false,

    editingTx: null,

    editScope: 'single',

    showCalcPad: false,

    form: {
                    type: 'expense', amountExpr: '', description: '', date: '',
                    category: 'Alimentação', owner: 'Casa', status: 'completed',
                    isCreditCard: false, cardId: '', installments: 1,
                    fromAccount: 'Carteira', toAccount: '',
                    recurrence: 'none', recurrenceEndMode: 'indefinite', repeatCount: 12, recurrenceEndDate: ''
                },

    dueModal: { open: false, title: '', items: [] },

    deleteModal: { open: false, title: '', message: '', hasSeries: false, targetTx: null, isBulk: false },

    get basePeriodTransactions() {
                    const prefix = this.isAnnualView
                        ? `${this.selectedYear}-`
                        : `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}`;
                    return this.transactions.filter(t => {
                        if (!t.date || !t.date.startsWith(prefix)) return false;
                        if (this.selectedOwner !== 'Todos' && t.owner !== this.selectedOwner && t.owner !== 'Casa') return false;
                        return true;
                    });
                },

    get priorAccumulatedBalances() {
                    const cutoff = this.isAnnualView
                        ? `${this.selectedYear}-01-01`
                        : `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}-01`;
                    let priorCompleted = 0;
                    let priorProjected = 0;
                    this.transactions.forEach(t => {
                        if (!t.date || t.date >= cutoff) return;
                        if (this.selectedOwner !== 'Todos' && t.owner !== this.selectedOwner && t.owner !== 'Casa') return;
                        const amt = Number(t.amount) || 0;
                        let delta = 0;
                        if (t.type === 'income') delta = amt;
                        else if (t.type === 'expense') delta = -amt;
                        else if (t.type === 'transfer') {
                            if (t.fromAccount === 'Carteira') delta = -amt;
                            else if (t.toAccount === 'Carteira') delta = amt;
                        }
                        priorProjected += delta;
                        if (t.status === 'completed') priorCompleted += delta;
                    });
                    return { priorCompleted, priorProjected };
                },

    get metrics() {
                    const prior = this.priorAccumulatedBalances;
                    let incTotal = 0, incComp = 0, expTotal = 0, expComp = 0, cardTotal = 0;
                    let transComp = 0, transAll = 0;

                    this.basePeriodTransactions.forEach(t => {
                        const amt = Number(t.amount) || 0;
                        if (t.type === 'income') {
                            incTotal += amt;
                            if (t.status === 'completed') incComp += amt;
                        } else if (t.type === 'expense') {
                            expTotal += amt;
                            if (t.status === 'completed') expComp += amt;
                            if (t.cardId) cardTotal += amt;
                        } else if (t.type === 'transfer') {
                            let d = 0;
                            if (t.fromAccount === 'Carteira') d = -amt;
                            else if (t.toAccount === 'Carteira') d = amt;
                            transAll += d;
                            if (t.status === 'completed') transComp += d;
                        }
                    });

                    const totalLimiteDisponivel = this.filteredCardsSummary.reduce((acc, c) => acc + c.projectedAvailable, 0);

                    return {
                        saldoAtual: prior.priorCompleted + (incComp - expComp + transComp),
                        saldoPrevistoMes: prior.priorProjected + (incTotal - expTotal + transAll),
                        totalReceitas: incTotal,
                        receitasRecebidas: incComp,
                        totalDespesas: expTotal,
                        despesasPagas: expComp,
                        totalCartoes: cardTotal,
                        totalLimiteDisponivel
                    };
                },

    get monthFilteredTransactions() {
                    return this.basePeriodTransactions.filter(t => {
                        if (this.filterType === 'pending' && t.status === 'completed') return false;
                        if (this.filterType === 'income' && t.type !== 'income') return false;
                        if (this.filterType === 'expense' && t.type !== 'expense') return false;
                        if (this.filterType === 'transfer' && t.type !== 'transfer') return false;
                        if (this.filterCategory && t.category !== this.filterCategory) return false;
                        if (this.filterCardId && t.cardId !== this.filterCardId) return false;
                        if (this.searchQuery.trim()) {
                            const q = this.searchQuery.toLowerCase();
                            const cardName = t.cardId ? this.getCardName(t.cardId).toLowerCase() : '';
                            const match = (t.description || '').toLowerCase().includes(q) ||
                                          (t.category || '').toLowerCase().includes(q) ||
                                          cardName.includes(q);
                            if (!match) return false;
                        }
                        return true;
                    }).sort((a, b) => a.date.localeCompare(b.date));
                },

    get groupedDailyTransactions() {
                    const allPeriodMap = {};
                    this.basePeriodTransactions.forEach(t => {
                        if (!allPeriodMap[t.date]) allPeriodMap[t.date] = [];
                        allPeriodMap[t.date].push(t);
                    });
                    const allDatesAsc = Object.keys(allPeriodMap).sort();
                    let running = this.priorAccumulatedBalances.priorProjected;
                    const endOfDayBalanceByDate = {};

                    allDatesAsc.forEach(date => {
                        let dayNetAll = 0;
                        allPeriodMap[date].forEach(t => {
                            const amt = Number(t.amount) || 0;
                            if (t.type === 'income') dayNetAll += amt;
                            else if (t.type === 'expense') dayNetAll -= amt;
                            else if (t.type === 'transfer') {
                                if (t.fromAccount === 'Carteira') dayNetAll -= amt;
                                else if (t.toAccount === 'Carteira') dayNetAll += amt;
                            }
                        });
                        running += dayNetAll;
                        endOfDayBalanceByDate[date] = running;
                    });

                    const map = {};
                    this.monthFilteredTransactions.forEach(t => {
                        if (!map[t.date]) map[t.date] = [];
                        map[t.date].push(t);
                    });
                    const datesDesc = Object.keys(map).sort((a, b) => b.localeCompare(a));

                    return datesDesc.map(date => {
                        const items = [...map[date]].reverse();
                        let dayNet = 0;
                        items.forEach(t => {
                            const amt = Number(t.amount) || 0;
                            if (t.type === 'income') dayNet += amt;
                            else if (t.type === 'expense') dayNet -= amt;
                            else if (t.type === 'transfer') {
                                if (t.fromAccount === 'Carteira') dayNet -= amt;
                                else if (t.toAccount === 'Carteira') dayNet += amt;
                            }
                        });
                        return {
                            date,
                            items,
                            dayNet,
                            endOfDayBalance: endOfDayBalanceByDate[date] ?? running
                        };
                    });
                },

    get isAllVisibleSelected() {
                    const visible = this.monthFilteredTransactions;
                    return visible.length > 0 && visible.every(t => this.selectedTxIds.includes(t.id));
                },

    isDaySelected(group) {
                    return group.items.length > 0 && group.items.every(t => this.selectedTxIds.includes(t.id));
                },

    toggleDaySelection(group) {
                    const ids = group.items.map(t => t.id);
                    const rest = this.selectedTxIds.filter(id => !ids.includes(id));
                    this.selectedTxIds = this.isDaySelected(group) ? rest : [...rest, ...ids];
                },

    cancelSelection() {
                    this.selectedTxIds = [];
                    this.selectionMode = false;
                    this.bulkDateModal.open = false;
                },

    get bulkDateTargets() {
                    return this.transactions.filter(t => this.selectedTxIds.includes(t.id) && !t.cardId);
                },

    get bulkDateSkipped() {
                    return this.transactions.filter(t => this.selectedTxIds.includes(t.id) && t.cardId).length;
                },

    openBulkDateModal() {
                    this.bulkDateModal = { open: true, date: this.formatLocalISO(new Date()), complete: false };
                },

    applyBulkDate() {
                    const { date, complete } = this.bulkDateModal;
                    const targets = this.bulkDateTargets;
                    if (!date || targets.length === 0) return;
                    targets.forEach(t => {
                        t.date = date;
                        if (complete) t.status = 'completed';
                    });
                    this.cancelSelection();
                    this.saveAll();
                },

    toggleSelectAllVisible() {
                    const visible = this.monthFilteredTransactions;
                    if (this.isAllVisibleSelected) {
                        this.selectedTxIds = [];
                    } else {
                        this.selectedTxIds = visible.map(t => t.id);
                    }
                },

    toggleTxSelection(id) {
                    if (this.selectedTxIds.includes(id)) {
                        this.selectedTxIds = this.selectedTxIds.filter(i => i !== id);
                    } else {
                        this.selectedTxIds.push(id);
                    }
                },

    bulkUpdateStatus(status) {
                    this.transactions.forEach(t => {
                        if (this.selectedTxIds.includes(t.id)) t.status = status;
                    });
                    this.cancelSelection();
                    this.saveAll();
                },

    promptBulkDelete() {
                    this.deleteModal = {
                        open: true,
                        title: 'Excluir Lançamentos',
                        message: `Deseja excluir os ${this.selectedTxIds.length} lançamentos selecionados?`,
                        hasSeries: false,
                        targetTx: null,
                        isBulk: true
                    };
                },

    get expenseBreakdown() {
                    const map = {};
                    let total = 0;
                    this.basePeriodTransactions.filter(t => t.type === 'expense').forEach(t => {
                        const amt = Number(t.amount) || 0;
                        total += amt;
                        map[t.category] = (map[t.category] || 0) + amt;
                    });
                    return Object.entries(map).map(([name, val]) => ({
                        name,
                        total: val,
                        percent: total > 0 ? Math.round((val / total) * 100) : 0,
                        color: this.getCategoryMeta(name).color
                    })).sort((a, b) => b.total - a.total);
                },

    get incomeBreakdown() {
                    const map = {};
                    let total = 0;
                    this.basePeriodTransactions.filter(t => t.type === 'income').forEach(t => {
                        const amt = Number(t.amount) || 0;
                        total += amt;
                        map[t.category] = (map[t.category] || 0) + amt;
                    });
                    return Object.entries(map).map(([name, val]) => ({
                        name,
                        total: val,
                        percent: total > 0 ? Math.round((val / total) * 100) : 0,
                        color: this.getCategoryMeta(name).color
                    })).sort((a, b) => b.total - a.total);
                },

    get dueAlerts() {
                    const todayStr = new Date().toISOString().slice(0, 10);
                    const in3 = new Date();
                    in3.setDate(in3.getDate() + 3);
                    const in3Str = in3.toISOString().slice(0, 10);

                    const overdue = [], today = [], upcoming = [];
                    this.transactions.filter(t => t.status !== 'completed' && t.type === 'expense').forEach(t => {
                        if (t.date < todayStr) overdue.push(t);
                        else if (t.date === todayStr) today.push(t);
                        else if (t.date <= in3Str) upcoming.push(t);
                    });
                    const sum = arr => arr.reduce((a, b) => a + (Number(b.amount) || 0), 0);
                    return {
                        overdue, overdueTotal: sum(overdue),
                        today, todayTotal: sum(today),
                        upcoming, upcomingTotal: sum(upcoming)
                    };
                },

    openDueModal(kind) {
                    const titles = { overdue: 'Lançamentos Atrasados', today: 'Vencendo Hoje', upcoming: 'Próximos 3 Dias' };
                    this.dueModal = { open: true, title: titles[kind], items: [...this.dueAlerts[kind]] };
                },

    openNewModal(type = 'expense') {
                    this.editingTx = null;
                    this.editScope = 'single';
                    this.showCalcPad = false;
                    const today = new Date().toISOString().slice(0, 10);
                    this.form = {
                        type,
                        amountExpr: '',
                        description: '',
                        date: today,
                        category: type === 'income' ? 'Salário' : 'Alimentação',
                        owner: this.selectedOwner !== 'Todos' ? this.selectedOwner : 'Casa',
                        paidBy: this.selectedOwner !== 'Todos' && this.selectedOwner !== 'Casa' ? this.selectedOwner : '',
                        status: 'completed',
                        isFixedExpense: false,
                        isCreditCard: false,
                        cardMode: 'installment',
                        cardId: this.cards[0]?.id || '',
                        installments: 1,
                        fromAccount: 'Carteira',
                        toAccount: this.savingsAccounts[0]?.id || '',
                        recurrence: 'none',
                        recurrenceEndMode: 'indefinite',
                        repeatCount: 12,
                        recurrenceEndDate: (() => {
                            const d = new Date();
                            d.setFullYear(d.getFullYear() + 1);
                            return d.toISOString().slice(0, 10);
                        })()
                    };
                    this.autoCategorizedNotice = '';
                    this.isModalOpen = true;
                    this.$nextTick(() => this.$refs.amountInput?.focus());
                },

    openEditModal(tx) {
                    this.editingTx = tx;
                    this.editScope = 'single';
                    this.showCalcPad = false;
                    this.form = {
                        type: tx.type,
                        amountExpr: String(tx.amount),
                        description: tx.description,
                        date: tx.date,
                        category: tx.category,
                        owner: tx.owner || 'Casa',
                        paidBy: tx.paidBy || '',
                        status: tx.status,
                        isFixedExpense: Boolean(tx.isFixedExpense),
                        isCreditCard: Boolean(tx.cardId),
                        cardMode: tx.isCardRecurring ? 'recurring' : 'installment',
                        cardId: tx.cardId || '',
                        installments: 1,
                        fromAccount: tx.fromAccount || 'Carteira',
                        toAccount: tx.toAccount || '',
                        recurrence: 'none',
                        repeatCount: 1
                    };
                    this.isModalOpen = true;
                },

    evaluateAmountExpr() {
                    const raw = String(this.form.amountExpr || '').replace(/,/g, '.').replace(/[^0-9+\-*/().]/g, '');
                    if (!raw) return 0;
                    try {
                        const val = Function('"use strict";return (' + raw + ')')();
                        if (isFinite(val)) {
                            const rounded = Math.round(val * 100) / 100;
                            this.form.amountExpr = String(rounded);
                            return rounded;
                        }
                    } catch (e) {}
                    return parseFloat(raw) || 0;
                },

    saveAsFavorite() {
                    if (!this.form.description.trim()) return;
                    this.quickFavorites.push({
                        id: 'fav_' + Date.now(),
                        type: this.form.type,
                        description: this.form.description.trim(),
                        category: this.form.category,
                        owner: this.form.owner,
                        cardId: this.form.isCreditCard ? this.form.cardId : ''
                    });
                    this.saveAll();
                },

    applyFavorite(fav) {
                    this.form.type = fav.type;
                    this.form.description = fav.description;
                    this.form.category = fav.category;
                    this.form.owner = fav.owner;
                    this.form.isCreditCard = Boolean(fav.cardId);
                    this.form.cardId = fav.cardId || '';
                    this.$nextTick(() => this.$refs.amountInput?.focus());
                },

    buildRecurrenceStepDate(y, m, d, recurrence, stepIndex) {
                    if (recurrence === 'monthly') {
                        const targetMonth = (m - 1) + stepIndex;
                        const targetYear = y + Math.floor(targetMonth / 12);
                        const normMonth = ((targetMonth % 12) + 12) % 12;
                        const maxDay = new Date(targetYear, normMonth + 1, 0).getDate();
                        return new Date(targetYear, normMonth, Math.min(d, maxDay));
                    }
                    const dt = new Date(y, m - 1, d);
                    if (recurrence === 'weekly') dt.setDate(dt.getDate() + stepIndex * 7);
                    else if (recurrence === 'daily') dt.setDate(dt.getDate() + stepIndex);
                    return dt;
                },

    formatLocalISO(dt) {
                    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                },

    computeRecurrenceDates(startDateStr, recurrence, endMode, repeatCount, endDateStr) {
                    if (!startDateStr) return [];
                    if (recurrence === 'none') return [startDateStr];
                    const [y, m, d] = startDateStr.split('-').map(Number);
                    const dates = [];

                    if (endMode === 'untilDate' && endDateStr && endDateStr >= startDateStr) {
                        const maxSafety = recurrence === 'daily' ? 730 : (recurrence === 'weekly' ? 260 : 120);
                        for (let i = 0; i < maxSafety; i++) {
                            const dt = this.buildRecurrenceStepDate(y, m, d, recurrence, i);
                            const iso = this.formatLocalISO(dt);
                            if (iso > endDateStr) break;
                            dates.push(iso);
                        }
                        return dates.length > 0 ? dates : [startDateStr];
                    }

                    if (endMode === 'indefinite') {
                        const horizonCount = recurrence === 'daily' ? 90 : (recurrence === 'weekly' ? 52 : 24);
                        for (let i = 0; i < horizonCount; i++) {
                            const dt = this.buildRecurrenceStepDate(y, m, d, recurrence, i);
                            dates.push(this.formatLocalISO(dt));
                        }
                        return dates;
                    }

                    const count = Math.max(2, Math.min(120, Number(repeatCount) || 2));
                    for (let i = 0; i < count; i++) {
                        const dt = this.buildRecurrenceStepDate(y, m, d, recurrence, i);
                        dates.push(this.formatLocalISO(dt));
                    }
                    return dates;
                },

    get recurrencePreviewSummary() {
                    if (this.form.recurrence === 'none' || this.form.recurrenceEndMode !== 'untilDate') return '';
                    const list = this.computeRecurrenceDates(
                        this.form.date,
                        this.form.recurrence,
                        'untilDate',
                        this.form.repeatCount,
                        this.form.recurrenceEndDate
                    );
                    return list.length > 0
                        ? `Serão gerados ${list.length} lançamento(s) até ${this.form.recurrenceEndDate.split('-').reverse().join('/')}.`
                        : 'Escolha uma data igual ou posterior ao início.';
                },

    ensureContinuousRecurrences(persist = true) {
                    const groups = {};
                    this.transactions.forEach(t => {
                        if (t.isContinuous && t.seriesId && t.date) {
                            if (!groups[t.seriesId]) groups[t.seriesId] = [];
                            groups[t.seriesId].push(t);
                        }
                    });
                    const seriesIds = Object.keys(groups);
                    if (seriesIds.length === 0) return;

                    const horizon = new Date();
                    horizon.setMonth(horizon.getMonth() + 24);
                    const horizonISO = this.formatLocalISO(horizon);
                    let addedAny = false;

                    seriesIds.forEach(sid => {
                        const list = groups[sid].sort((a, b) => a.date.localeCompare(b.date));
                        const last = list[list.length - 1];
                        const recType = last.recurrenceType || 'monthly';
                        if (recType !== 'monthly') return;

                        let [y, m, d] = last.date.split('-').map(Number);
                        let step = 1;
                        while (step <= 36) {
                            const nextDt = this.buildRecurrenceStepDate(y, m, d, 'monthly', step);
                            const nextISO = this.formatLocalISO(nextDt);
                            if (nextISO > horizonISO) break;
                            const newId = `tx_${sid}_${nextISO}`;
                            if (!list.some(item => item.date === nextISO) && !this.transactions.some(t => t.id === newId)) {
                                this.transactions.push({
                                    ...last,
                                    id: newId,
                                    date: nextISO,
                                    status: 'pending'
                                });
                                addedAny = true;
                            }
                            step++;
                        }
                    });

                    if (addedAny && persist) {
                        this.saveAll(true);
                    } else if (addedAny) {
                        this.saveAll(false);
                    }
                },

    saveTransaction() {
                    const amount = this.evaluateAmountExpr();
                    if (!amount || !this.form.description.trim() || !this.form.date) return;

                    if (this.editingTx) {
                        const targets = this.transactions.filter(t => {
                            if (this.editScope === 'single' || !this.editingTx.seriesId) return t.id === this.editingTx.id;
                            if (this.editScope === 'future') return t.seriesId === this.editingTx.seriesId && t.date >= this.editingTx.date;
                            return t.seriesId === this.editingTx.seriesId;
                        });
                        targets.forEach(t => {
                            t.type = this.form.type;
                            t.amount = amount;
                            t.category = this.form.category;
                            t.owner = this.form.owner;
                            t.paidBy = this.form.owner === 'Casa' ? (this.form.paidBy || '') : '';
                            t.status = this.form.status;
                            t.isFixedExpense = Boolean(this.form.isFixedExpense);
                            if (this.editScope === 'single') {
                                t.description = this.form.description.trim();
                                t.date = this.form.date;
                            }
                        });
                    } else if (this.form.type === 'expense' && this.form.isCreditCard && this.form.cardId) {
                        const card = this.cards.find(c => c.id === this.form.cardId);
                        const n = Math.max(1, Number(this.form.installments) || 1);
                        const isRecurring = this.form.cardMode === 'recurring';
                        const partVal = isRecurring ? amount : (Math.round((amount / n) * 100) / 100);
                        const seriesId = n > 1 ? 'ser_' + Date.now() : null;
                        const [y, m, d] = this.form.date.split('-').map(Number);
                        let startMonthOffset = (card && d > Number(card.closingDay)) ? 1 : 0;
                        const dueDay = String(card?.dueDay || 10).padStart(2, '0');

                        for (let i = 0; i < n; i++) {
                            const dt = new Date(y, m - 1 + startMonthOffset + i, 1);
                            const dueDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dueDay}`;
                            this.transactions.push({
                                id: 'tx_' + Date.now() + '_' + i,
                                seriesId,
                                type: 'expense',
                                amount: partVal,
                                description: n > 1 ? `${this.form.description.trim()} (${i + 1}/${n})` : this.form.description.trim(),
                                date: dueDate,
                                category: this.form.category,
                                owner: this.form.owner,
                                paidBy: this.form.owner === 'Casa' ? (this.form.paidBy || card?.owner || '') : '',
                                status: 'pending',
                                cardId: card.id,
                                isCardRecurring: isRecurring
                            });
                        }
                    } else {
                        const datesList = this.computeRecurrenceDates(
                            this.form.date,
                            this.form.recurrence,
                            this.form.recurrenceEndMode,
                            this.form.repeatCount,
                            this.form.recurrenceEndDate
                        );
                        const count = datesList.length;
                        const isContinuous = this.form.recurrence !== 'none' && this.form.recurrenceEndMode === 'indefinite';
                        const seriesId = count > 1 ? 'ser_' + Date.now() : null;

                        datesList.forEach((dateStr, i) => {
                            const descBase = this.form.description.trim();
                            const descFinal = (count > 1 && !isContinuous) ? `${descBase} (${i + 1}/${count})` : descBase;
                            this.transactions.push({
                                id: 'tx_' + Date.now() + '_' + i,
                                seriesId,
                                recurrenceType: this.form.recurrence !== 'none' ? this.form.recurrence : null,
                                isContinuous,
                                baseDescription: descBase,
                                type: this.form.type,
                                amount,
                                description: descFinal,
                                date: dateStr,
                                category: this.form.category,
                                owner: this.form.owner,
                                paidBy: this.form.owner === 'Casa' ? (this.form.paidBy || '') : '',
                                status: i === 0 ? this.form.status : 'pending',
                                isFixedExpense: Boolean(this.form.isFixedExpense),
                                fromAccount: this.form.fromAccount,
                                toAccount: this.form.toAccount
                            });
                        });
                    }

                    this.isModalOpen = false;
                    this.saveAll();
                },

    duplicateTx(tx) {
                    const today = new Date().toISOString().slice(0, 10);
                    this.transactions.push({
                        ...tx,
                        id: 'tx_' + Date.now(),
                        seriesId: null,
                        date: today
                    });
                    this.isModalOpen = false;
                    this.saveAll();
                },

    toggleStatus(tx) {
                    tx.status = tx.status === 'completed' ? 'pending' : 'completed';
                    this.saveAll();
                },

    promptDeleteTx(tx) {
                    this.deleteModal = {
                        open: true,
                        title: 'Excluir Lançamento',
                        message: `Deseja excluir "${tx.description}"?`,
                        hasSeries: Boolean(tx.seriesId),
                        targetTx: tx,
                        isBulk: false
                    };
                },

    executeDelete(scope) {
                    if (this.deleteModal.isBulk) {
                        this.transactions = this.transactions.filter(t => !this.selectedTxIds.includes(t.id));
                        this.cancelSelection();
                    } else if (this.deleteModal.targetTx) {
                        const target = this.deleteModal.targetTx;
                        this.transactions = this.transactions.filter(t => {
                            if (scope === 'single' || !target.seriesId) return t.id !== target.id;
                            if (scope === 'future') return !(t.seriesId === target.seriesId && t.date >= target.date);
                            return t.seriesId !== target.seriesId;
                        });
                    }
                    this.deleteModal.open = false;
                    this.saveAll();
                }
};
