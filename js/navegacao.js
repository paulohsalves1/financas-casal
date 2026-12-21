// ============================================================================
// NAVEGAÇÃO, PERÍODOS, FILTROS DE INTEGRANTE, ZOOM LOCAL E PRIVACIDADE
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['navegacao'] = {
    activeTab: 'dashboard',

    reportSubTab: 'categories',

    selectedOwner: 'Todos',

    selectedYear: new Date().getFullYear(),

    selectedMonth: new Date().getMonth(),

    isAnnualView: false,

    monthPickerOpen: false,

    mobileMoreOpen: false,

    showDashExpenseList: false,

    showDashIncomeList: false,

    // Configuração de Zoom Local e Modo Privacidade (somente neste aparelho)
                localZoom: parseInt(localStorage.getItem('financas_alves_local_zoom') || '100', 10),

    hideValues: localStorage.getItem('financas_alves_hide_values') === '1',

    // Ajuste de Escala Local (exclusivo do aparelho atual)
                setLocalZoom(val, persist = true) {
                    const clamped = Math.max(75, Math.min(115, Number(val) || 100));
                    this.localZoom = clamped;
                    document.documentElement.style.fontSize = clamped + '%';
                    if (persist) {
                        localStorage.setItem('financas_alves_local_zoom', String(clamped));
                    }
                },

    // Alternar Modo Privacidade (ocultar valores somente neste aparelho)
                toggleHideValues() {
                    this.hideValues = !this.hideValues;
                    localStorage.setItem('financas_alves_hide_values', this.hideValues ? '1' : '0');
                },

    get tabTitle() {
                    const map = {
                        dashboard: 'Visão Geral',
                        transactions: 'Transações',
                        cards: 'Cartões de Crédito',
                        accounts: 'Contas & Reservas',
                        planning: 'Planejamento & Metas',
                        reports: 'Relatórios & Previsões',
                        categories: 'Categorias',
                        settings: 'Configurações'
                    };
                    return map[this.activeTab] || 'Controle Financeiro';
                },

    get formattedSelectedMonth() {
                    if (this.isAnnualView) return `Ano ${this.selectedYear}`;
                    return `${this.monthShortNames[this.selectedMonth]} ${this.selectedYear}`;
                },

    prevMonth() {
                    if (this.isAnnualView) { this.selectedYear--; return; }
                    if (this.selectedMonth === 0) { this.selectedMonth = 11; this.selectedYear--; }
                    else { this.selectedMonth--; }
                },

    nextMonth() {
                    if (this.isAnnualView) { this.selectedYear++; return; }
                    if (this.selectedMonth === 11) { this.selectedMonth = 0; this.selectedYear++; }
                    else { this.selectedMonth++; }
                },

    goToToday() {
                    const now = new Date();
                    this.selectedYear = now.getFullYear();
                    this.selectedMonth = now.getMonth();
                    this.isAnnualView = false;
                },

    toggleAnnualView() {
                    this.isAnnualView = !this.isAnnualView;
                },

    monthHasData(y, m) {
                    const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
                    return this.transactions.some(t => t.date && t.date.startsWith(prefix));
                },

    switchTab(tab) {
                    this.activeTab = tab;
                    if (tab === 'transactions') {
                        this.filterType = 'all';
                        this.filterCategory = '';
                        this.filterCardId = '';
                        this.searchQuery = '';
                        this.selectedTxIds = [];
                        this.selectionMode = false;
                    }
                },

    navigateToFilteredTransactions(type) {
                    this.activeTab = 'transactions';
                    this.filterType = type;
                    this.filterCategory = '';
                    this.filterCardId = '';
                    this.searchQuery = '';
                },

    navigateToCategoryTransactions(type, categoryName) {
                    this.activeTab = 'transactions';
                    this.filterType = type;
                    this.filterCategory = categoryName;
                    this.filterCardId = '';
                    this.searchQuery = '';
                },

    navigateToCardTransactions(cardId) {
                    this.activeTab = 'transactions';
                    this.filterType = 'all';
                    this.filterCategory = '';
                    this.filterCardId = cardId;
                    this.searchQuery = '';
                }
};
