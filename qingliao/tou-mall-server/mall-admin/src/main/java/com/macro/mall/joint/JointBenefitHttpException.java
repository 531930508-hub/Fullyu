package com.macro.mall.joint;

/** 联合权益跨端接口异常：保留 HTTP 状态与响应体，供退款流程区分「已核销冲突」与其他失败。 */
public class JointBenefitHttpException extends RuntimeException {

    private final int status;
    private final String body;

    public JointBenefitHttpException(String message, int status, String body) {
        super(message);
        this.status = status;
        this.body = body;
    }

    public int getStatus() {
        return status;
    }

    public String getBody() {
        return body;
    }
}