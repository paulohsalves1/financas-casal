// ============================================================================
// CARTÕES DE CRÉDITO, FATURAS, PAGAMENTO/REABERTURA E IMPORTAÇÃO
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['cartoes'] = {
    cards: [],

    cardModalOpen: false,

    cardForm: { id: '', name: '', bank: 'nubank', owner: 'Paulo', limit: 0, closingDay: 3, dueDay: 10 },

    payInvoiceModal: { open: false, card: null, amount: 0, count: 0, dueDate: '', paymentDate: '', moveItemsToPaymentDate: true },

    cardImportModal: { open: false, card: null, rawText: '', items: [] },

    get filteredCardsSummary() {
                    const prefix = this.isAnnualView
                        ? `${this.selectedYear}-`
                        : `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}`;
                    const startBound = this.isAnnualView ? `${this.selectedYear}-01-01` : `${prefix}-01`;
                    const endBound = this.isAnnualView ? `${this.selectedYear}-12-31` : `${prefix}-31`;
                    return this.cards.filter(c => this.selectedOwner === 'Todos' || c.owner === this.selectedOwner || c.owner === 'Casa').map(c => {
                        const periodItems = this.transactions.filter(t => t.cardId === c.id && t.date && t.date.startsWith(prefix));
                        const periodInvoice = periodItems.reduce((a, b) => a + (Number(b.amount) || 0), 0);
                        const unpaidItems = periodItems.filter(t => t.status !== 'completed');
                        const paidItems = periodItems.filter(t => t.status === 'completed');
                        const unpaidPeriodAmount = unpaidItems.reduce((a, b) => a + (Number(b.amount) || 0), 0);
                        const paidPeriodAmount = paidItems.reduce((a, b) => a + (Number(b.amount) || 0), 0);
                        // Parcelas travam limite futuro; recorrências de cartão comprometem apenas o período vigente
                        const futureCommitted = this.transactions.filter(t => {
                            if (t.cardId !== c.id || t.status === 'completed' || !t.date || t.date < startBound) return false;
                            if (t.isCardRecurring && t.date > endBound) return false;
                            return true;
                        }).reduce((a, b) => a + (Number(b.amount) || 0), 0);
                        const limit = Number(c.limit) || 0;
                        const projectedAvailable = Math.max(0, limit - futureCommitted);
                        const usagePercent = limit > 0 ? Math.round((futureCommitted / limit) * 100) : 0;
                        return {
                            ...c,
                            periodInvoice,
                            unpaidPeriodAmount,
                            paidPeriodAmount,
                            paidPeriodCount: paidItems.length,
                            periodCount: periodItems.length,
                            projectedAvailable,
                            usagePercent
                        };
                    });
                },

    openCardModal(card = null) {
                    if (card) {
                        this.cardForm = { ...card };
                    } else {
                        this.cardForm = { id: '', name: '', bank: 'nubank', owner: 'Paulo', limit: 0, closingDay: 3, dueDay: 10 };
                    }
                    this.cardModalOpen = true;
                },

    saveCard() {
                    if (!this.cardForm.name) return;
                    if (this.cardForm.id) {
                        const idx = this.cards.findIndex(c => c.id === this.cardForm.id);
                        if (idx >= 0) this.cards[idx] = { ...this.cardForm };
                    } else {
                        this.cards.push({ ...this.cardForm, id: 'card_' + Date.now() });
                    }
                    this.cardModalOpen = false;
                    this.saveAll();
                },

    deleteCard(id) {
                    this.cards = this.cards.filter(c => c.id !== id);
                    this.saveAll();
                },

    openPayInvoiceModal(card) {
                    const prefix = `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}`;
                    const unpaid = this.transactions.filter(t => t.cardId === card.id && t.status !== 'completed' && t.date && t.date.startsWith(prefix));
                    if (unpaid.length === 0) return;
                    const dueDay = String(card.dueDay || 10).padStart(2, '0');
                    const defaultDueDate = `${prefix}-${dueDay}`;
                    const today = new Date().toISOString().slice(0, 10);
                    const total = unpaid.reduce((a, b) => a + (Number(b.amount) || 0), 0);
                    this.payInvoiceModal = {
                        open: true,
                        card,
                        amount: total,
                        count: unpaid.length,
                        dueDate: defaultDueDate,
                        paymentDate: today,
                        moveItemsToPaymentDate: true
                    };
                },

    confirmPayCardInvoice() {
                    const card = this.payInvoiceModal.card;
                    if (!card) return;
                    const prefix = `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}`;
                    const payDate = this.payInvoiceModal.paymentDate || new Date().toISOString().slice(0, 10);
                    const moveDate = Boolean(this.payInvoiceModal.moveItemsToPaymentDate);

                    this.transactions.forEach(t => {
                        if (t.cardId === card.id && t.status !== 'completed' && t.date && t.date.startsWith(prefix)) {
                            t.status = 'completed';
                            if (moveDate && payDate && t.date !== payDate) {
                                if (!t.originalDueDate) t.originalDueDate = t.date;
                                t.date = payDate;
                            }
                        }
                    });
                    this.payInvoiceModal.open = false;
                    this.saveAll();
                },

    reopenCardInvoice(card) {
                    const prefix = `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}`;
                    const dueDay = String(card.dueDay || 10).padStart(2, '0');
                    const fallbackDueDate = `${prefix}-${dueDay}`;
                    let changed = false;

                    this.transactions.forEach(t => {
                        if (t.cardId === card.id && t.status === 'completed') {
                            const matchesCurrentPeriod = t.date && t.date.startsWith(prefix);
                            const matchesOriginalPeriod = t.originalDueDate && t.originalDueDate.startsWith(prefix);
                            if (matchesCurrentPeriod || matchesOriginalPeriod) {
                                t.status = 'pending';
                                if (t.originalDueDate) {
                                    t.date = t.originalDueDate;
                                    delete t.originalDueDate;
                                } else if (!matchesCurrentPeriod) {
                                    t.date = fallbackDueDate;
                                }
                                changed = true;
                            }
                        }
                    });
                    if (changed) this.saveAll();
                },

    openCardImportModal(card) {
                    this.cardImportModal = { open: true, card, rawText: '', items: [] };
                },

    guessCategoryFromDescription(desc) {
                    const customMatch = this.matchCategoryByRules(desc);
                    if (customMatch && this.allCategoryNames.includes(customMatch)) return customMatch;
                    const d = (desc || '').toLowerCase();
                    if (/supermerc|mercado|atacad|assai|carrefour|pao de acucar|padaria|acougue|hortifruti/.test(d)) return 'Alimentação';
                    if (/ifood|restaurante|lanchonete|pizza|burger|cafe|sorvete|bar |role|rolê/.test(d)) return 'Alimentação';
                    if (/uber|99app|posto|combustivel|gasolina|etanol|estacionamento|pedagio|sem parar/.test(d)) return 'Transporte';
                    if (/farmacia|drogaria|droga|hospital|clinica|exame|medico|dentista|unimed/.test(d)) return 'Saúde';
                    if (/netflix|spotify|amazon prime|disney|hbo|youtube|icloud|google|assinatura/.test(d)) return 'Assinatura';
                    if (/escola|faculdade|curso|livraria|papelaria|udemy/.test(d)) return 'Educação';
                    if (/energia|enel|cpfl|agua|sabesp|internet|vivo|claro|tim|aluguel|condominio/.test(d)) return 'Casa';
                    return 'Compras';
                },

    parseCardInvoiceText() {
                    const lines = this.cardImportModal.rawText
                        .split(/\r?\n/)
                        .map(l => l.replace(/[\u200B-\u200D\uFEFF]/g, '').trim())
                        .filter(Boolean);
                    const parsed = [];
                    const yr = this.selectedYear;
                    let pendingDate = null;
                    let pendingDesc = [];

                    const monthNames = { jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06', jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12' };

                    const extractDate = (txt) => {
                        const m1 = txt.match(/(\d{2})\/(\d{2})(?:\/(\d{4}))?/);
                        if (m1) return { iso: `${m1[3] || yr}-${m1[2]}-${m1[1]}`, raw: m1[0] };
                        const m2 = txt.match(/(\d{1,2})\s*(?:de\s*)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/i);
                        if (m2) {
                            const day = String(m2[1]).padStart(2, '0');
                            const mon = monthNames[m2[2].toLowerCase()];
                            return { iso: `${yr}-${mon}-${day}`, raw: m2[0] };
                        }
                        return null;
                    };

                    lines.forEach(line => {
                        if (/pagamento\s+(de\s+)?fatura|credito\s+em\s+fatura/i.test(line)) return;
                        const dFound = extractDate(line);
                        const valMatch = line.match(/(?:R\$\s*)?([\d.]+,\d{2})/);

                        if (dFound && valMatch) {
                            const amount = parseFloat(valMatch[1].replace(/\./g, '').replace(',', '.'));
                            if (amount > 0) {
                                let desc = line.replace(dFound.raw, '').replace(valMatch[0], '').replace(/[—–-]/g, ' ').replace(/\s+/g, ' ').trim();
                                if (!desc && pendingDesc.length) desc = pendingDesc.join(' ');
                                if (!desc) desc = 'Compra Cartão';
                                parsed.push({ selected: true, date: dFound.iso, description: desc, category: this.guessCategoryFromDescription(desc), amount });
                            }
                            pendingDate = null;
                            pendingDesc = [];
                        } else if (dFound && !valMatch) {
                            pendingDate = dFound.iso;
                            const rem = line.replace(dFound.raw, '').replace(/[—–-]/g, ' ').trim();
                            if (rem) pendingDesc.push(rem);
                        } else if (!dFound && valMatch) {
                            const amount = parseFloat(valMatch[1].replace(/\./g, '').replace(',', '.'));
                            const rem = line.replace(valMatch[0], '').replace(/[—–-]/g, ' ').trim();
                            if (rem) pendingDesc.push(rem);
                            if (amount > 0 && (pendingDate || pendingDesc.length > 0)) {
                                const desc = pendingDesc.join(' ').trim() || 'Compra Cartão';
                                const fallbackDate = pendingDate || `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}-01`;
                                parsed.push({ selected: true, date: fallbackDate, description: desc, category: this.guessCategoryFromDescription(desc), amount });
                            }
                            pendingDate = null;
                            pendingDesc = [];
                        } else {
                            if (pendingDate || line.length > 2) pendingDesc.push(line);
                        }
                    });
                    this.cardImportModal.items = parsed;
                },

    handleCardInvoiceFile(e) {
                    const file = e.target.files[0];
                    if (!file) return;
                    const ext = file.name.split('.').pop().toLowerCase();
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                        if (ext === 'ofx' || ext === 'txt') {
                            const text = String(evt.target.result || '');
                            if (ext === 'ofx') {
                                const trns = text.split(/<STMTTRN>/i).slice(1);
                                const parsed = [];
                                trns.forEach(block => {
                                    const dtM = block.match(/<DTPOSTED>(\d{4})(\d{2})(\d{2})/i);
                                    const amtM = block.match(/<TRNAMT>([-\d.]+)/i);
                                    const memoM = block.match(/<MEMO>([^<\r\n]+)/i);
                                    if (dtM && amtM) {
                                        const amt = Math.abs(parseFloat(amtM[1]));
                                        const desc = (memoM ? memoM[1] : 'Compra Cartão').trim();
                                        if (amt > 0 && !/pagamento/i.test(desc)) {
                                            parsed.push({
                                                selected: true,
                                                date: `${dtM[1]}-${dtM[2]}-${dtM[3]}`,
                                                description: desc,
                                                category: this.guessCategoryFromDescription(desc),
                                                amount: amt
                                            });
                                        }
                                    }
                                });
                                this.cardImportModal.items = parsed;
                            } else {
                                this.cardImportModal.rawText = text;
                                this.parseCardInvoiceText();
                            }
                        } else if (typeof XLSX !== 'undefined') {
                            const wb = XLSX.read(evt.target.result, { type: 'binary' });
                            const ws = wb.Sheets[wb.SheetNames[0]];
                            const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
                            const parsed = [];
                            rows.forEach(r => {
                                const keys = Object.keys(r);
                                const dateKey = keys.find(k => /data|date/i.test(k));
                                const descKey = keys.find(k => /descr|title|estabelecimento|historico|lançamento/i.test(k));
                                const valKey = keys.find(k => /valor|amount|quantia/i.test(k));
                                if (!valKey) return;
                                let rawVal = r[valKey];
                                let amount = typeof rawVal === 'number'
                                    ? rawVal
                                    : parseFloat(String(rawVal).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
                                if (!amount || amount <= 0) return;
                                const desc = String(r[descKey] || 'Compra Cartão').trim();
                                if (/pagamento\s+(de\s+)?fatura/i.test(desc)) return;
                                let isoDate = `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}-01`;
                                const rawDate = String(r[dateKey] || '').trim();
                                const dm = rawDate.match(/(\d{2})\/(\d{2})\/(\d{4})/);
                                if (dm) isoDate = `${dm[3]}-${dm[2]}-${dm[1]}`;
                                else if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) isoDate = rawDate.slice(0, 10);
                                parsed.push({
                                    selected: true,
                                    date: isoDate,
                                    description: desc,
                                    category: this.guessCategoryFromDescription(desc),
                                    amount: Math.round(amount * 100) / 100
                                });
                            });
                            this.cardImportModal.items = parsed;
                        }
                    };
                    if (ext === 'ofx' || ext === 'txt') reader.readAsText(file);
                    else reader.readAsBinaryString(file);
                },

    confirmCardInvoiceImport() {
                    const card = this.cardImportModal.card;
                    const dueDay = String(card.dueDay || 10).padStart(2, '0');
                    const dueDate = `${this.selectedYear}-${String(this.selectedMonth + 1).padStart(2, '0')}-${dueDay}`;
                    this.cardImportModal.items.filter(i => i.selected).forEach((it, idx) => {
                        this.transactions.push({
                            id: 'tx_' + Date.now() + '_' + idx,
                            type: 'expense',
                            amount: Number(it.amount) || 0,
                            description: it.description,
                            date: dueDate,
                            category: it.category || 'Compras',
                            owner: card.owner || 'Casa',
                            status: 'pending',
                            cardId: card.id
                        });
                    });
                    this.cardImportModal.open = false;
                    this.saveAll();
                }
};
