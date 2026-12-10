// ============================================================================
// CONFIGURAÇÕES, CATÁLOGOS E CONSTANTES DO APLICATIVO
// ============================================================================
window.FinancasModules = window.FinancasModules || {};
window.FinancasModules['config'] = {
    appVersion: 'V3.55 - 09/12/2026 23:49',

    monthShortNames: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],

    banksCatalog: {
                    nubank: { name: 'Nubank', short: 'NU', color: '#820ad1' },
                    itau: { name: 'Itaú', short: 'IT', color: '#ec7000' },
                    inter: { name: 'Inter', short: 'IN', color: '#ff7a00' },
                    bradesco: { name: 'Bradesco', short: 'BR', color: '#cc092f' },
                    santander: { name: 'Santander', short: 'SA', color: '#ec0000' },
                    bb: { name: 'Banco do Brasil', short: 'BB', color: '#003da5' },
                    caixa: { name: 'Caixa', short: 'CX', color: '#005ca9' },
                    c6: { name: 'C6 Bank', short: 'C6', color: '#242424' },
                    xp: { name: 'XP', short: 'XP', color: '#111111' },
                    mercadopago: { name: 'Mercado Pago', short: 'MP', color: '#009ee3' },
                    picpay: { name: 'PicPay', short: 'PP', color: '#11c76f' },
                    outro: { name: 'Outro', short: 'OT', color: '#4b5563' }
                },

    iconOptions: [
                    'fa-house', 'fa-utensils', 'fa-cart-shopping', 'fa-gas-pump', 'fa-car', 'fa-graduation-cap',
                    'fa-heart-pulse', 'fa-bag-shopping', 'fa-tv', 'fa-gamepad', 'fa-money-bill-wave', 'fa-coins',
                    'fa-paw', 'fa-plane', 'fa-bolt', 'fa-wifi', 'fa-shirt', 'fa-dumbbell', 'fa-gift', 'fa-tag'
                ],

    defaultCategories: [
                    { name: 'Casa', color: '#38bdf8', icon: 'fa-house' },
                    { name: 'Alimentação', color: '#f97316', icon: 'fa-utensils' },
                    { name: 'Mercado', color: '#fb923c', icon: 'fa-cart-shopping' },
                    { name: 'Abastecimento', color: '#eab308', icon: 'fa-gas-pump' },
                    { name: 'Transporte', color: '#3b82f6', icon: 'fa-car' },
                    { name: 'Educação', color: '#a855f7', icon: 'fa-graduation-cap' },
                    { name: 'Saúde', color: '#ef4444', icon: 'fa-heart-pulse' },
                    { name: 'Compras', color: '#ec4899', icon: 'fa-bag-shopping' },
                    { name: 'Assinatura', color: '#8b5cf6', icon: 'fa-tv' },
                    { name: 'Lazer', color: '#14b8a6', icon: 'fa-gamepad' },
                    { name: 'Salário', color: '#10b981', icon: 'fa-money-bill-wave' },
                    { name: 'Renda extra', color: '#34d399', icon: 'fa-coins' },
                    { name: 'Outros', color: '#6b7280', icon: 'fa-tag' }
                ]
};
