// ============================================================================
// CONTAS CORRENTES, RESERVAS, METAS E RENDIMENTOS
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['contas'] = {
    savingsAccounts: [],

    accountModalOpen: false,

    accountForm: { name: '', bank: 'nubank', owner: 'Casa', initialBalance: 0, goal: 0 },

    yieldModal: { open: false, mode: 'balance', account: null, currentBalance: 0, newBalance: 0, yieldAmount: 0 },

    get savingsAccountsWithBalance() {
                    return this.savingsAccounts.map(acc => {
                        let bal = Number(acc.initialBalance) || 0;
                        this.transactions.filter(t => t.type === 'transfer' && t.status === 'completed').forEach(t => {
                            const amt = Number(t.amount) || 0;
                            if (t.toAccount === acc.id) bal += amt;
                            if (t.fromAccount === acc.id) bal -= amt;
                        });
                        const yields = (acc.yieldHistory || []).reduce((a, b) => a + (Number(b.diff) || 0), 0);
                        return { ...acc, currentBalance: bal + yields };
                    });
                },

    openAccountModal() {
                    this.accountForm = { name: '', bank: 'nubank', owner: 'Casa', initialBalance: 0, goal: 0 };
                    this.accountModalOpen = true;
                },

    saveAccount() {
                    if (!this.accountForm.name) return;
                    this.savingsAccounts.push({ ...this.accountForm, id: 'acc_' + Date.now(), yieldHistory: [] });
                    this.accountModalOpen = false;
                    this.saveAll();
                },

    deleteAccount(id) {
                    this.savingsAccounts = this.savingsAccounts.filter(a => a.id !== id);
                    this.saveAll();
                },

    openQuickTransfer(acc, dir) {
                    this.openNewModal('transfer');
                    this.form.description = dir === 'deposit' ? `Guardar em ${acc.name}` : `Resgate de ${acc.name}`;
                    this.form.fromAccount = dir === 'deposit' ? 'Carteira' : acc.id;
                    this.form.toAccount = dir === 'deposit' ? acc.id : 'Carteira';
                },

    openYieldModal(acc) {
                    this.yieldModal = {
                        open: true,
                        mode: 'balance',
                        account: acc,
                        currentBalance: acc.currentBalance,
                        newBalance: acc.currentBalance,
                        yieldAmount: 0
                    };
                },

    applyYieldUpdate() {
                    const acc = this.savingsAccounts.find(a => a.id === this.yieldModal.account.id);
                    if (!acc) return;
                    const diff = this.yieldModal.mode === 'direct'
                        ? (Number(this.yieldModal.yieldAmount) || 0)
                        : (Number(this.yieldModal.newBalance) - Number(this.yieldModal.currentBalance));
                    if (!acc.yieldHistory) acc.yieldHistory = [];
                    acc.yieldHistory.unshift({ date: new Date().toISOString().slice(0, 10), diff: Math.round(diff * 100) / 100 });
                    this.yieldModal.open = false;
                    this.saveAll();
                }
};
