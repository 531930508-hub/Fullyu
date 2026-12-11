package com.macro.mall.joint;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.macro.mall.entity.JointBenefitOrder;
import lombok.extern.slf4j.Slf4j;
import org.apache.http.client.config.RequestConfig;
import org.apache.http.client.methods.CloseableHttpResponse;
import org.apache.http.client.methods.HttpPost;
import org.apache.http.entity.ContentType;
import org.apache.http.entity.StringEntity;
import org.apache.http.impl.client.CloseableHttpClient;
import org.apache.http.impl.client.HttpClients;
import org.apache.http.util.EntityUtils;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 联合权益跨端推送/撤销客户端（X-Fy 签名契约）。
 *
 * <p>签名串：{@code timestamp\nnonce\nPOST\n完整路径（含 /api 前缀）\nsha256hex(rawBody)}，
 * HMAC-SHA256 后取小写十六进制；对方按原始请求体与 originalUrl 验签并校验 300 秒时窗。</p>
 */
@Slf4j
@Component
public class JointBenefitHookClient {
    public static final String PRESENCE_PUSH_PATH = "/api/v1/hooks/joint-benefit";
    public static final String PRESENCE_REVOKE_PATH = "/api/v1/hooks/joint-benefit/revoke";
    public static final String SHIXU_PUSH_PATH = "/api/hooks/joint-benefit";
    public static final String SHIXU_REVOKE_PATH = "/api/hooks/joint-benefit/revoke";

    private static final String KIND_PRESENCE = "PRESENCE_FREE_CLASS";
    private static final String KIND_TEAHOUR = "TEAHOUR_FREE_DRINK";
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter ISO = DateTimeFormatter.ISO_OFFSET_DATE_TIME;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final JointBenefitProperties properties;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final CloseableHttpClient httpClient;

    public JointBenefitHookClient(JointBenefitProperties properties) {
        this.properties = properties;
        RequestConfig config = RequestConfig.custom()
                .setConnectTimeout(properties.getTimeoutMs())
                .setConnectionRequestTimeout(properties.getTimeoutMs())
                .setSocketTimeout(properties.getTimeoutMs())
                .build();
        this.httpClient = HttpClients.custom()
                .setDefaultRequestConfig(config)
                // 推送由任务表重试，HTTP 层不自动重试，避免同一次尝试内重复发请求
                .setRetryHandler((exception, executionCount, context) -> false)
                .build();
    }

    public boolean isActive() {
        return properties.isActive();
    }

    /** 推送到在场：按手机号（unionId 可空）建待领取记录，券有效期与本地券一致。 */
    public void pushPresence(JointBenefitOrder order) {
        call("presence", KIND_PRESENCE, PRESENCE_PUSH_PATH, pushBody(order, KIND_PRESENCE),
                properties.getPresenceUrl(), properties.getPresenceKeyId(), properties.getPresenceSecret());
    }

    public void revokePresence(String orderNo) {
        call("presence", "revoke", PRESENCE_REVOKE_PATH, revokeBody(orderNo),
                properties.getPresenceUrl(), properties.getPresenceKeyId(), properties.getPresenceSecret());
    }

    /** 推送到时叙：免费茶饮券待领取，券模板由时叙侧配置。 */
    public void pushShixu(JointBenefitOrder order) {
        call("shixu", KIND_TEAHOUR, SHIXU_PUSH_PATH, pushBody(order, KIND_TEAHOUR),
                properties.getShixuUrl(), properties.getShixuKeyId(), properties.getShixuSecret());
    }

    public void revokeShixu(String orderNo) {
        call("shixu", "revoke", SHIXU_REVOKE_PATH, revokeBody(orderNo),
                properties.getShixuUrl(), properties.getShixuKeyId(), properties.getShixuSecret());
    }

    private String pushBody(JointBenefitOrder order, String kind) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("orderNo", order.getOrderSn());
        payload.put("phone", order.getPhone());
        if (order.getUnionId() != null && !order.getUnionId().isEmpty()) {
            payload.put("unionId", order.getUnionId());
        }
        payload.put("kind", kind);
        LocalDateTime base = order.getPayTime() == null ? LocalDateTime.now() : order.getPayTime();
        payload.put("expiresAt", ISO.format(base.plusDays(properties.getCouponDays()).atZone(ZONE)));
        payload.put("applicableAll", true);
        return toJson(payload);
    }

    private String revokeBody(String orderNo) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("orderNo", orderNo);
        return toJson(payload);
    }

    private void call(String target, String action, String path, String body, String baseUrl,
                      String keyId, String secret) {
        if (!properties.isActive()) {
            throw new JointBenefitHttpException("联合权益未开启", 503, null);
        }
        String timestamp = String.valueOf(System.currentTimeMillis() / 1000L);
        String nonce = newNonce();
        HttpPost request = new HttpPost(baseUrl + path);
        request.setHeader("Accept", "application/json");
        request.setHeader("Content-Type", "application/json; charset=UTF-8");
        request.setHeader("x-fy-key", keyId);
        request.setHeader("x-fy-timestamp", timestamp);
        request.setHeader("x-fy-nonce", nonce);
        request.setHeader("x-fy-signature", sign(secret, timestamp, nonce, path, body));
        request.setEntity(new StringEntity(body, ContentType.create("application/json", StandardCharsets.UTF_8)));
        try (CloseableHttpResponse response = httpClient.execute(request)) {
            int status = response.getStatusLine().getStatusCode();
            String text = response.getEntity() == null ? null
                    : EntityUtils.toString(response.getEntity(), StandardCharsets.UTF_8);
            if (status >= 200 && status < 300) {
                return;
            }
            log.warn("联合权益{} {}失败 status={} body={}", target, action, status, truncate(text));
            throw new JointBenefitHttpException(target + " 接口返回 HTTP " + status, status, text);
        } catch (IOException e) {
            log.warn("联合权益{} {}调用异常 {}", target, action, e.getClass().getSimpleName());
            throw new JointBenefitHttpException(target + " 接口不可达", 503, null);
        }
    }

    static String sign(String secret, String timestamp, String nonce, String path, String rawBody) {
        try {
            String bodyHash = sha256Hex(rawBody);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] digest = mac.doFinal((timestamp + "\n" + nonce + "\nPOST\n" + path + "\n" + bodyHash)
                    .getBytes(StandardCharsets.UTF_8));
            return hex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("联合权益签名失败", e);
        }
    }

    private static String sha256Hex(String value) {
        try {
            return hex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 不可用", e);
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            builder.append(String.format(Locale.ROOT, "%02x", b));
        }
        return builder.toString();
    }

    private static String newNonce() {
        byte[] bytes = new byte[12];
        RANDOM.nextBytes(bytes);
        return hex(bytes);
    }

    private String toJson(Object payload) {
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (IOException e) {
            throw new IllegalStateException("联合权益报文序列化失败", e);
        }
    }

    private static String truncate(String value) {
        if (value == null) {
            return null;
        }
        return value.length() > 200 ? value.substring(0, 200) : value;
    }
}