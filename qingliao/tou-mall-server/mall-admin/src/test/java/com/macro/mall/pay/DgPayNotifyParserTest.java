package com.macro.mall.pay;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * 表单通知从参数表验签：2026-12-17 生产掉单后补的入口。
 * 安全过滤器读 auth_token 时 Tomcat 已把 form 请求体解析成参数表，
 * 参数值已完成 URL 解码，验签时不能再解一次。
 */
class DgPayNotifyParserTest {

    @Test
    void rawBodyAndParamMapParseToTheSameValues() {
        String body = "resp_code=00000000&resp_data=%7B%22mer_ord_id%22%3A%22S1A001%22%7D&sign=deadbeef";
        Map<String, String> form = DgPayNotifyParser.parseForm(body);
        assertEquals("{\"mer_ord_id\":\"S1A001\"}", form.get("resp_data"));
        assertEquals("deadbeef", form.get("sign"));
    }

    @Test
    void paramMapEntryRejectsInvalidSignatureLikeRawBody() {
        String body = "resp_code=00000000&resp_data=%7B%22mer_ord_id%22%3A%22S1A001%22%7D&sign=deadbeef";
        Map<String, String> form = DgPayNotifyParser.parseForm(body);
        assertNull(DgPayNotifyParser.verifyAndParse(body, "invalid-key"));
        assertNull(DgPayNotifyParser.verifyAndParse(form, "invalid-key"));
    }

    @Test
    void paramMapRequiresRespDataAndSign() {
        Map<String, String> form = new LinkedHashMap<>();
        form.put("resp_code", "00000000");
        assertNull(DgPayNotifyParser.verifyAndParse(form, "invalid-key"));
        form.put("resp_data", "{}");
        assertNull(DgPayNotifyParser.verifyAndParse(form, "invalid-key"));
        assertNull(DgPayNotifyParser.verifyAndParse((Map<String, String>) null, "invalid-key"));
    }
}