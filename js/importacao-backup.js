// ============================================================================
// IMPORTAÇÃO DE PLANILHAS (MOBILLS) E BACKUP/RESTAURAÇÃO JSON
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['importacao-backup'] = {
    mobillsImportModalOpen: false,

    importReplaceAll: false,

    mobillsParsedItems: [],

    handleMobillsFile(e) {
                    const file = e.target.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                        const wb = XLSX.read(evt.target.result, { type: 'binary' });
                        const items = [];
                        wb.SheetNames.forEach(sheetName => {
                            const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName]);
                            rows.forEach((r, idx) => {
                                const rawDate = String(r['Data'] || r['date'] || '');
                                const dm = rawDate.match(/(\d{2})\/(\d{2})\/(\d{4})/);
                                if (!dm) return;
                                const rawVal = String(r['Valor'] || '0').replace('R$', '').replace(/\./g, '').replace(',', '.').trim();
                                const numVal = parseFloat(rawVal);
                                if (!numVal) return;
                                items.push({
                                    id: 'imp_' + Date.now() + '_' + items.length,
                                    type: numVal < 0 ? 'expense' : 'income',
                                    amount: Math.abs(numVal),
                                    description: String(r['Descrição'] || r['Descricao'] || 'Lançamento'),
                                    date: `${dm[3]}-${dm[2]}-${dm[1]}`,
                                    category: String(r['Categoria'] || 'Outros'),
                                    owner: 'Casa',
                                    status: String(r['Situação'] || '').toLowerCase().includes('pend') ? 'pending' : 'completed'
                                });
                            });
                        });
                        this.mobillsParsedItems = items;
                    };
                    reader.readAsBinaryString(file);
                },

    confirmMobillsImport() {
                    if (this.importReplaceAll) {
                        this.transactions = [...this.mobillsParsedItems];
                    } else {
                        this.transactions.push(...this.mobillsParsedItems);
                    }
                    this.mobillsParsedItems = [];
                    this.mobillsImportModalOpen = false;
                    this.saveAll();
                },

    exportBackupJSON() {
                    const dataStr = JSON.stringify({
                        transactions: this.transactions,
                        cards: this.cards,
                        savingsAccounts: this.savingsAccounts,
                        customCategories: this.customCategories,
                        globalBudgetLimit: this.globalBudgetLimit,
                        categoryBudgets: this.categoryBudgets,
                        quickFavorites: this.quickFavorites,
                        customCategoryRules: this.customCategoryRules,
                        coupleSplitMode: this.coupleSplitMode
                    }, null, 2);
                    const blob = new Blob([dataStr], { type: 'application/json' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `backup-financas-alves-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                },

    restoreBackupJSON(e) {
                    const file = e.target.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                        try {
                            const data = JSON.parse(evt.target.result);
                            if (Array.isArray(data.transactions)) this.transactions = data.transactions;
                            if (Array.isArray(data.cards)) this.cards = data.cards;
                            if (Array.isArray(data.savingsAccounts)) this.savingsAccounts = data.savingsAccounts;
                            if (Array.isArray(data.customCategories)) this.customCategories = data.customCategories;
                            if (data.globalBudgetLimit !== undefined) {
                                this.globalBudgetLimit = Number(data.globalBudgetLimit) || 0;
                                this.globalBudgetInput = this.globalBudgetLimit;
                            }
                            // Backups antigos não têm estes três: nesse caso, mantém o que já está no app
                            if (Array.isArray(data.quickFavorites)) this.quickFavorites = data.quickFavorites;
                            if (Array.isArray(data.customCategoryRules)) this.customCategoryRules = data.customCategoryRules;
                            if (data.coupleSplitMode) this.coupleSplitMode = data.coupleSplitMode;
                            if (data.categoryBudgets) this.categoryBudgets = data.categoryBudgets;
                            this.saveAll();
                        } catch (err) {}
                    };
                    reader.readAsText(file);
                }
};
