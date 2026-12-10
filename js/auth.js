// ============================================================================
// AUTENTICAÇÃO FIREBASE & CONFIGURAÇÃO INICIAL
// ============================================================================

const APP_FIREBASE_CONFIG = {
            apiKey: "AIzaSyBODcAfLJ1gOw35KgYNPw8TTwP9XO2rbCI",
            authDomain: "financas-paulo-isabela.firebaseapp.com",
            databaseURL: "https://financas-paulo-isabela-default-rtdb.firebaseio.com",
            projectId: "financas-paulo-isabela",
            storageBucket: "financas-paulo-isabela.firebasestorage.app",
            messagingSenderId: "851470825434",
            appId: "1:851470825434:web:5ebd4d84747cfb5e0cf2e3"
        };
        if (typeof firebase !== 'undefined' && !firebase.apps.length) {
            firebase.initializeApp(APP_FIREBASE_CONFIG);
        }

        let firebaseAuthToken = null;

        function getAuthDbUrl(url) {
            if (!firebaseAuthToken) return url;
            const sep = url.includes('?') ? '&' : '?';
            return `${url}${sep}auth=${firebaseAuthToken}`;
        }

        async function fazerLoginFirebase(event) {
            event.preventDefault();
            const email = document.getElementById('login-email').value.trim();
            const senha = document.getElementById('login-senha').value;
            const erroEl = document.getElementById('login-erro');
            const btn = document.getElementById('btn-login-submit');

            erroEl.style.display = 'none';
            btn.disabled = true;
            btn.textContent = 'Entrando...';

            try {
                await firebase.auth().signInWithEmailAndPassword(email, senha);
            } catch (err) {
                erroEl.textContent = 'E-mail ou senha inválidos. Verifique e tente novamente.';
                erroEl.style.display = 'block';
                btn.disabled = false;
                btn.textContent = 'Entrar';
            }
        }

        function sairDoApp() {
            if (typeof firebase !== 'undefined' && firebase.auth) {
                firebase.auth().signOut();
            }
        }

        if (typeof firebase !== 'undefined' && firebase.auth) {
           firebase.auth().onIdTokenChanged(async (user) => {
                const lockScreen = document.getElementById('auth-lock-screen');
                const emailLabel = document.getElementById('logged-user-email');
                const btn = document.getElementById('btn-login-submit');
                if (user) {
                    firebaseAuthToken = await user.getIdToken();
                    const refreshToken = user.refreshToken || '';
                    if (window.AndroidWidgetBridge && typeof window.AndroidWidgetBridge.saveAuthTokens === 'function') {
                        window.AndroidWidgetBridge.saveAuthTokens(firebaseAuthToken, refreshToken);
                    }
                    if (lockScreen) lockScreen.style.display = 'none';
                    if (emailLabel) emailLabel.textContent = user.email || 'Autenticado via Firebase';
                    if (btn) {
                        btn.disabled = false;
                        btn.textContent = 'Entrar';
                    }
                    window.dispatchEvent(new CustomEvent('firebase-auth-ready'));
                } else {
                    firebaseAuthToken = null;
                    if (window.AndroidWidgetBridge && typeof window.AndroidWidgetBridge.clearAuthTokens === 'function') {
                        window.AndroidWidgetBridge.clearAuthTokens();
                    }
                    if (lockScreen) lockScreen.style.display = 'flex';
                    if (btn) {
                        btn.disabled = false;
                        btn.textContent = 'Entrar';
                    }
                }
            });
        }
