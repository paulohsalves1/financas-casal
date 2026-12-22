// ============================================================================
// ACERTO DE CONTAS DO CASAL, REGRAS AUTOMÁTICAS, CATEGORIAS E FECHAMENTO MENSAL
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['casal-regras'] = {
    customCategories: [],

    quickFavorites: [],

    coupleSplitMode: 'equal',

    customCategoryRules: [],

    newAutoRuleKeyword: '',

    newAutoRuleCategory: '',

    autoCategorizedNotice: '',

    monthlyClosingModal: { open: false, summaryText: '', copied: false },

    categoryModal: { open: false, originalName: '', name: '', color: '#8b5cf6', icon: 'fa-tag' },

    get allCategoriesDetailed() {
                    const map = {};
                    this.defaultCategories.forEach(c => map[c.name] = { ...c });
                    this.customCategories.forEach(c => map[c.name] = { ...c });
                    this.transactions.forEach(t => {
                        if (t.category && !map[t.category]) {
                            map[t.category] = { name: t.category, color: '#8b5cf6', icon: 'fa-tag' };
                        }
                    });
                    return Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
                },

    get allCategoryNames() {
                    return this.allCategoriesDetailed.map(c => c.name);
                },

    getCategoryMeta(name) {
                    // Consulta só as listas de categorias (pequenas): é chamada várias vezes por linha da tela
                    return this.customCategories.find(c => c.name === name)
                        || this.defaultCategories.find(c => c.name === name)
                        || { name, color: '#8b5cf6', icon: 'fa-tag' };
                },

    // ==================== ETAPA 4: ACERTO DE CONTAS DO CASAL (PAULO × ISABELA) ====================
                get coupleSettlement() {
                    const prefix = `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}`;
                    const monthTxs = this.transactions.filter(t => t.date && t.date.startsWith(prefix));

                    let pauloPaid = 0;
                    let isabelaPaid = 0;
                    let unattributedShared = 0;

                    monthTxs.filter(t => t.type === 'expense' && t.owner === 'Casa').forEach(t => {
                        const amt = Number(t.amount) || 0;
                        let payer = t.paidBy || '';
                        if (!payer && t.cardId) {
                            const card = this.cards.find(c => c.id === t.cardId);
                            if (card && (card.owner === 'Paulo' || card.owner === 'Isabela')) {
                                payer = card.owner;
                            }
                        }
                        if (payer === 'Paulo') pauloPaid += amt;
                        else if (payer === 'Isabela') isabelaPaid += amt;
                        else unattributedShared += amt;
                    });

                    // Soma metades neutras apenas se houver despesas atribuídas ou compartilhadas
                    const totalShared = pauloPaid + isabelaPaid + unattributedShared;
                    const hasData = totalShared > 0;

                    let pauloRatio = 0.5;
                    let isabelaRatio = 0.5;
                    if (this.coupleSplitMode === 'proportional') {
                        const pauloInc = monthTxs
                            .filter(t => t.type === 'income' && t.owner === 'Paulo')
                            .reduce((a, t) => a + (Number(t.amount) || 0), 0);
                        const isabelaInc = monthTxs
                            .filter(t => t.type === 'income' && t.owner === 'Isabela')
                            .reduce((a, t) => a + (Number(t.amount) || 0), 0);
                        const totalInc = pauloInc + isabelaInc;
                        if (totalInc > 0) {
                            pauloRatio = pauloInc / totalInc;
                            isabelaRatio = isabelaInc / totalInc;
                        }
                    }

                    const pauloEffectivePaid = pauloPaid + (unattributedShared * 0.5);
                    const isabelaEffectivePaid = isabelaPaid + (unattributedShared * 0.5);
                    const pauloExpected = totalShared * pauloRatio;
                    const isabelaExpected = totalShared * isabelaRatio;
                    const pauloDiff = Math.round((pauloEffectivePaid - pauloExpected) * 100) / 100;

                    let verdictText = 'Tudo quitado entre Paulo e Isabela!';
                    let transferAmount = 0;
                    let fromPerson = '';
                    let toPerson = '';

                    if (pauloDiff > 0.5) {
                        transferAmount = pauloDiff;
                        fromPerson = 'Isabela';
                        toPerson = 'Paulo';
                        verdictText = `Isabela transfere ${this.formatCurrency(transferAmount)} para Paulo`;
                    } else if (pauloDiff < -0.5) {
                        transferAmount = Math.abs(pauloDiff);
                        fromPerson = 'Paulo';
                        toPerson = 'Isabela';
                        verdictText = `Paulo transfere ${this.formatCurrency(transferAmount)} para Isabela`;
                    }

                    return {
                        hasData,
                        pauloPaid,
                        isabelaPaid,
                        unattributedShared,
                        totalShared,
                        pauloSharePct: Math.round(pauloRatio * 100),
                        isabelaSharePct: Math.round(isabelaRatio * 100),
                        pauloExpected,
                        isabelaExpected,
                        transferAmount,
                        fromPerson,
                        toPerson,
                        verdictText
                    };
                },

    registerCoupleSettlement() {
                    const s = this.coupleSettlement;
                    if (!s.hasData || s.transferAmount < 0.5) return;
                    const today = new Date().toISOString().slice(0, 10);
                    this.transactions.push({
                        id: 'tx_' + Date.now(),
                        type: 'transfer',
                        amount: Math.round(s.transferAmount * 100) / 100,
                        description: `Acerto Casa (${this.formattedSelectedMonth}): ${s.fromPerson} → ${s.toPerson}`,
                        date: today,
                        category: 'Casa',
                        owner: 'Casa',
                        paidBy: s.fromPerson,
                        status: 'completed',
                        fromAccount: 'Carteira',
                        toAccount: 'Carteira'
                    });
                    this.saveAll();
                },

    // ==================== ETAPA 5: REGRAS AUTOMÁTICAS & FECHAMENTO MENSAL ====================
                get allAutoCategoryRules() {
                    const builtIn = [
                        { keyword: 'posto / shell / ipiranga / gasolina', category: 'Abastecimento', isCustom: false },
                        { keyword: 'mercado / supermerc / assaí / carrefour', category: 'Mercado', isCustom: false },
                        { keyword: 'ifood / padaria / restaurante / pizza', category: 'Alimentação', isCustom: false },
                        { keyword: 'uber / 99app / estacionamento / pedágio', category: 'Transporte', isCustom: false },
                        { keyword: 'farmácia / drogaria / unimed / exame', category: 'Saúde', isCustom: false },
                        { keyword: 'netflix / spotify / prime / disney / icloud', category: 'Assinatura', isCustom: false },
                        { keyword: 'escola / faculdade / curso / livraria', category: 'Educação', isCustom: false },
                        { keyword: 'energia / água / internet / aluguel / condomínio', category: 'Casa', isCustom: false }
                    ];
                    const custom = (this.customCategoryRules || []).map(r => ({
                        keyword: r.keyword,
                        category: r.category,
                        isCustom: true
                    }));
                    return [...custom, ...builtIn];
                },

    addAutoCategoryRule() {
                    const kw = (this.newAutoRuleKeyword || '').trim();
                    const cat = (this.newAutoRuleCategory || '').trim();
                    if (!kw || !cat) return;
                    this.customCategoryRules = (this.customCategoryRules || []).filter(r => r.keyword.toLowerCase() !== kw.toLowerCase());
                    this.customCategoryRules.unshift({ keyword: kw, category: cat });
                    this.newAutoRuleKeyword = '';
                    this.newAutoRuleCategory = '';
                    this.saveAll();
                },

    removeAutoCategoryRule(keyword) {
                    this.customCategoryRules = (this.customCategoryRules || []).filter(r => r.keyword !== keyword);
                    this.saveAll();
                },

    onDescriptionInputAutoCategorize() {
                    if (this.editingTx) return;
                    const desc = (this.form.description || '').trim();
                    if (desc.length < 3) {
                        this.autoCategorizedNotice = '';
                        return;
                    }
                    const matched = this.matchCategoryByRules(desc);
                    if (matched && this.allCategoryNames.includes(matched)) {
                        this.form.category = matched;
                        this.autoCategorizedNotice = `Categoria "${matched}" selecionada automaticamente.`;
                    } else {
                        this.autoCategorizedNotice = '';
                    }
                },

    matchCategoryByRules(desc) {
                    const d = (desc || '').toLowerCase();
                    for (const rule of (this.customCategoryRules || [])) {
                        if (rule.keyword && d.includes(rule.keyword.toLowerCase())) {
                            return rule.category;
                        }
                    }
                    if (/posto|shell|ipiranga|combustivel|gasolina|etanol|abastec/.test(d)) return 'Abastecimento';
                    if (/supermerc|mercado|atacad|assai|assaí|carrefour|roldao|roldão|hortifruti/.test(d)) return 'Mercado';
                    if (/ifood|padaria|restaurante|lanchonete|pizza|burger|cafe|café|sorvete|bar |role|rolê/.test(d)) return 'Alimentação';
                    if (/uber|99app|estacionamento|pedagio|pedágio|sem parar/.test(d)) return 'Transporte';
                    if (/farmacia|farmácia|drogaria|droga|hospital|clinica|clínica|exame|medico|médico|dentista|unimed/.test(d)) return 'Saúde';
                    if (/netflix|spotify|amazon prime|disney|hbo|youtube|icloud|google|assinatura/.test(d)) return 'Assinatura';
                    if (/escola|faculdade|curso|livraria|papelaria|udemy/.test(d)) return 'Educação';
                    if (/energia|enel|cpfl|agua|água|sabesp|internet|vivo|claro|tim|aluguel|condominio|condomínio/.test(d)) return 'Casa';
                    return null;
                },

    openMonthlyClosingModal() {
                    const m = this.metrics;
                    const balance = m.totalReceitas - m.totalDespesas;
                    const fmt = (v) => this.formatCurrencyRaw(v);
                    const topCats = this.expenseBreakdown.slice(0, 4)
                        .map(c => `• ${c.name}: ${fmt(c.total)} (${c.percent}%)`)
                        .join('\n');

                    const metasLines = this.categoryBudgetsStatus.length > 0
                        ? '\n🎯 *Metas:*\n' + this.categoryBudgetsStatus
                            .map(b => `• ${b.category}: ${b.percent}% (${fmt(b.spent)} / ${fmt(b.limit)})`)
                            .join('\n')
                        : '';

                    const coupleLines = this.coupleSettlement.hasData
                        ? `\n⚖️ *Acerto Casal:* ${this.coupleSettlement.verdictText}`
                        : '';

                    const text = [
                        `📊 *Fechamento Financeiro — ${this.formattedSelectedMonth}*`,
                        `✅ Receitas: ${fmt(m.totalReceitas)}`,
                        `💸 Despesas: ${fmt(m.totalDespesas)}`,
                        `💰 Saldo do Mês: ${fmt(balance)}`,
                        topCats ? `\n📌 *Maiores Gastos:*\n${topCats}` : '',
                        metasLines,
                        coupleLines
                    ].filter(Boolean).join('\n');

                    this.monthlyClosingModal = { open: true, summaryText: text, copied: false };
                },

    copyMonthlyClosingText() {
                    if (navigator.clipboard && this.monthlyClosingModal.summaryText) {
                        navigator.clipboard.writeText(this.monthlyClosingModal.summaryText).catch(() => {});
                    }
                    this.monthlyClosingModal.copied = true;
                    setTimeout(() => { this.monthlyClosingModal.copied = false; }, 2500);
                },

    openCategoryModal(cat = null) {
                    if (cat) {
                        this.categoryModal = { open: true, originalName: cat.name, name: cat.name, color: cat.color, icon: cat.icon };
                    } else {
                        this.categoryModal = { open: true, originalName: '', name: '', color: '#8b5cf6', icon: 'fa-tag' };
                    }
                },

    saveCategory() {
                    const name = this.categoryModal.name.trim();
                    if (!name) return;
                    if (this.categoryModal.originalName && this.categoryModal.originalName !== name) {
                        this.transactions.forEach(t => {
                            if (t.category === this.categoryModal.originalName) t.category = name;
                        });
                    }
                    this.customCategories = this.customCategories.filter(c => c.name !== name && c.name !== this.categoryModal.originalName);
                    this.customCategories.push({ name, color: this.categoryModal.color, icon: this.categoryModal.icon });
                    this.categoryModal.open = false;
                    this.saveAll();
                }
};
