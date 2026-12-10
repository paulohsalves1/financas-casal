// ============================================================================
// PONTO DE ENTRADA PRINCIPAL (ALPINE.JS - financeApp)
// ============================================================================
function financeApp() {
    const M = window.FinancasModules || {};
    const app = {
        initApp() {
                    this.setLocalZoom(this.localZoom, false);
                    this.loadLocalData();
                    this.ensureContinuousRecurrences(false);
                    this.initOfflineSyncQueue();
                    this.initCloudSync();
                   window.addEventListener('widget-open-new', () => {
    this.openNewModal();
});
                    this.initForegroundPushListener();
                    this.syncNativeLocalReminders(false);
                    this.$watch('activeTab', () => this.$nextTick(() => this.renderCharts()));
                    this.$watch('selectedMonth', () => this.$nextTick(() => this.renderCharts()));
                    this.$watch('selectedYear', () => this.$nextTick(() => this.renderCharts()));
                    this.$watch('isAnnualView', () => this.$nextTick(() => this.renderCharts()));
                    this.$watch('selectedOwner', () => this.$nextTick(() => this.renderCharts()));
                    this.syncNativeLocalReminders(false);
                    this.$nextTick(() => this.renderCharts());
                }
    };

    // Preserva getters ao combinar os módulos no objeto principal do Alpine.js
    const moduleOrder = [
        'config',
        'push',
        'sync',
        'navegacao',
        'transacoes',
        'cartoes',
        'contas',
        'planejamento-previsoes',
        'casal-regras',
        'importacao-backup',
        'utils-graficos'
    ];

    moduleOrder.forEach((modKey) => {
        const mod = M[modKey];
        if (!mod) return;
        Object.defineProperties(app, Object.getOwnPropertyDescriptors(mod));
    });

    return app;
}
