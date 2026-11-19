package com.aitravel.app;

import com.alipay.sdk.app.AuthTask;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Map;

/**
 * 支付宝 App 授权原生桥（完整版 SDK / AuthTask）：
 * authV2(authInfo, true) 唤起支付宝 App 完成授权，成功后返回 auth_code。
 * authV2 为同步阻塞调用，必须在子线程执行（防 ANR），结果回主线程 resolve。
 */
@CapacitorPlugin(name = "AlipayAuth")
public class AlipayAuthPlugin extends Plugin {

    @PluginMethod
    public void auth(PluginCall call) {
        final String authInfo = call.getString("authInfo");
        if (authInfo == null || authInfo.isEmpty()) {
            call.reject("authInfo 不能为空");
            return;
        }

        new Thread(() -> {
            try {
                final AuthTask authTask = new AuthTask(getActivity());
                final Map<String, String> result = authTask.authV2(authInfo, true);
                final String resultStatus = result.get("resultStatus");
                final String resultBody = result.get("result");
                final String memo = result.get("memo");

                getActivity().runOnUiThread(() -> {
                    if ("9000".equals(resultStatus)) {
                        String authCode = parseAuthCode(resultBody);
                        if (authCode != null && !authCode.isEmpty()) {
                            JSObject ret = new JSObject();
                            ret.put("authCode", authCode);
                            call.resolve(ret);
                        } else {
                            call.reject("授权码解析失败");
                        }
                    } else {
                        call.reject(memo == null || memo.isEmpty()
                            ? "支付宝授权失败 (resultStatus=" + resultStatus + ")"
                            : memo);
                    }
                });
            } catch (Throwable t) {
                getActivity().runOnUiThread(() ->
                    call.reject(t.getMessage() == null ? "支付宝授权异常" : t.getMessage())
                );
            }
        }).start();
    }

    /** 从 "success=true&auth_code=xxx&result_code=200&user_id=xxx" 中取 auth_code */
    private String parseAuthCode(String result) {
        if (result == null) return null;
        for (String pair : result.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0 && "auth_code".equals(pair.substring(0, eq))) {
                return pair.substring(eq + 1);
            }
        }
        return null;
    }
}
