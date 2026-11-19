import Capacitor
import AlipaySDK

/// 支付宝 App 授权原生桥（完整版 SDK / AlipaySDK iOS）
/// auth_V2(withInfo:fromScheme:callback:) 唤起支付宝 App 完成授权，回调返回 auth_code。
@objc(AlipayAuthPlugin)
public class AlipayAuthPlugin: CAPPlugin {

    @objc func auth(_ call: CAPPluginCall) {
        guard let authInfo = call.getString("authInfo"), !authInfo.isEmpty else {
            call.reject("authInfo 不能为空")
            return
        }
        DispatchQueue.main.async {
            AlipaySDK.defaultService()?.auth_V2(
                withInfo: authInfo,
                fromScheme: "aitravel",
                callback: { [weak self] result in
                    guard let self = self else { return }
                    guard let result = result else {
                        call.reject("支付宝授权异常")
                        return
                    }
                    let status = result["resultStatus"] as? String
                    if status == "9000" {
                        let body = result["result"] as? String ?? ""
                        if let authCode = self.parseAuthCode(body), !authCode.isEmpty {
                            var ret = JSObject()
                            ret["authCode"] = authCode
                            call.resolve(ret)
                        } else {
                            call.reject("授权码解析失败")
                        }
                    } else {
                        call.reject(result["memo"] as? String ?? "支付宝授权失败 (resultStatus=\(status ?? "?"))")
                    }
                }
            )
        }
    }

    private func parseAuthCode(_ result: String) -> String? {
        for pair in result.split(separator: "&") {
            let kv = pair.split(separator: "=", maxSplits: 1).map(String.init)
            if kv.count == 2 && kv[0] == "auth_code" {
                return kv[1]
            }
        }
        return nil
    }
}
