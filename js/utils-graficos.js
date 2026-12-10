// ============================================================================
// UTILITÁRIOS DE FORMATAÇÃO E RENDERIZAÇÃO DE GRÁFICOS (CHART.JS)
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['utils-graficos'] = {
    dashExpChart: null,

    dashIncChart: null,

    getBankInfo(key) {
                    return this.banksCatalog[key] || this.banksCatalog.outro;
                },

    getCardName(id) {
                    return this.cards.find(c => c.id === id)?.name || 'Cartão';
                },

    formatCurrencyRaw(val) {
                    const num = Number(val) || 0;
                    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                },

    formatCurrency(val) {
                    if (this.hideValues) return 'R$ •••••';
                    return this.formatCurrencyRaw(val);
                },

    formatDateHeader(dateStr) {
                    const [y, m, d] = dateStr.split('-').map(Number);
                    const dt = new Date(y, m - 1, d);
                    const days = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
                    const dayPart = `${days[dt.getDay()]}, ${String(d).padStart(2, '0')}`;
                    return this.isAnnualView ? `${dayPart}/${String(m).padStart(2, '0')}` : dayPart;
                },

    renderCharts() {
                    if (this.activeTab !== 'dashboard') return;
                    const expCanvas = document.getElementById('dashExpenseChart');
                    if (expCanvas) {
                        if (this.dashExpChart) this.dashExpChart.destroy();
                        if (this.expenseBreakdown.length > 0) {
                            this.dashExpChart = new Chart(expCanvas, {
                                type: 'doughnut',
                                data: {
                                    labels: this.expenseBreakdown.map(c => c.name),
                                    datasets: [{
                                        data: this.expenseBreakdown.map(c => c.total),
                                        backgroundColor: this.expenseBreakdown.map(c => c.color),
                                        borderWidth: 0
                                    }]
                                },
                                options: { cutout: '68%', animation: false, plugins: { legend: { display: false } } }
                            });
                        }
                    }

                    const incCanvas = document.getElementById('dashIncomeChart');
                    if (incCanvas) {
                        if (this.dashIncChart) this.dashIncChart.destroy();
                        if (this.incomeBreakdown.length > 0) {
                            this.dashIncChart = new Chart(incCanvas, {
                                type: 'doughnut',
                                data: {
                                    labels: this.incomeBreakdown.map(c => c.name),
                                    datasets: [{
                                        data: this.incomeBreakdown.map(c => c.total),
                                        backgroundColor: this.incomeBreakdown.map(c => c.color),
                                        borderWidth: 0
                                    }]
                                },
                                options: { cutout: '68%', animation: false, plugins: { legend: { display: false } } }
                            });
                        }
                    }
                }
};
