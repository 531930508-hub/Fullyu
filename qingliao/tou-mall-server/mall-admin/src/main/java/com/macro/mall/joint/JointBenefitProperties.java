package com.macro.mall.joint;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.annotation.PostConstruct;
import java.net.URI;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * 499 联合权益配置（轻疗售卖、跨端发放）。
 *
 * <p>默认关闭；显式 {@code joint-benefit.enabled=true} 或配置了任一对接地址时才启用。
 * 启用后配置不完整直接启动失败，避免「入口开着、券发不出去」的静默故障。
 * 密钥只通过环境变量注入，不写入仓库。</p>
 */
@Component
public class JointBenefitProperties {
    private static final Pattern KEY_ID = Pattern.compile("^[A-Za-z0-9._:-]{1,64}$");
    private static final Pattern PRODUCT_CODE = Pattern.compile("^[A-Z0-9_]{2,32}$");

    private final String enabled;
    private final String amountYuan;
    private final String localCouponId;
    private final String localCouponCount;
    private final String couponValidDays;
    private final String productCode;
    private final String presenceBaseUrl;
    private final String presenceKeyId;
    private final String presenceSecret;
    private final String shixuBaseUrl;
    private final String shixuKeyId;
    private final String shixuSecret;
    private int timeoutMs;

    private boolean active;
    private int amountCents;
    private long couponId;
    private int couponCount;
    private int couponDays;
    private String crmProductCode = "FY_MONTH";
    private String presenceUrl;
    private String shixuUrl;

    public JointBenefitProperties(
            @Value("${joint-benefit.enabled:}") String enabled,
            @Value("${joint-benefit.amount-yuan:499}") String amountYuan,
            @Value("${joint-benefit.local-coupon-id:}") String localCouponId,
            @Value("${joint-benefit.local-coupon-count:2}") String localCouponCount,
            @Value("${joint-benefit.coupon-valid-days:180}") String couponValidDays,
            @Value("${joint-benefit.product-code:FY_MONTH}") String productCode,
            @Value("${joint-benefit.presence.base-url:}") String presenceBaseUrl,
            @Value("${joint-benefit.presence.key-id:}") String presenceKeyId,
            @Value("${joint-benefit.presence.secret:}") String presenceSecret,
            @Value("${joint-benefit.shixu.base-url:}") String shixuBaseUrl,
            @Value("${joint-benefit.shixu.key-id:}") String shixuKeyId,
            @Value("${joint-benefit.shixu.secret:}") String shixuSecret,
            @Value("${joint-benefit.timeout-ms:3000}") int timeoutMs) {
        this.enabled = enabled;
        this.amountYuan = amountYuan;
        this.localCouponId = localCouponId;
        this.localCouponCount = localCouponCount;
        this.couponValidDays = couponValidDays;
        this.productCode = productCode;
        this.presenceBaseUrl = presenceBaseUrl;
        this.presenceKeyId = presenceKeyId;
        this.presenceSecret = presenceSecret;
        this.shixuBaseUrl = shixuBaseUrl;
        this.shixuKeyId = shixuKeyId;
        this.shixuSecret = shixuSecret;
        this.timeoutMs = timeoutMs;
    }

