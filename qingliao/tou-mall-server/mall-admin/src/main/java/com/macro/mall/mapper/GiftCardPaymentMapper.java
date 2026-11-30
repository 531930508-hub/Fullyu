package com.macro.mall.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.macro.mall.entity.GiftCardPayment;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

/** 礼品卡收款单。 */
@Mapper
public interface GiftCardPaymentMapper extends BaseMapper<GiftCardPayment> {

    @Select("SELECT * FROM s_gift_card_payment WHERE order_sn=#{orderSn} FOR UPDATE")
    GiftCardPayment selectForUpdateBySn(@Param("orderSn") String orderSn);

    @Select("SELECT * FROM s_gift_card_payment WHERE id=#{id} FOR UPDATE")
    GiftCardPayment selectForUpdateById(@Param("id") Long id);

    String WHERE = " WHERE 1=1"
            + "<if test=\"state != null and state != ''\"> AND p.state=#{state}</if>"
            + "<if test=\"method != null and method != ''\"> AND p.method=#{method}</if>"
            + "<if test=\"code != null and code != ''\"> AND p.code LIKE CONCAT('%',#{code},'%')</if>"
            + "<if test=\"startDate != null and startDate != ''\">"
            + " AND DATE(COALESCE(p.received_date,p.create_time)) &gt;= #{startDate}</if>"
            + "<if test=\"endDate != null and endDate != ''\">"
            + " AND DATE(COALESCE(p.received_date,p.create_time)) &lt;= #{endDate}</if>";

    @Select("<script>SELECT COALESCE(SUM(CASE WHEN p.state='PAID' THEN p.amount ELSE 0 END),0) AS paidAmount,"
            + " COALESCE(SUM(CASE WHEN p.state='REVIEW' THEN p.amount ELSE 0 END),0) AS reviewAmount,"
            + " COALESCE(SUM(CASE WHEN p.state='PAID' THEN 1 ELSE 0 END),0) AS paidCount"
            + " FROM s_gift_card_payment p" + WHERE + "</script>")
    Map<String, Object> summary(Map<String, Object> params);

    @Select("<script>SELECT COUNT(*) FROM s_gift_card_payment p" + WHERE + "</script>")
    long countPage(Map<String, Object> params);

    @Select("<script>SELECT p.id, p.order_sn AS orderSn, p.gift_card_id AS giftCardId, p.code,"
            + " p.shop_id AS shopId, p.activity_id AS activityId, a.title AS activityName,"
            + " p.method, p.channel, p.amount, p.state, p.remark, p.pay_error AS payError,"
            + " p.hf_seq_id AS hfSeqId, p.operator, u.nick_name AS operatorName,"
            + " DATE_FORMAT(p.received_date,'%Y-%m-%d') AS receivedDate,"
            + " DATE_FORMAT(p.pay_time,'%Y-%m-%d %H:%i:%s') AS payTime,"
            + " DATE_FORMAT(p.create_time,'%Y-%m-%d %H:%i:%s') AS createTime"
            + " FROM s_gift_card_payment p LEFT JOIN s_activity a ON a.id=p.activity_id"
            + " LEFT JOIN ums_admin u ON u.id=p.operator" + WHERE
            + " ORDER BY COALESCE(p.pay_time,p.create_time) DESC, p.id DESC LIMIT #{offset},#{size}</script>")
    List<Map<String, Object>> page(Map<String, Object> params);
}
