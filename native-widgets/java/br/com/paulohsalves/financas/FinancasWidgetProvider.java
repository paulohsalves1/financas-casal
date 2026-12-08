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
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

public class FinancasWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_REFRESH = "br.com.paulohsalves.financas.ACTION_WIDGET_REFRESH";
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
        if (intent != null && ACTION_REFRESH.equals(intent.getAction())) {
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
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String saldo = prefs.getString("saldo", "R$ 0,00");
        String receitas = prefs.getString("receitas", "R$ 0,00");
        String despesas = prefs.getString("despesas", "R$ 0,00");
        String status = overrideStatus != null ? overrideStatus : prefs.getString("status", "Mês atual");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_financas);
        views.setTextViewText(R.id.widget_saldo, saldo);
        views.setTextViewText(R.id.widget_receitas, receitas);
        views.setTextViewText(R.id.widget_despesas, despesas);
        views.setTextViewText(R.id.widget_subtitle, status);

        // 1) Toque no corpo do card -> Abre o Dashboard normalmente
        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
                context, 0, openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, openPending);

        // 2) Toque no botão '+' -> Abre direto o modal de Novo Lançamento (Deep Link)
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

        // 3) Toque no botão '↻' -> Força atualização imediata
        Intent refreshIntent = new Intent(context, FinancasWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH);
        PendingIntent refreshPending = PendingIntent.getBroadcast(
                context, 1, refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPending);

        manager.updateAppWidget(widgetId, views);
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
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(15000);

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

                        TimeZone tz = TimeZone.getTimeZone("America/Sao_Paulo");
                        Calendar cal = Calendar.getInstance(tz);
                        int year = cal.get(Calendar.YEAR);
                        int month = cal.get(Calendar.MONTH) + 1;
                        int lastDay = cal.getActualMaximum(Calendar.DAY_OF_MONTH);

                        String currentYm = String.format(Locale.US, "%04d-%02d", year, month);
                        String endOfMonthIso = String.format(Locale.US, "%04d-%02d-%02d", year, month, lastDay);

                        double saldoAtual = 0.0;
                        double totalReceitas = 0.0;
                        double totalDespesas = 0.0;

                        for (JSONObject item : items) {
                            String type = item.optString("type", "expense");
                            String status = item.optString("status", "pending");
                            String date = item.optString("date", "");
                            double amount = item.optDouble("amount", 0.0);
                            if (Double.isNaN(amount)) amount = 0.0;

                            // Receitas e Despesas do mês atual
                            if (date.startsWith(currentYm)) {
                                if ("income".equals(type)) {
                                    totalReceitas += amount;
                                } else if ("expense".equals(type)) {
                                    totalDespesas += amount;
                                }
                            }

                            // Saldo Atual acumulado da Carteira até o fim do mês atual (idêntico à regra do app)
                            if ("completed".equals(status) && !date.isEmpty() && date.compareTo(endOfMonthIso) <= 0) {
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
                        }

                        NumberFormat brl = NumberFormat.getCurrencyInstance(new Locale("pt", "BR"));
                        SimpleDateFormat sdfHora = new SimpleDateFormat("HH:mm", Locale.getDefault());
                        sdfHora.setTimeZone(tz);
                        String hora = sdfHora.format(new Date());
                        String statusLabel = String.format(Locale.getDefault(), "%02d/%04d • às %s", month, year, hora);

                        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                        prefs.edit()
                                .putString("saldo", brl.format(saldoAtual))
                                .putString("receitas", brl.format(totalReceitas))
                                .putString("despesas", brl.format(totalDespesas))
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
