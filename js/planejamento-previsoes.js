// ============================================================================
// ORÇAMENTO MENSAL, VELOCIDADE DE CONSUMO (BURN RATE) E SIMULADOR 6 MESES
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['planejamento-previsoes'] = {
    globalBudgetLimit: 0,

    globalBudgetInput: 0,

    categoryBudgets: {},

    simScenario: { mode: 'expense', label: '', amount: 0, installments: 1, startOffset: 0 },

    newBudgetCat: '',

    newBudgetLimit: '',

    get globalBudgetPercent() {
                    if (!this.globalBudgetLimit || this.globalBudgetLimit <= 0) return 0;
                    return Math.round((this.metrics.totalDespesas / this.globalBudgetLimit) * 100);
                },

    // ==================== ETAPA 1: SALDO REALMENTE LIVRE (COMPROMETIMENTO DE RENDA) ====================
                get incomeCommitment() {
                    const income = this.metrics.totalReceitas;
                    let committed = 0;
                    this.basePeriodTransactions.filter(t => t.type === 'expense').forEach(t => {
                        const amt = Number(t.amount) || 0;
                        const isCard = Boolean(t.cardId);
                        const isSeries = Boolean(t.seriesId) || /\(\d+\/\d+\)/.test(t.description || '');
                        const isFixed = Boolean(t.isFixedExpense) || ['Casa', 'Educação', 'Saúde'].includes(t.category);
                        if (isCard || isSeries || isFixed) {
                            committed += amt;
                        }
                    });

                    const freeBalance = income - committed;
                    const committedPercent = income > 0 ? Math.round((committed / income) * 100) : (committed > 0 ? 100 : 0);

                    const now = new Date();
                    const isCurrentMonth = (this.selectedYear === now.getFullYear() && this.selectedMonth === now.getMonth());
                    const daysInMonth = new Date(this.selectedYear, this.selectedMonth + 1, 0).getDate();
                    const remainingDays = isCurrentMonth ? Math.max(1, daysInMonth - now.getDate() + 1) : daysInMonth;
                    const remainingDaily = freeBalance > 0 ? (freeBalance / remainingDays) : 0;

                    let level = 'ok';
                    let advice = 'Saúde financeira equilibrada: há boa margem livre para gastos variáveis e reservas.';
                    if (income <= 0 && committed > 0) {
                        level = 'danger';
                        advice = 'Atenção: há despesas fixas/parcelas lançadas neste mês, mas nenhuma receita prevista cadastrada.';
                    } else if (committedPercent > 80) {
                        level = 'danger';
                        advice = `Alerta vermelho: ${committedPercent}% da renda já está engessada antes dos gastos variáveis. Evite novos parcelamentos.`;
                    } else if (committedPercent > 60) {
                        level = 'warn';
                        advice = `Atenção: ${committedPercent}% da renda comprometida. Controle mercado, combustível e lazer com cuidado.`;
                    }

                    return {
                        committedAmount: committed,
                        freeBalance,
                        committedPercent,
                        remainingDaily,
                        level,
                        advice
                    };
                },

    // ==================== ETAPA 2: VELOCIDADE DE CONSUMO (BURN RATE) ====================
                get monthProgressInfo() {
                    const now = new Date();
                    const daysInMonth = new Date(this.selectedYear, this.selectedMonth + 1, 0).getDate();
                    let refDay = daysInMonth;
                    if (this.selectedYear === now.getFullYear() && this.selectedMonth === now.getMonth()) {
                        refDay = now.getDate();
                    } else if (
                        this.selectedYear > now.getFullYear() ||
                        (this.selectedYear === now.getFullYear() && this.selectedMonth > now.getMonth())
                    ) {
                        refDay = 1;
                    }
                    const monthPercent = Math.max(1, Math.round((refDay / daysInMonth) * 100));
                    const remainingDays = Math.max(1, daysInMonth - refDay + 1);
                    return { refDay, daysInMonth, monthPercent, remainingDays };
                },

    get burnRateCategories() {
                    const prog = this.monthProgressInfo;
                    return this.categoryBudgetsStatus.map(b => {
                        const spentPercent = b.percent;
                        const remaining = b.limit - b.spent;
                        const dailyAllowance = remaining > 0 ? (remaining / prog.remainingDays) : 0;
                        let status = 'ok';
                        if (spentPercent > 100) status = 'over';
                        else if (spentPercent > prog.monthPercent + 12) status = 'fast';
                        else if (spentPercent > prog.monthPercent) status = 'watch';
                        return {
                            ...b,
                            spentPercent,
                            remaining,
                            dailyAllowance,
                            status
                        };
                    }).sort((a, b) => (b.spentPercent - prog.monthPercent) - (a.spentPercent - prog.monthPercent));
                },

    parseAmountPreview(rawInput) {
                    const raw = String(rawInput || '').replace(/,/g, '.').replace(/[^0-9+\-*/().]/g, '');
                    if (!raw) return 0;
                    try {
                        const val = Function('"use strict";return (' + raw + ')')();
                        if (isFinite(val) && val > 0) return Math.round(val * 100) / 100;
                    } catch (e) {}
                    const f = parseFloat(raw);
                    return isFinite(f) && f > 0 ? f : 0;
                },

    get liveLaunchBurnAlert() {
                    if (this.form.type !== 'expense' || !this.form.category) return null;
                    const limit = Number(this.categoryBudgets[this.form.category] || 0);
                    if (!limit || limit <= 0) return null;

                    const inputVal = this.parseAmountPreview(this.form.amountExpr);
                    if (inputVal <= 0) return null;

                    const installments = (this.form.isCreditCard && Number(this.form.installments) > 1)
                        ? Number(this.form.installments)
                        : 1;
                    const monthlyImpact = Math.round((inputVal / installments) * 100) / 100;

                    const dateStr = this.form.date || new Date().toISOString().slice(0, 10);
                    const [ty, tm, td] = dateStr.split('-').map(Number);
                    let targetYear = ty;
                    let targetMonthIdx = tm - 1;

                    if (this.form.isCreditCard && this.form.cardId) {
                        const card = this.cards.find(c => c.id === this.form.cardId);
                        if (card && td > Number(card.closingDay)) {
                            const nextDt = new Date(ty, tm, 1);
                            targetYear = nextDt.getFullYear();
                            targetMonthIdx = nextDt.getMonth();
                        }
                    }

                    const prefix = `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}`;
                    let currentSpent = this.transactions
                        .filter(t => t.type === 'expense' && t.category === this.form.category && t.date && t.date.startsWith(prefix))
                        .filter(t => !this.editingTx || t.id !== this.editingTx.id)
                        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

                    const projectedSpent = currentSpent + monthlyImpact;
                    const projectedPercent = Math.round((projectedSpent / limit) * 100);
                    const remainingAfter = limit - projectedSpent;

                    const now = new Date();
                    const daysInMonth = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
                    let refDay = daysInMonth;
                    if (targetYear === now.getFullYear() && targetMonthIdx === now.getMonth()) {
                        refDay = now.getDate();
                    } else if (targetYear > now.getFullYear() || (targetYear === now.getFullYear() && targetMonthIdx > now.getMonth())) {
                        refDay = 1;
                    }
                    const expectedPercent = Math.max(1, Math.round((refDay / daysInMonth) * 100));
                    const remainingDays = Math.max(1, daysInMonth - refDay + 1);
                    const dailyAfter = remainingAfter > 0 ? (remainingAfter / remainingDays) : 0;

                    let level = 'ok';
                    let headline = `Dentro do ritmo: ${this.form.category} irá para ${projectedPercent}% da meta (dia ${refDay}/${daysInMonth}).`;
                    if (projectedPercent > 100) {
                        level = 'danger';
                        headline = `Estouro de meta: ${this.form.category} chegará a ${projectedPercent}% (${this.formatCurrency(Math.abs(remainingAfter))} acima do teto)!`;
                    } else if (projectedPercent > expectedPercent + 12) {
                        level = 'danger';
                        headline = `Ritmo muito acelerado: ${this.form.category} vai para ${projectedPercent}% já no dia ${refDay} (ideal ≤ ${expectedPercent}%).`;
                    } else if (projectedPercent > expectedPercent) {
                        level = 'warn';
                        headline = `Atenção ao ritmo: ${this.form.category} vai para ${projectedPercent}% no dia ${refDay} (ideal ≤ ${expectedPercent}%).`;
                    }

                    const parcelNote = installments > 1 ? ` (parcela de ${this.formatCurrency(monthlyImpact)}/mês)` : '';
                    const detail = remainingAfter > 0
                        ? `Total acumulado: ${this.formatCurrency(projectedSpent)} de ${this.formatCurrency(limit)}${parcelNote}. Sobrarão ${this.formatCurrency(remainingAfter)} (${this.formatCurrency(dailyAfter)}/dia nos próximos ${remainingDays} dias).`
                        : `Total acumulado: ${this.formatCurrency(projectedSpent)} de ${this.formatCurrency(limit)}${parcelNote}. Orçamento da categoria esgotado neste mês.`;

                    return { level, headline, detail };
                },

    saveGlobalBudget() {
                    this.globalBudgetLimit = Number(this.globalBudgetInput) || 0;
                    this.saveAll();
                },

    saveCategoryBudget() {
                    if (!this.newBudgetCat || !this.newBudgetLimit) return;
                    this.categoryBudgets[this.newBudgetCat] = Number(this.newBudgetLimit);
                    this.newBudgetCat = '';
                    this.newBudgetLimit = '';
                    this.saveAll();
                },

    removeCategoryBudget(cat) {
                    delete this.categoryBudgets[cat];
                    this.saveAll();
                },

    get categoryBudgetsStatus() {
                    return Object.entries(this.categoryBudgets).map(([category, limit]) => {
                        const spent = this.basePeriodTransactions
                            .filter(t => t.type === 'expense' && t.category === category)
                            .reduce((a, b) => a + (Number(b.amount) || 0), 0);
                        return { category, limit, spent, percent: limit > 0 ? Math.round((spent / limit) * 100) : 0 };
                    });
                },

    resetSimulator() {
                    this.simScenario = { mode: 'expense', label: '', amount: 0, installments: 1, startOffset: 0 };
                },

    get sixMonthForecast() {
                    const baseYear = this.selectedYear;
                    const baseMonth = this.selectedMonth;
                    const startCutoff = `${baseYear}-${String(baseMonth + 1).padStart(2, '0')}-01`;

                    let runningBase = 0;
                    this.transactions.forEach(t => {
                        if (!t.date || t.date >= startCutoff) return;
                        if (this.selectedOwner !== 'Todos' && t.owner !== this.selectedOwner && t.owner !== 'Casa') return;
                        const amt = Number(t.amount) || 0;
                        if (t.type === 'income') runningBase += amt;
                        else if (t.type === 'expense') runningBase -= amt;
                        else if (t.type === 'transfer') {
                            if (t.fromAccount === 'Carteira') runningBase -= amt;
                            else if (t.toAccount === 'Carteira') runningBase += amt;
                        }
                    });

                    // Média de receitas cadastradas para projetar meses futuros sem lançamento manual ainda
                    const currentMonthPrefix = `${baseYear}-${String(baseMonth + 1).padStart(2, '0')}`;
                    const currentIncome = this.transactions
                        .filter(t => t.type === 'income' && t.date && t.date.startsWith(currentMonthPrefix))
                        .filter(t => this.selectedOwner === 'Todos' || t.owner === this.selectedOwner || t.owner === 'Casa')
                        .reduce((a, t) => a + (Number(t.amount) || 0), 0);

                    const simAmt = Math.max(0, Number(this.simScenario.amount) || 0);
                    const simParcels = this.simScenario.mode === 'expense'
                        ? Math.max(1, Math.min(24, Number(this.simScenario.installments) || 1))
                        : 6;
                    const simMonthly = this.simScenario.mode === 'expense'
                        ? (simParcels > 0 ? Math.round((simAmt / simParcels) * 100) / 100 : 0)
                        : simAmt;
                    const startOff = Math.max(0, Math.min(5, Number(this.simScenario.startOffset) || 0));

                    let runningSim = runningBase;
                    const months = [];

                    for (let offset = 0; offset < 6; offset++) {
                        const dt = new Date(baseYear, baseMonth + offset, 1);
                        const y = dt.getFullYear();
                        const mIdx = dt.getMonth();
                        const prefix = `${y}-${String(mIdx + 1).padStart(2, '0')}`;

                        let inc = 0, exp = 0, trans = 0;
                        this.transactions.forEach(t => {
                            if (!t.date || !t.date.startsWith(prefix)) return;
                            if (this.selectedOwner !== 'Todos' && t.owner !== this.selectedOwner && t.owner !== 'Casa') return;
                            const amt = Number(t.amount) || 0;
                            if (t.type === 'income') inc += amt;
                            else if (t.type === 'expense') exp += amt;
                            else if (t.type === 'transfer') {
                                if (t.fromAccount === 'Carteira') trans -= amt;
                                else if (t.toAccount === 'Carteira') trans += amt;
                            }
                        });

                        // Se mês futuro ainda não tem receita lançada, usa a receita base do mês atual como referência
                        const projectedIncome = (offset > 0 && inc === 0) ? currentIncome : inc;

                        let simDelta = 0;
                        if (simAmt > 0 && offset >= startOff && offset < startOff + simParcels) {
                            simDelta = this.simScenario.mode === 'expense' ? -simMonthly : simMonthly;
                        }

                        runningBase += (projectedIncome - exp + trans);
                        runningSim += (projectedIncome - exp + trans + simDelta);

                        months.push({
                            offset,
                            year: y,
                            monthIdx: mIdx,
                            label: `${this.monthShortNames[mIdx]}/${y}`,
                            income: projectedIncome,
                            expense: exp,
                            baseBalance: runningBase,
                            simDelta,
                            simBalance: runningSim
                        });
                    }

                    const endBaseBalance = months[months.length - 1]?.baseBalance || 0;
                    const endSimBalance = months[months.length - 1]?.simBalance || 0;
                    const parcelReliefTotal = Math.max(0, (months[0]?.expense || 0) - (months[months.length - 1]?.expense || 0));
                    const totalCardFuture = this.transactions
                        .filter(t => t.cardId && t.type === 'expense' && t.date >= startCutoff)
                        .filter(t => this.selectedOwner === 'Todos' || t.owner === this.selectedOwner || t.owner === 'Casa')
                        .reduce((a, t) => a + (Number(t.amount) || 0), 0);
                    const lowestMonth = months.reduce((min, cur) => cur.simBalance < min.simBalance ? cur : min, months[0]);

                    let simVerdict = { level: 'ok', title: '', detail: '' };
                    if (simAmt > 0) {
                        const negativeMonths = months.filter(m => m.simBalance < 0);
                        const nameTxt = this.simScenario.label.trim() ? `"${this.simScenario.label.trim()}"` : 'esta simulação';
                        if (this.simScenario.mode === 'expense') {
                            if (negativeMonths.length > 0) {
                                simVerdict = {
                                    level: 'danger',
                                    title: `Cuidado: ${nameTxt} deixa o caixa negativo em ${negativeMonths.length} mês(es)!`,
                                    detail: `Impacto de ${this.formatCurrency(simMonthly)}/mês (${simParcels}x). O pior momento será em ${lowestMonth.label} (${this.formatCurrency(lowestMonth.simBalance)}). Considere aumentar o parcelamento ou aguardar o alívio de parcelas.`
                                };
                            } else if (lowestMonth.simBalance < 500) {
                                simVerdict = {
                                    level: 'warn',
                                    title: `Atenção: ${nameTxt} cabe no orçamento, mas deixa margem apertada.`,
                                    detail: `Impacto de ${this.formatCurrency(simMonthly)}/mês (${simParcels}x). O menor saldo projetado será ${this.formatCurrency(lowestMonth.simBalance)} em ${lowestMonth.label}.`
                                };
                            } else {
                                simVerdict = {
                                    level: 'ok',
                                    title: `Aprovado: ${nameTxt} cabe com folga nos próximos 6 meses!`,
                                    detail: `Parcela de ${this.formatCurrency(simMonthly)}/mês (${simParcels}x). Mesmo no mês mais apertado (${lowestMonth.label}), seu saldo projetado fica em ${this.formatCurrency(lowestMonth.simBalance)}.`
                                };
                            }
                        } else {
                            simVerdict = {
                                level: 'ok',
                                title: `Ganho acumulado de +${this.formatCurrency(endSimBalance - endBaseBalance)} em 6 meses!`,
                                detail: `Com +${this.formatCurrency(simMonthly)}/mês a partir de ${months[startOff].label}, seu saldo final salta de ${this.formatCurrency(endBaseBalance)} para ${this.formatCurrency(endSimBalance)}.`
                            };
                        }
                    }

                    return {
                        months,
                        endBaseBalance,
                        endSimBalance,
                        simDiffTotal: endSimBalance - endBaseBalance,
                        parcelReliefTotal,
                        totalCardFuture,
                        lowestMonth,
                        simVerdict
                    };
                },

    get annualSummaryRows() {
                    return this.monthShortNames.map((label, idx) => {
                        const prefix = `${this.selectedYear}-${String(idx + 1).padStart(2, '0')}`;
                        let income = 0, expense = 0;
                        this.transactions.filter(t => t.date && t.date.startsWith(prefix)).forEach(t => {
                            if (t.type === 'income') income += Number(t.amount) || 0;
                            if (t.type === 'expense') expense += Number(t.amount) || 0;
                        });
                        return { monthIdx: idx, label: `${label}/${this.selectedYear}`, income, expense, balance: income - expense };
                    });
                }
};