    @PostConstruct
    public void init() {
        active = resolveActive(enabled, presenceBaseUrl, shixuBaseUrl);
        if (!active) {
            return;
        }
        amountCents = parsePositive(amountYuan, 0) * 100;
        if (amountCents <= 0) {
            throw new IllegalStateException("joint-benefit.amount-yuan 必须为正整数金额（元）");
        }
        couponId = parsePositive(localCouponId, 0);
        if (couponId <= 0) {
            throw new IllegalStateException("联合权益已开启但未配置 joint-benefit.local-coupon-id（轻疗券模板）");
        }
        couponCount = parsePositive(localCouponCount, 2);
        couponDays = parsePositive(couponValidDays, 180);
        if (couponCount <= 0 || couponCount > 20) {
            throw new IllegalStateException("joint-benefit.local-coupon-count 需在 1-20 之间");
        }
        if (couponDays <= 0 || couponDays > 3650) {
            throw new IllegalStateException("joint-benefit.coupon-valid-days 需在 1-3650 之间");
        }
        String code = trim(productCode);
        if (code == null || !PRODUCT_CODE.matcher(code).matches()) {
            throw new IllegalStateException("joint-benefit.product-code 不合法");
        }
        crmProductCode = code;
        presenceUrl = requireEndpoint("presence", presenceBaseUrl, presenceKeyId, presenceSecret);
        shixuUrl = requireEndpoint("shixu", shixuBaseUrl, shixuKeyId, shixuSecret);
        if (timeoutMs < 300) {
            timeoutMs = 300;
        } else if (timeoutMs > 15000) {
            timeoutMs = 15000;
        }
    }

    private String requireEndpoint(String name, String baseUrl, String keyId, String secret) {
        String url = trim(baseUrl);
        if (url == null) {
            throw new IllegalStateException("联合权益已开启但缺少 joint-benefit." + name + ".base-url");
        }
        URI uri;
        try {
            uri = URI.create(url);
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("joint-benefit." + name + ".base-url 不是合法地址");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new IllegalStateException("joint-benefit." + name + ".base-url 必须以 http:// 或 https:// 开头");
        }
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        boolean local = "localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host);
        if (!"https".equals(scheme) && !local) {
            throw new IllegalStateException("非本机地址的 joint-benefit." + name + ".base-url 必须使用 https");
        }
        String id = trim(keyId);
        if (id == null || !KEY_ID.matcher(id).matches()) {
            throw new IllegalStateException("joint-benefit." + name + ".key-id 不合法（1-64 位字母、数字或 . _ : -）");
        }
        String secretText = trim(secret);
        if (secretText == null || secretText.length() < 16) {
            throw new IllegalStateException("joint-benefit." + name + ".secret 长度至少 16 位");
        }
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    static boolean resolveActive(String enabled, String... baseUrls) {
        String flag = trim(enabled);
        if (flag != null) {
            String lower = flag.toLowerCase(Locale.ROOT);
            if ("0".equals(lower) || "false".equals(lower) || "off".equals(lower) || "no".equals(lower)) {
                return false;
            }
            if ("1".equals(lower) || "true".equals(lower) || "on".equals(lower) || "yes".equals(lower)) {
                return true;
            }
        }
        if (baseUrls != null) {
            for (String url : baseUrls) {
                if (trim(url) != null) {
                    return true;
                }
            }
        }
        return false;
    }

    private static int parsePositive(String value, int fallback) {
        try {
            int parsed = Integer.parseInt(String.valueOf(value).trim());
            return parsed > 0 ? parsed : fallback;
        } catch (RuntimeException e) {
            return fallback;
        }
    }

    private static String trim(String value) {
        if (value == null) {
            return null;
        }
        String text = value.trim();
        return text.isEmpty() ? null : text;
    }

    public boolean isActive() {
        return active;
    }

    public int getAmountCents() {
        return amountCents;
    }

    public long getCouponId() {
        return couponId;
    }

    public int getCouponCount() {
        return couponCount;
    }

    public int getCouponDays() {
        return couponDays;
    }

    public String getCrmProductCode() {
        return crmProductCode;
    }

    public String getPresenceUrl() {
        return presenceUrl;
    }

    public String getPresenceKeyId() {
        return trim(presenceKeyId);
    }

    public String getPresenceSecret() {
        return trim(presenceSecret);
    }

    public String getShixuUrl() {
        return shixuUrl;
    }

    public String getShixuKeyId() {
        return trim(shixuKeyId);
    }

    public String getShixuSecret() {
        return trim(shixuSecret);
    }

    public int getTimeoutMs() {
        return timeoutMs;
    }
}