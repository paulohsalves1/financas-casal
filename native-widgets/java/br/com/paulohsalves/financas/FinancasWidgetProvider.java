package br.com.paulohsalves.financas;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

public class FinancasWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_REFRESH = "br.com.paulohsalves.financas.ACTION_WIDGET_REFRESH";
    public static final String ACTION_TOGGLE_HIDE = "br.com.paulohsalves.financas.ACTION_WIDGET_TOGGLE_HIDE";
    private static final String PREFS_NAME = "FinancasWidgetPrefs";
    private static final String FIREBASE_ENDPOINT =
            "https://financas-paulo-isabela-default-rtdb.firebaseio.com/rooms/2325Ogros.json";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            renderCachedViews(context, appWidgetManager, appWidgetId, "Sincronizando...");
        }
        final PendingResult pendingResult = goAsync();
        fetchAndRefresh(context.getApplicationContext(), pendingResult);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;

        String action = intent.getAction();
        if (ACTION_TOGGLE_HIDE.equals(action)) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            boolean currentHidden = prefs.getBoolean("hide_values", false);
            prefs.edit().putBoolean("hide_values", !currentHidden).apply();

            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, FinancasWidgetProvider.class));
            for (int id : ids) {
                renderCachedViews(context, manager, id, null);
            }
        } else if (ACTION_REFRESH.equals(action)) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, FinancasWidgetProvider.class));
            for (int id : ids) {
                renderCachedViews(context, manager, id, "Atualizando...");
            }
            final PendingResult pendingResult = goAsync();
            fetchAndRefresh(context.getApplicationContext(), pendingResult);
        }
    }

    private static void renderCachedViews(Context context, AppWidgetManager manager, int widgetId, String overrideStatus) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            boolean hideValues = prefs.getBoolean("hide_values", false);

            String saldo = hideValues ? "R$ •••••" : prefs.getString("saldo", "R$ 0,00");
            String limiteCartao = hideValues ? "R$ •••••" : prefs.getString("limite_cartao", "R$ 0,00");
            String fimMes = hideValues ? "R$ •••••" : prefs.getString("fim_mes", "R$ 0,00");
            String status = overrideStatus != null ? overrideStatus : prefs.getString("status", "Mês atual");

            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_financas);
            views.setTextViewText(R.id.widget_saldo, saldo);
            views.setTextViewText(R.id.widget_limite_cartao, limiteCartao);
            views.setTextViewText(R.id.widget_fim_mes, fimMes);
            views.setTextViewText(R.id.widget_subtitle, status);
            views.setTextViewText(R.id.widget_btn_toggle_hide, hideValues ? "•••" : "👁");

            Intent openAppIntent = new Intent(context, MainActivity.class);
            openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent openPending = PendingIntent.getActivity(
                    context, 0, openAppIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_root, openPending);

            Intent refreshIntent = new Intent(context, FinancasWidgetProvider.class);
            refreshIntent.setAction(ACTION_REFRESH);
            PendingIntent refreshPending = PendingIntent.getBroadcast(
                    context, 1, refreshIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPending);

            Intent addTxIntent = new Intent(context, MainActivity.class);
            addTxIntent.setAction(Intent.ACTION_VIEW);
            addTxIntent.setData(Uri.parse("financas://novo?openNew=1"));
            addTxIntent.putExtra("openNew", true);
            addTxIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent addTxPending = PendingIntent.getActivity(
                    context, 2, addTxIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_btn_add, addTxPending);

            Intent hideIntent = new Intent(context, FinancasWidgetProvider.class);
            hideIntent.setAction(ACTION_TOGGLE_HIDE);
            PendingIntent hidePending = PendingIntent.getBroadcast(
                    context, 3, hideIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_btn_toggle_hide, hidePending);

            manager.updateAppWidget(widgetId, views);
        } catch (Throwable ignored) {
        }
    }

    private static double parseDoubleSafe(JSONObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return 0.0;
        Object val = obj.opt(key);
        if (val instanceof Number) {
            double d = ((Number) val).doubleValue();
            return Double.isNaN(d) || Double.isInfinite(d) ? 0.0 : d;
        }
        try {
            String s = String.valueOf(val).trim().replace(",", ".");
            double d = Double.parseDouble(s);
            return Double.isNaN(d) || Double.isInfinite(d) ? 0.0 : d;
        } catch (Exception e) {
            return 0.0;
        }
    }

    private static List<JSONObject> extractArrayOrMap(JSONObject root, String key) {
        List<JSONObject> list = new ArrayList<>();
        if (root == null || !root.has(key) || root.isNull(key)) return list;

        Object raw = root.opt(key);
        if (raw instanceof JSONArray) {
            JSONArray arr = (JSONArray) raw;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj != null) list.add(obj);
            }
        } else if (raw instanceof JSONObject) {
            JSONObject map = (JSONObject) raw;
            Iterator<String> keys = map.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                JSONObject obj = map.optJSONObject(k);
                if (obj != null) list.add(obj);
            }
        }
        return list;
    }

    private static void fetchAndRefresh(final Context context, final PendingResult pendingResult) {
        new Thread(() -> {
            HttpURLConnection conn = null;
            String errorNote = null;
            try {
                URL url = new URL(FIREBASE_ENDPOINT + "?t=" + System.currentTimeMillis());
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setUseCaches(false);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);

                int code = conn.getResponseCode();
                if (code == 200) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                    reader.close();

                    String rawJson = sb.toString();
                    if (rawJson == null || rawJson.equals("null") || rawJson.trim().isEmpty()) {
                        errorNote = "Base vazia";
                    } else {
                        JSONObject root = new JSONObject(rawJson);
                        List<JSONObject> items = extractArrayOrMap(root, "items");
                        List<JSONObject> cards = extractArrayOrMap(root, "cards");

                        TimeZone tz = TimeZone.getTimeZone("America/Sao_Paulo");
                        Calendar cal = Calendar.getInstance(tz);
                        int year = cal.get(Calendar.YEAR);
                        int month = cal.get(Calendar.MONTH) + 1;
                        int lastDay = cal.getActualMaximum(Calendar.DAY_OF_MONTH);

                        String currentYm = String.format(Locale.US, "%04d-%02d", year, month);
                        String endOfMonthIso = String.format(Locale.US, "%04d-%02d-%02d", year, month, lastDay);

                        // Mesma regra do app (index.html): inicia em 0 e soma todos os concluídos até o fim do mês atual
                        double saldoAtual = 0.0;
                        double pendingIncomeMonth = 0.0;
                        double pendingExpenseMonth = 0.0;

                        Map<String, Double> cardLimits = new HashMap<>();
                        Map<String, Double> cardUsed = new HashMap<>();

                        for (JSONObject c : cards) {
                            String cid = c.optString("id", "");
                            if (!cid.isEmpty()) {
                                double lim = c.has("limit") ? parseDoubleSafe(c, "limit") : parseDoubleSafe(c, "creditLimit");
                                if (lim < 0) lim = 0.0;
                                cardLimits.put(cid, lim);
                                cardUsed.put(cid, 0.0);
                            }
                        }

                        for (JSONObject item : items) {
                            String type = item.optString("type", "expense");
                            String status = item.optString("status", "pending");
                            String date = item.optString("date", "");
                            String cardId = item.optString("cardId", "");
                            double amount = parseDoubleSafe(item, "amount");

                            boolean isCompleted = "completed".equals(status);
                            boolean inCurrentMonth = !date.isEmpty() && date.startsWith(currentYm);
                            boolean upToEndOfMonth = !date.isEmpty() && date.compareTo(endOfMonthIso) <= 0;

                            // 1) Saldo Atual: todas as movimentações concluídas até o fim do mês atual (inclui faturas pagas)
                            if (isCompleted && upToEndOfMonth) {
                                if ("income".equals(type)) {
                                    saldoAtual += amount;
                                } else if ("expense".equals(type)) {
                                    saldoAtual -= amount;
                                } else if ("transfer".equals(type)) {
                                    String fromAcc = item.optString("fromAccount", "Carteira");
                                    String toAcc = item.optString("toAccount", "");
                                    if ("Carteira".equalsIgnoreCase(fromAcc) || fromAcc.isEmpty()) {
                                        saldoAtual -= amount;
                                    }
                                    if ("Carteira".equalsIgnoreCase(toAcc)) {
                                        saldoAtual += amount;
                                    }
                                }
                            }

                            // 2) Pendentes do mês atual para compor o Saldo Previsto no Fim do Mês
                            if (!isCompleted && inCurrentMonth) {
                                if ("income".equals(type)) {
                                    pendingIncomeMonth += amount;
                                } else if ("expense".equals(type)) {
                                    pendingExpenseMonth += amount;
                                } else if ("transfer".equals(type)) {
                                    String fromAcc = item.optString("fromAccount", "Carteira");
                                    String toAcc = item.optString("toAccount", "");
                                    if ("Carteira".equalsIgnoreCase(fromAcc) || fromAcc.isEmpty()) {
                                        pendingExpenseMonth += amount;
                                    }
                                    if ("Carteira".equalsIgnoreCase(toAcc)) {
                                        pendingIncomeMonth += amount;
                                    }
                                }
                            }

                            // 3) Limite comprometido nos cartões
                            boolean isCardRecurring = item.optBoolean("isCardRecurring", false);
                            if (!cardId.isEmpty() && "expense".equals(type) && !isCompleted && cardLimits.containsKey(cardId)) {
                                boolean locksFutureLimit = !isCardRecurring || inCurrentMonth;
                                if (locksFutureLimit) {
                                    double prevUsed = cardUsed.get(cardId);
                                    cardUsed.put(cardId, prevUsed + amount);
                                }
                            }
                        }

                        double saldoFimMes = saldoAtual + pendingIncomeMonth - pendingExpenseMonth;

                        double totalLimiteDisponivel = 0.0;
                        for (Map.Entry<String, Double> entry : cardLimits.entrySet()) {
                            String cid = entry.getKey();
                            double lim = entry.getValue();
                            double used = cardUsed.containsKey(cid) ? cardUsed.get(cid) : 0.0;
                            totalLimiteDisponivel += Math.max(0.0, lim - used);
                        }

                        NumberFormat brl = NumberFormat.getCurrencyInstance(new Locale("pt", "BR"));
                        SimpleDateFormat sdfHora = new SimpleDateFormat("HH:mm", Locale.getDefault());
                        sdfHora.setTimeZone(tz);
                        String hora = sdfHora.format(new Date());
                        String statusLabel = String.format(Locale.getDefault(), "%02d/%04d • às %s", month, year, hora);

                        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                        prefs.edit()
                                .putString("saldo", brl.format(saldoAtual))
                                .putString("limite_cartao", brl.format(totalLimiteDisponivel))
                                .putString("fim_mes", brl.format(saldoFimMes))
                                .putString("status", statusLabel)
                                .apply();
                    }
                } else {
                    errorNote = "Erro HTTP " + code;
                }
            } catch (Exception e) {
                errorNote = "Sem conexão";
            } finally {
                if (conn != null) conn.disconnect();
                AppWidgetManager manager = AppWidgetManager.getInstance(context);
                int[] ids = manager.getAppWidgetIds(new ComponentName(context, FinancasWidgetProvider.class));
                for (int id : ids) {
                    renderCachedViews(context, manager, id, errorNote);
                }
                if (pendingResult != null) {
                    pendingResult.finish();
                }
            }
        }).start();
    }
}
